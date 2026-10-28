<script setup lang="ts">
import type { PlanContent, RiskPreference } from '#/api/ai_analysis/plan';
import type { Student } from '#/api/workflow/student';

import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import {
  Alert as AAlert,
  Button as AButton,
  Card as ACard,
  Empty as AEmpty,
  Input as AInput,
  RadioButton as ARadioButton,
  RadioGroup as ARadioGroup,
  Select as ASelect,
  Table as ATable,
  Tag as ATag,
  message,
} from 'ant-design-vue';

import { generatePlan, getLatestPlan } from '#/api/ai_analysis/plan';
import { getStudentList } from '#/api/workflow/student';
import { createPlan } from '#/api/workflow/plan';
import { describeLoadError } from '#/utils/load-error';

/**
 * M4-FE-13 · 志愿方案生成页
 * 选考生 + 风险偏好 → 生成系统推荐初稿 → 梯度分布 + 志愿表 → 查看 AIGC 报告 / 复制为咨询师方案。
 * 产品定位：初稿仅供参考，是否采用由咨询师决定；只能「复制为咨询师方案」，不能直接作为终稿。
 */
defineOptions({ name: 'PlanGenerationPage' });

const router = useRouter();

// ===== 顶部表单 =====
const students = ref<Student[]>([]);
const studentLoading = ref(false);
const selectedStudentId = ref<number | undefined>(undefined);
const riskPreference = ref<RiskPreference>('balanced');
const planName = ref('');

const studentOptions = computed(() =>
  students.value.map((s) => ({
    label: `${s.name || '未命名'}（ID: ${s.id}） · ${s.exam_type}/${s.candidate_type}`,
    value: s.id,
  })),
);

const RISK_OPTIONS: { label: string; value: RiskPreference }[] = [
  { label: '冲刺型', value: 'aggressive' },
  { label: '稳健型', value: 'balanced' },
  { label: '保守型', value: 'conservative' },
];

// ===== 生成结果 =====
const generating = ref(false);
// ===== 生成进度（纯前端计时，🔴 不写入数据库、不调任何接口）=====
const elapsed = ref(0);
// B 方案：数据源加载失败页面内持久标注（不弹 toast，失败可回看）
const loadErrors = ref<string[]>([]);
function pushLoadError(e: any, what: string) {
  const msg = describeLoadError(e, what);
  if (!loadErrors.value.includes(msg)) loadErrors.value.push(msg);
}
let elapsedTimer: null | ReturnType<typeof setInterval> = null;

function startElapsed() {
  elapsed.value = 0;
  stopElapsed();
  elapsedTimer = setInterval(() => {
    elapsed.value += 1;
  }, 1000);
}

function stopElapsed() {
  if (elapsedTimer) {
    clearInterval(elapsedTimer);
    elapsedTimer = null;
  }
}

onBeforeUnmount(stopElapsed);
const planData = ref<PlanContent | null>(null);
const planId = ref<number | null>(null);
const loadSource = ref<'' | 'cache' | 'database'>('');
const copied = ref(false);
const copying = ref(false);

function gapValue(gap: unknown): number | null {
  if (typeof gap === 'number') return gap;
  if (gap && typeof gap === 'object') {
    const g = gap as { gap_rep?: number | null };
    return g.gap_rep ?? null;
  }
  return null;
}

const planRows = computed(() => {
  const plan = planData.value;
  if (!plan) return [];
  return (plan.optimal_plan ?? []).map((item) => {
    const it = item as Record<string, any>;
    return {
      key: String(it.volunteer_index ?? 0),
      volunteer_index: it.volunteer_index,
      university_name: it.university_name ?? '—',
      major_name: it.major_name ?? '—',
      gradient_label: it.gradient_label ?? '—',
      score_gap: gapValue(it.score_gap),
    };
  });
});

const planColumns = [
  { title: '序', dataIndex: 'volunteer_index', width: 70 },
  { title: '院校', dataIndex: 'university_name' },
  { title: '专业', dataIndex: 'major_name' },
  { title: '梯度', dataIndex: 'gradient_label', key: 'gradient_label' },
  {
    title: '代表分差',
    dataIndex: 'score_gap',
    key: 'score_gap',
    align: 'right' as const,
  },
];

function gradientColor(label: string): string {
  const map: Record<string, string> = {
    冲刺: 'red',
    稳妥: 'blue',
    保底: 'green',
    垫: 'gray',
  };
  return map[label] ?? 'default';
}

// 🔴 梯度分布取并集：后端只返 rush/stable/safe，但 optimal_plan 可能出 pillow ⇒ 第四格恒显示
const gradientDist = computed(() => {
  const g = (planData.value?.gradient_distribution ?? {}) as Record<string, number>;
  return [
    { label: '冲', value: g.rush ?? 0, color: 'red' },
    { label: '稳', value: g.stable ?? 0, color: 'blue' },
    { label: '保', value: g.safe ?? 0, color: 'green' },
    { label: '垫', value: g.pillow ?? 0, color: 'gray' },
  ];
});

const gradientKindCount = computed(() => {
  const labels = new Set<string>();
  for (const item of planData.value?.optimal_plan ?? []) {
    const it = item as Record<string, any>;
    if (it.gradient_label) labels.add(String(it.gradient_label));
  }
  return labels.size;
});

// ===== 生成 =====
async function handleGenerate() {
  const id = selectedStudentId.value;
  if (!id) return;
  generating.value = true;
  startElapsed();
  try {
    const res = await generatePlan({
      student_id: id,
      risk_preference: riskPreference.value,
      plan_name: planName.value.trim() || undefined,
    });
    planData.value = res.data;
    planId.value = res.planId ?? null;
    copied.value = false;
    loadSource.value = '';
    message.success('方案生成完成');
  } catch (e: any) {
    message.error(String(e?.message ?? '生成失败'));
  } finally {
    generating.value = false;
    stopElapsed();
  }
}

// ===== 复制为咨询师方案（🔴 只复制，不直接作为终稿）=====
async function handleCopy() {
  const id = selectedStudentId.value;
  const data = planData.value;
  if (!id || !data || copied.value) return;
  copying.value = true;
  try {
    const srcName = planName.value.trim() || '系统推荐方案';
    await createPlan(id, {
      name: `${srcName}_复制稿`,
      type: 'CS',
      content: data,
      is_final: false,
    });
    copied.value = true;
    message.success('已复制为咨询师方案，请到「我的方案」继续修改');
  } catch (e: any) {
    message.error(String(e?.message ?? '复制失败'));
  } finally {
    copying.value = false;
  }
}

function goReport() {
  if (planId.value) {
    router.push(`/ai_analysis/report/${planId.value}`).catch(() => undefined);
  }
}

// ===== 载入最近方案（选中考生后；404 静默忽略）=====
async function handleStudentChange() {
  planData.value = null;
  planId.value = null;
  copied.value = false;
  loadSource.value = '';
  const id = selectedStudentId.value;
  if (!id) return;
  try {
    const latest = await getLatestPlan(id);
    planData.value = latest.content;
    loadSource.value = latest.source ?? 'database';
  } catch {
    // 后端无方案返回 404 ⇒ 静默忽略，显示空态
    planData.value = null;
    loadSource.value = '';
  }
}

onMounted(async () => {
  studentLoading.value = true;
  try {
    students.value = (await getStudentList()) || [];
  } catch (e: any) {
    students.value = [];
    pushLoadError(e, '考生列表');
  } finally {
    studentLoading.value = false;
  }
});
</script>

<template>
  <div class="p-6">
    <!-- B 方案：空态保留 + 一行持久说明（不弹 toast，失败可回看） -->
    <div
      v-if="loadErrors.length"
      data-testid="load-error-bar"
      class="mb-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600"
    >
      <div v-for="(m, i) in loadErrors" :key="i">{{ m }}</div>
    </div>

    <h1 class="mb-1 text-2xl font-bold">志愿方案生成</h1>
    <p class="mb-6 text-sm text-gray-500">
      系统推荐初稿，仅供参考。是否采用由咨询师决定；如需使用，请复制为咨询师方案后再修改。
    </p>

    <!-- 顶部表单 -->
    <div class="mb-6 rounded-lg bg-white p-6 shadow">
      <div class="mb-2 flex flex-wrap items-end gap-4">
        <div class="min-w-[260px]">
          <div class="mb-1 text-sm text-gray-600">考生</div>
          <ASelect
            v-model:value="selectedStudentId"
            :loading="studentLoading"
            :options="studentOptions"
            placeholder="请选择考生"
            style="width: 100%"
            @change="handleStudentChange"
          />
        </div>
        <div>
          <div class="mb-1 text-sm text-gray-600">风险偏好</div>
          <ARadioGroup v-model:value="riskPreference">
            <ARadioButton
              v-for="opt in RISK_OPTIONS"
              :key="opt.value"
              :value="opt.value"
            >
              {{ opt.label }}
            </ARadioButton>
          </ARadioGroup>
        </div>
        <div class="min-w-[200px]">
          <div class="mb-1 text-sm text-gray-600">方案名称（可选）</div>
          <AInput
            v-model:value="planName"
            placeholder="留空则后端自动命名"
          />
        </div>
        <AButton
          type="primary"
          :loading="generating"
          :disabled="!selectedStudentId"
          @click="handleGenerate"
        >
          生成方案
        </AButton>
      </div>
      <p class="mt-2 text-xs text-gray-400">
        提示：当前仅普通高考（GK）考生具备位次数据，高职分类（VE）考生生成结果可能为空。
      </p>
      <AAlert
        v-if="generating"
        class="mt-3"
        type="info"
        show-icon
        :message="`正在生成，已等待 ${elapsed} 秒…`"
        :description="
          elapsed >= 60
            ? '已超过常规耗时，后台仍在计算，请勿刷新或关闭页面。'
            : '正在计算，请勿刷新或关闭页面。'
        "
      />
    </div>

    <!-- 结果区 -->
    <div class="rounded-lg bg-white p-6 shadow">
      <AAlert
        v-if="loadSource"
        class="mb-4"
        type="info"
        show-icon
        :message="`已载入最近方案（来源：${loadSource === 'cache' ? '缓存' : '数据库'}）`"
      />

      <AEmpty v-if="!planData" description="该考生暂无历史方案，请先生成或选择一个考生" />

      <template v-else>
        <!-- 概览三数 -->
        <div class="mb-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div class="rounded border p-4">
            <div class="text-sm text-gray-500">总志愿数</div>
            <div class="mt-1 text-2xl font-bold">{{ planData.total_slots ?? '—' }}</div>
          </div>
          <div class="rounded border p-4">
            <div class="text-sm text-gray-500">梯度档位种类数</div>
            <div class="mt-1 text-2xl font-bold">{{ gradientKindCount }}</div>
          </div>
          <div class="rounded border p-4">
            <div class="text-sm text-gray-500">生成时间</div>
            <div class="mt-1 text-2xl font-bold">{{ planData.generated_at || '—' }}</div>
          </div>
        </div>

        <!-- 梯度分布（四格） -->
        <div class="mb-4">
          <div class="mb-2 font-medium">梯度分布</div>
          <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div
              v-for="g in gradientDist"
              :key="g.label"
              class="rounded border p-3 text-center"
            >
              <div class="text-sm text-gray-500">{{ g.label }}</div>
              <div class="text-2xl font-bold" :style="{ color: g.color }">
                {{ g.value }}
              </div>
            </div>
          </div>
        </div>

        <!-- 志愿表 -->
        <div class="mb-4">
          <div class="mb-2 font-medium">志愿表（共 {{ planRows.length }} 条）</div>
          <ATable
            :columns="planColumns"
            :data-source="planRows"
            :pagination="false"
            size="small"
            :row-key="(r: any) => r.key"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.dataIndex === 'gradient_label'">
                <ATag :color="gradientColor(record.gradient_label)">
                  {{ record.gradient_label }}
                </ATag>
              </template>
              <template v-else-if="column.dataIndex === 'score_gap'">
                {{ record.score_gap ?? '—' }}
              </template>
            </template>
          </ATable>
        </div>

        <!-- 操作按钮 -->
        <div class="flex flex-wrap items-center gap-3">
          <AButton
            type="primary"
            :loading="copying"
            :disabled="copied"
            @click="handleCopy"
          >
            {{ copied ? '已复制' : '复制为咨询师方案' }}
          </AButton>
          <AButton v-if="planId" @click="goReport">查看 AIGC 报告</AButton>
        </div>
        <p class="mt-3 text-xs text-gray-400">
          复制后将生成一份咨询师方案（CS）副本，原系统推荐方案保留不动，可在副本上自由修改。
        </p>
      </template>
    </div>
  </div>
</template>