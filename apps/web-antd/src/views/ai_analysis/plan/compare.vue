<script setup lang="ts">
import type { Plan } from '#/api/workflow/plan';
import type { Student } from '#/api/workflow/student';

import { computed, onMounted, ref, watch } from 'vue';

import {
  Empty as AEmpty,
  Progress as AProgress,
  Select as ASelect,
  Tag as ATag,
  message,
} from 'ant-design-vue';

import { getPlanDetail, getStudentPlans } from '#/api/workflow/plan';
import { getStudentList } from '#/api/workflow/student';
import { describeLoadError } from '#/utils/load-error';

/**
 * M4-FE-14 · 方案对比页
 * 同一考生任选两份方案并排对比，按 volunteer_index 对齐，高亮增/删/改/改档，并给出「方案相似度」。
 * 相似度 = 未变志愿数 / 两份方案 volunteer_index 并集大小；指标口径按提示词规定。
 */
defineOptions({ name: 'PlanComparisonPage' });

// ===== 考生与方案列表 =====
const students = ref<Student[]>([]);
const studentLoading = ref(false);
const selectedStudentId = ref<number | undefined>(undefined);
const plans = ref<Plan[]>([]);
const loading = ref(false);
// B 方案：数据源加载失败页面内持久标注（不弹 toast，失败可回看）
const loadErrors = ref<string[]>([]);
function pushLoadError(e: any, what: string) {
  const msg = describeLoadError(e, what);
  if (!loadErrors.value.includes(msg)) loadErrors.value.push(msg);
}

const studentOptions = computed(() =>
  students.value.map((s) => ({
    label: `${s.name || '未命名'}（ID: ${s.id}）`,
    value: s.id,
  })),
);

function planOptionLabel(p: Plan): string {
  return `${p.name}（${p.type_display ?? p.type}${p.is_final ? ' · 终稿' : ''}）`;
}

// ===== 方案 A / B 选择 =====
const planAId = ref<number | null>(null);
const planBId = ref<number | null>(null);
const detailA = ref<Plan | null>(null);
const detailB = ref<Plan | null>(null);

const aOptions = computed(() =>
  plans.value
    .filter((p) => p.id !== planBId.value)
    .map((p) => ({ label: planOptionLabel(p), value: p.id })),
);
const bOptions = computed(() =>
  plans.value
    .filter((p) => p.id !== planAId.value)
    .map((p) => ({ label: planOptionLabel(p), value: p.id })),
);

// 默认自动配对：有 AI 与非 AI ⇒ A=最新 AI、B=最新非 AI；否则取最新两份
function autoPair(list: Plan[]): { a: number | null; b: number | null } {
  const sorted = [...list].sort((x, y) => y.id - x.id);
  if (sorted.length === 0) return { a: null, b: null };
  const aiList = sorted.filter((p) => p.type === 'AI');
  const nonAiList = sorted.filter((p) => p.type !== 'AI');
  if (aiList.length > 0 && nonAiList.length > 0) {
    return { a: aiList[0].id, b: nonAiList[0].id };
  }
  return { a: sorted[0].id, b: sorted[1]?.id ?? null };
}

async function loadDetail(which: 'A' | 'B', id: number) {
  try {
    const d = await getPlanDetail(id);
    if (which === 'A') detailA.value = d;
    else detailB.value = d;
  } catch (e: any) {
    message.error(String(e?.message ?? '方案详情加载失败'));
  }
}

watch(planAId, (id) => {
  if (id != null) {
    void loadDetail('A', id);
  } else {
    detailA.value = null;
  }
});
watch(planBId, (id) => {
  if (id != null) {
    void loadDetail('B', id);
  } else {
    detailB.value = null;
  }
});

async function handleStudentChange() {
  plans.value = [];
  planAId.value = null;
  planBId.value = null;
  detailA.value = null;
  detailB.value = null;
  const id = selectedStudentId.value;
  if (!id) return;
  loading.value = true;
  try {
    const list = (await getStudentPlans(id)) || [];
    plans.value = list;
    const pair = autoPair(list);
    planAId.value = pair.a;
    planBId.value = pair.b;
  } catch (e: any) {
    message.error(String(e?.message ?? '方案列表加载失败'));
  } finally {
    loading.value = false;
  }
}

// ===== 对比算法（按 volunteer_index 对齐）=====
type DiffKind = '未变' | '改' | '改档' | '删' | '增';

interface Row {
  key: number;
  aUni: string;
  aMajor: string;
  aGrad: string;
  bUni: string;
  bMajor: string;
  bGrad: string;
  kind: DiffKind;
}

function dash(v: unknown): string {
  return v == null || v === '' ? '—' : String(v);
}

const rows = computed<Row[]>(() => {
  const aPlan = detailA.value?.content?.optimal_plan ?? [];
  const bPlan = detailB.value?.content?.optimal_plan ?? [];
  const aMap = new Map<number, Record<string, any>>();
  const bMap = new Map<number, Record<string, any>>();
  for (const it of aPlan) aMap.set(Number(it.volunteer_index), it);
  for (const it of bPlan) bMap.set(Number(it.volunteer_index), it);
  const indexes = [...new Set([...aMap.keys(), ...bMap.keys()])].sort(
    (x, y) => x - y,
  );
  const out: Row[] = [];
  for (const idx of indexes) {
    const a = aMap.get(idx);
    const b = bMap.get(idx);
    const aUni = dash(a?.university_name);
    const aMajor = dash(a?.major_name);
    const aGrad = dash(a?.gradient_label);
    const bUni = dash(b?.university_name);
    const bMajor = dash(b?.major_name);
    const bGrad = dash(b?.gradient_label);
    let kind: DiffKind = '未变';
    if (a && b) {
      if (aUni === bUni && aMajor === bMajor) {
        kind = aGrad === bGrad ? '未变' : '改档';
      } else {
        kind = '改';
      }
    } else if (a) {
      kind = '删';
    } else if (b) {
      kind = '增';
    }
    out.push({ key: idx, aUni, aMajor, aGrad, bUni, bMajor, bGrad, kind });
  }
  return out;
});

const summary = computed(() => {
  let add = 0;
  let del = 0;
  let chg = 0;
  let chgGrade = 0;
  for (const r of rows.value) {
    if (r.kind === '增') add++;
    else if (r.kind === '删') del++;
    else if (r.kind === '改档') chgGrade++;
    else if (r.kind === '改') chg++;
  }
  return { add, del, chg, chgGrade };
});

// 相似度 = 未变志愿数 / volunteer_index 并集大小
const similarity = computed(() => {
  const list = rows.value;
  const total = list.length;
  if (total === 0) return { percent: 0, unchanged: 0, total: 0 };
  const unchanged = list.filter((r) => r.kind === '未变').length;
  const percent = Math.round((unchanged / total) * 100);
  return { percent, unchanged, total };
});

function similarStatus(pct: number): 'exception' | 'normal' | 'success' | 'warning' {
  if (pct >= 80) return 'success';
  if (pct >= 50) return 'warning';
  return 'exception';
}

function rowClass(kind: DiffKind): string {
  switch (kind) {
    case '改档':
      return 'bg-purple-50';
    case '改':
      return 'bg-orange-50';
    case '删':
      return 'bg-red-50';
    case '增':
      return 'bg-green-50';
    default:
      return '';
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

    <h1 class="mb-1 text-2xl font-bold">方案对比</h1>
    <p class="mb-6 text-sm text-gray-500">
      AI 方案 vs 咨询师方案 —— 相似度即两者的贴合程度
    </p>

    <!-- 选择区 -->
    <div class="mb-6 rounded-lg bg-white p-6 shadow">
      <div class="mb-4 flex flex-wrap items-end gap-4">
        <div class="min-w-[240px]">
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
        <div class="min-w-[280px]">
          <div class="mb-1 text-sm text-gray-600">方案 A</div>
          <ASelect
            v-model:value="planAId"
            :disabled="plans.length === 0"
            :options="aOptions"
            placeholder="选择方案 A"
            style="width: 100%"
          />
        </div>
        <div class="min-w-[280px]">
          <div class="mb-1 text-sm text-gray-600">方案 B</div>
          <ASelect
            v-model:value="planBId"
            :disabled="plans.length === 0"
            :options="bOptions"
            placeholder="选择方案 B"
            style="width: 100%"
          />
        </div>
      </div>
    </div>

    <!-- 结果区 -->
    <div class="rounded-lg bg-white p-6 shadow">
      <AEmpty v-if="!selectedStudentId" description="请先选择考生" />
      <AEmpty
        v-else-if="plans.length === 0"
        description="该考生暂无方案"
      />
      <AEmpty
        v-else-if="!detailA || !detailB"
        description="正在载入方案…"
      />

      <template v-else>
        <!-- 汇总条 -->
        <div class="mb-4 flex flex-wrap gap-4 rounded bg-gray-50 px-4 py-2 text-sm">
          <span>共 {{ rows.length }} 项</span>
          <span>增 <b class="text-green-600">{{ summary.add }}</b></span>
          <span>删 <b class="text-red-500">{{ summary.del }}</b></span>
          <span>改 <b class="text-orange-500">{{ summary.chg }}</b></span>
          <span>改档 <b class="text-purple-600">{{ summary.chgGrade }}</b></span>
        </div>

        <!-- 方案相似度 -->
        <div class="mb-4 max-w-md rounded border p-4">
          <div class="mb-1 text-sm font-medium">
            方案相似度
            <b class="text-lg">{{ similarity.percent }}%</b>
          </div>
          <AProgress
            :percent="similarity.percent"
            :status="similarStatus(similarity.percent)"
          />
          <div class="mt-1 text-xs text-gray-400">
            未变 {{ similarity.unchanged }} / 共 {{ similarity.total }} 项
          </div>
        </div>

        <!-- 对比表 -->
        <div class="overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead>
              <tr class="border-b text-gray-500">
                <th class="py-2 pr-4">序</th>
                <th class="py-2 pr-4">方案 A（院校/专业/梯度）</th>
                <th class="py-2 pr-4">方案 B（院校/专业/梯度）</th>
                <th class="py-2">差异类型</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="r in rows"
                :key="r.key"
                :class="rowClass(r.kind)"
                class="border-b"
              >
                <td class="py-2 pr-4">{{ r.key }}</td>
                <td class="py-2 pr-4">
                  <div>{{ r.aUni }}</div>
                  <div class="text-xs text-gray-500">{{ r.aMajor }}</div>
                  <div class="text-xs text-gray-500">{{ r.aGrad }}</div>
                </td>
                <td class="py-2 pr-4">
                  <div>{{ r.bUni }}</div>
                  <div class="text-xs text-gray-500">{{ r.bMajor }}</div>
                  <div class="text-xs text-gray-500">{{ r.bGrad }}</div>
                </td>
                <td class="py-2">
                  <ATag v-if="r.kind === '改档'" color="purple">
                    {{ r.kind }}（{{ r.aGrad }} → {{ r.bGrad }}）
                  </ATag>
                  <ATag v-else-if="r.kind === '改'" color="orange">{{ r.kind }}</ATag>
                  <ATag v-else-if="r.kind === '删'" color="red">{{ r.kind }}</ATag>
                  <ATag v-else-if="r.kind === '增'" color="green">{{ r.kind }}</ATag>
                  <span v-else class="text-gray-400">未变</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </div>
  </div>
</template>