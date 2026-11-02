<script setup lang="ts">
import { InspectionPanel, UserRoundPen } from '@vben/icons';
/**
 * M4-FE-9 · 需求量化分析页（/ai_analysis/demand）
 * 选考生 → 填需求文本 → 分析 → 展示结构化偏好。
 * 数据：POST /ai_analysis/api/demand-analysis/（demandAnalysis，顶层 strategy/duration 已由 FE-1 合并进 result）
 *       预填：GET /ai_analysis/api/demand-analysis/<id>/（getDemandAnalysisHistory）
 *       考生下拉：getStudentList({ page_size: 100 })
 * 本页只消费 api 层，禁止二次解包（unwrap 已做过）。
 */
import type { Student } from '#/api/workflow/student';
import type { DemandAnalysisResult } from '#/api/ai_analysis/demand';

import { computed, onMounted, ref } from 'vue';

import { Page } from '@vben/common-ui';
import { useUserStore } from '@vben/stores';

import {
  Button as AButton,
  InputNumber as AInputNumber,
  Select as ASelect,
  Skeleton as ASkeleton,
  Table as ATable,
  Tag as ATag,
  Textarea as ATextarea,
  message,
} from 'ant-design-vue';

import { getStudentList } from '#/api/workflow/student';
import {
  demandAnalysis,
  getDemandAnalysisHistory,
} from '#/api/ai_analysis/demand';
import { formatTime } from '#/utils/datetime';
import { describeLoadError } from '#/utils/load-error';

defineOptions({ name: 'DemandAnalysisPage' });

const userStore = useUserStore();

// ===== 角色（userInfo 可能是 { success, data } 外壳 ⇒ 先取 .data；SA/IA/CS 可用，AS 页面级拒绝） =====
function getRoles(): string[] {
  const info: any = (userStore.userInfo as any)?.data ?? userStore.userInfo;
  if (Array.isArray(info?.groups) && info.groups.length > 0) {
    return info.groups;
  }
  return info?.role ? [info.role] : [];
}
const isAllowed = computed(() => {
  const roles = getRoles();
  if (roles.length === 0) return true; // 未知角色交给后端 403 兜底
  if (roles.includes('AS')) return false;
  return (
    roles.includes('SA') || roles.includes('IA') || roles.includes('CS')
  );
});

// ===== 考生下拉 =====
const studentList = ref<Student[]>([]);
const studentLoading = ref(false);
const studentLoadError = ref<string | null>(null);

const studentOptions = computed(() =>
  studentList.value.map((s) => ({
    label: s.name
      ? `${s.name}（ID: ${s.id}）`
      : `未命名（ID: ${s.id}）`,
    value: s.id,
  })),
);

async function loadStudents() {
  studentLoading.value = true;
  studentLoadError.value = null;
  try {
    studentList.value = (await getStudentList({ page_size: 100 })) || [];
    if (studentList.value.length === 0) {
      studentLoadError.value = '暂无可选考生';
    }
  } catch (e: any) {
    studentLoadError.value = String(e?.message ?? '考生列表加载失败');
  } finally {
    studentLoading.value = false;
  }
}
onMounted(loadStudents);

// ===== 表单状态 =====
const selectedId = ref<number | undefined>(undefined);
const text = ref('');
const year = ref<number | undefined>(undefined);
const analyzing = ref(false);
const result = ref<DemandAnalysisResult | null>(null);
const resultError = ref<{ status?: number; message: string } | null>(null);
const prefillStatus = ref<'loading' | 'loaded' | 'none' | ''>('');
// B 方案：数据源加载失败页面内持久标注（不弹 toast，失败可回看）
const loadErrors = ref<string[]>([]);
function pushLoadError(e: any, what: string) {
  const msg = describeLoadError(e, what);
  if (!loadErrors.value.includes(msg)) loadErrors.value.push(msg);
}

// ===== 历史预填（选中后自动；失败静默不阻塞） =====
async function loadHistory(id: number) {
  prefillStatus.value = 'loading';
  try {
    const h = await getDemandAnalysisHistory(id);
    const raw = h?.raw_demand ?? '';
    text.value = raw;
    prefillStatus.value = raw ? 'loaded' : 'none';
  } catch (e: any) {
    prefillStatus.value = ''; // 失败静默
    pushLoadError(e, '需求历史');
  }
}
function handleStudentChange(value: unknown) {
  result.value = null;
  resultError.value = null;
  const id = Number(value);
  if (Number.isInteger(id) && id > 0) {
    void loadHistory(id);
  }
}

// ===== 映射工具 =====
const STRATEGY_META: Record<string, { color: string; text: string }> = {
  QW: { color: 'blue', text: '需求量化' },
  BT: { color: 'green', text: '批量' },
  RULE: { color: 'orange', text: '规则' },
};
const RISK_META: Record<string, string> = {
  AG: '激进',
  CO: '保守',
  BA: '均衡',
};

function dash(v: unknown): string {
  return v == null || v === '' ? '—' : String(v);
}
function strategyText(v: unknown): string {
  const s = String(v ?? '');
  return (STRATEGY_META[s]?.text ?? s) || '—';
}
function strategyColor(v: unknown): string {
  return STRATEGY_META[String(v ?? '')]?.color ?? 'default';
}
function riskText(v: unknown): string {
  const s = String(v ?? '');
  return (RISK_META[s] ?? s) || '—';
}
function examCategoryLabel(c: DemandAnalysisResult['exam_category']) {
  if (!c) return '—';
  return `${dash(c.type)} · ${dash(c.category)}`;
}
function confFormatter(text: unknown) {
  return text == null ? '—' : Number(text).toFixed(2);
}
function dashFormatter(text: unknown) {
  return dash(text);
}

const majorColumns = [
  { title: '专业名称', dataIndex: 'name' },
  { title: '大类', dataIndex: 'cat' },
  { title: '级别', dataIndex: 'lvl' },
  { title: '优先级', dataIndex: 'pri' },
  { title: '置信度', dataIndex: 'conf', customRender: ({ text }: any) => confFormatter(text) },
];
const regionColumns = [
  { title: '省份', dataIndex: 'prv', customRender: ({ text }: any) => dashFormatter(text) },
  { title: '城市', dataIndex: 'cty', customRender: ({ text }: any) => dashFormatter(text) },
  { title: '级别', dataIndex: 'lvl' },
  { title: '优先级', dataIndex: 'pri' },
  { title: '原因', dataIndex: 'rsn' },
];

// ===== 提交 =====
function extract400Message(e: any): string {
  if (e?.errors && typeof e.errors === 'object') {
    const firstArr = Object.values(e.errors)[0];
    if (Array.isArray(firstArr) && firstArr.length > 0) {
      return String(firstArr[0]);
    }
  }
  return String(e?.message ?? '');
}

async function startAnalysis() {
  resultError.value = null;
  result.value = null;
  if (!selectedId.value) {
    message.warning('请先选择考生');
    return;
  }
  const t = text.value.trim();
  if (t.length < 5) {
    // 🔴 前端拦截，不发请求（判据 8）
    message.warning('需求文本至少 5 个字符');
    return;
  }
  analyzing.value = true;
  try {
    const r = await demandAnalysis({
      student_id: selectedId.value,
      text: t,
      admission_year: year.value,
    });
    result.value = r;
  } catch (e: any) {
    const status: number | undefined = e?.__httpStatus;
    const msg =
      status === 400 ? extract400Message(e) : String(e?.message ?? e ?? '');
    resultError.value = { status, message: msg };
  } finally {
    analyzing.value = false;
  }
}

function resetForm() {
  selectedId.value = undefined;
  text.value = '';
  year.value = undefined;
  result.value = null;
  resultError.value = null;
  prefillStatus.value = '';
}
</script>

<template>
  <Page
    content-class="p-6"
    description="输入考生需求文本，AI 提取结构化志愿偏好"
    title="需求量化分析"
  >
    <!-- B 方案：空态保留 + 一行持久说明（不弹 toast，失败可回看） -->
    <div
      v-if="loadErrors.length"
      data-testid="load-error-bar"
      class="mb-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600"
    >
      <div v-for="(m, i) in loadErrors" :key="i">{{ m }}</div>
    </div>

    <!-- AS 页面级拒绝：整块提示，表单不可操作 -->
    <div
      v-if="!isAllowed"
      class="rounded-lg bg-white p-8 text-center shadow"
    >
      <div class="text-lg font-medium text-red-600">
        当前账号无权使用需求量化分析
      </div>
      <div class="mt-2 text-sm text-gray-500">
        仅 IA / SA / CS 角色可使用该功能。
      </div>
    </div>

    <template v-else>
      <!-- 卡片 A：输入区 -->
      <div class="mb-6 rounded-lg bg-white p-6 shadow">
        <h2 class="mb-4 flex items-center text-lg font-semibold">
          <UserRoundPen class="mr-2" />
          需求输入
        </h2>
        <div class="mb-4">
          <div class="mb-1 font-medium">选择考生</div>
          <ASelect
            v-model:value="selectedId"
            show-search
            option-filter-prop="label"
            :loading="studentLoading"
            :options="studentOptions"
            placeholder="请选择考生"
            style="width: 100%"
            @change="handleStudentChange"
          />
          <div v-if="studentLoadError" class="mt-1 text-xs text-red-500">
            {{ studentLoadError }}
          </div>
        </div>
        <div class="mb-4">
          <div class="mb-1 font-medium">需求文本</div>
          <ATextarea
            v-model:value="text"
            :maxlength="2000"
            :rows="6"
            show-count
            placeholder="请描述考生成绩、目标专业、地域、学费等需求"
          />
          <div
            v-if="prefillStatus === 'loaded'"
            class="mt-1 text-xs text-gray-400"
          >
            已载入历史需求
          </div>
          <div
            v-else-if="prefillStatus === 'none'"
            class="mt-1 text-xs text-gray-400"
          >
            无历史记录
          </div>
        </div>
        <div class="mb-4">
          <div class="mb-1 font-medium">招生年份</div>
          <AInputNumber
            v-model:value="year"
            :min="2020"
            :max="2035"
            placeholder="留空则自动识别"
            style="width: 220px"
          />
        </div>
        <div>
          <AButton
            type="primary"
            :loading="analyzing"
            @click="startAnalysis"
          >
            开始分析
          </AButton>
          <AButton class="ml-2" @click="resetForm">重置</AButton>
        </div>
      </div>

      <!-- 卡片 B：结果区 -->
      <div class="rounded-lg bg-white p-6 shadow">
        <h2 class="mb-4 flex items-center text-lg font-semibold">
          <InspectionPanel class="mr-2" />
          分析结果
        </h2>

        <!-- 分析中 -->
        <ASkeleton v-if="analyzing" active :paragraph="{ rows: 6 }" />

        <!-- 403：无权为该考生执行分析 -->
        <div
          v-else-if="resultError && resultError.status === 403"
          class="rounded border border-red-200 bg-red-50 p-4 text-red-600"
        >
          当前账号无权为该考生执行分析
        </div>
        <!-- 404 -->
        <div
          v-else-if="resultError && resultError.status === 404"
          class="rounded border border-orange-200 bg-orange-50 p-4 text-orange-600"
        >
          考生不存在
        </div>
        <!-- 400 -->
        <div
          v-else-if="resultError && resultError.status === 400"
          class="rounded border border-yellow-200 bg-yellow-50 p-4 text-yellow-700"
        >
          {{ resultError.message }}
        </div>
        <!-- 500 / 其它 -->
        <div
          v-else-if="resultError"
          class="rounded border border-red-200 bg-red-50 p-4 text-red-600"
        >
          分析失败，请稍后重试
          <span class="text-sm">（{{ resultError.message }}）</span>
        </div>

        <!-- 成功结果 -->
        <div v-else-if="result">
          <!-- 概要条 -->
          <div class="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <span>
              策略：
              <ATag :color="strategyColor(result.strategy ?? result.metadata?.src)">
                {{ strategyText(result.strategy ?? result.metadata?.src) }}
              </ATag>
            </span>
            <span>耗时：{{ typeof result.duration === 'number' ? `${result.duration.toFixed(2)} 秒` : '—' }}</span>
            <span>模型：{{ dash(result.metadata?.model) }}</span>
            <span>文本长度：{{ dash(result.metadata?.len) }}</span>
            <span>分析时间：{{ formatTime(result.metadata?.time) }}</span>
          </div>

          <!-- 四宫格描述 -->
          <div class="mb-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div class="rounded border p-4">
              <div class="text-sm text-gray-500">院校类型</div>
              <div class="mt-1 font-medium">{{ dash(result.sch_type) }}</div>
            </div>
            <div class="rounded border p-4">
              <div class="text-sm text-gray-500">职业目标</div>
              <div class="mt-1 font-medium">{{ dash(result.career_goal) }}</div>
            </div>
            <div class="rounded border p-4">
              <div class="text-sm text-gray-500">风险偏好</div>
              <div class="mt-1 font-medium">{{ riskText(result.risk_tol) }}</div>
            </div>
            <div class="rounded border p-4">
              <div class="text-sm text-gray-500">科类</div>
              <div class="mt-1 font-medium">{{ examCategoryLabel(result.exam_category) }}</div>
            </div>
          </div>

          <!-- 专业偏好表 -->
          <div class="mb-4">
            <div class="mb-2 font-medium">专业偏好</div>
            <ATable
              :columns="majorColumns"
              :data-source="result.major_preference ?? []"
              :pagination="false"
              :row-key="(r: any) => r.name ?? r.cat ?? String(r.pri)"
              size="small"
            />
          </div>

          <!-- 地域偏好表 -->
          <div class="mb-4">
            <div class="mb-2 font-medium">地域偏好</div>
            <ATable
              :columns="regionColumns"
              :data-source="result.region_preference ?? []"
              :pagination="false"
              :row-key="(r: any) => (r.prv ?? '') + (r.cty ?? '') + (r.pri ?? 0)"
              size="small"
            />
          </div>

          <!-- 分数要求 / 特殊要求 / 约束条件 -->
          <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div class="rounded border p-4">
              <div class="mb-1 font-medium">分数要求</div>
              <template v-if="result.score_req">
                <div>期望分数：{{ dash(result.score_req.exp_score) }}</div>
                <div>期望位次：{{ dash(result.score_req.exp_rank) }}</div>
                <div>分数区间：{{ result.score_req.score_range ? JSON.stringify(result.score_req.score_range) : '—' }}</div>
              </template>
              <div v-else class="text-gray-400">—</div>
            </div>
            <div class="rounded border p-4">
              <div class="mb-1 font-medium">特殊要求</div>
              <div v-if="(result.special_req ?? []).length > 0" class="flex flex-wrap gap-1">
                <ATag v-for="(s, i) in result.special_req" :key="i" color="blue">{{ s }}</ATag>
              </div>
              <div v-else class="text-gray-400">无</div>
            </div>
            <div class="rounded border p-4">
              <div class="mb-1 font-medium">约束条件</div>
              <div class="flex flex-wrap gap-1">
                <ATag
                  v-if="result.constraint_req?.target_region_only"
                  color="orange"
                >
                  仅限目标地区
                </ATag>
                <ATag
                  v-if="result.constraint_req?.tuition_max != null"
                  color="green"
                >
                  学费上限 {{ result.constraint_req.tuition_max }}
                </ATag>
                <span
                  v-if="result.constraint_req?.tuition_pref"
                  class="text-sm"
                >
                  {{ result.constraint_req.tuition_pref }}
                </span>
              </div>
            </div>
          </div>
        </div>

        <!-- 初始提示 -->
        <div v-else class="py-10 text-center text-gray-400">
          选择考生并填写需求文本后，点击「开始分析」查看结果。
        </div>
      </div>
    </template>
  </Page>
</template>