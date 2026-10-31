<script setup lang="ts">
import type { AdmissionCode, AdmissionMajor } from '#/api/core_data/admission';
import type { BatchPredictionItem } from '#/api/ai_analysis/prediction';
import type { Student } from '#/api/workflow/student';

import { computed, onMounted, ref, watch } from 'vue';

import { Button as AButton, Select as ASelect, Tag as ATag } from 'ant-design-vue';

import { batchPrediction } from '#/api/ai_analysis/prediction';
import {
  getAdmissionCodes,
  getAdmissionMajors,
} from '#/api/core_data/admission';
import { getStudentListPage } from '#/api/workflow/student';
import { describeLoadError } from '#/utils/load-error';

/**
 * M4-FE-11 · 批量梯度预测页
 * 选一个考生 + 多个专业 → 一次返回每条专业的梯度档位（冲刺/稳妥/保底/垫）。
 * 四步联动：考生 → 年份 → 院校 → 专业。
 */
defineOptions({ name: 'BatchPredictionPage' });

/** 后端硬上限：batch-prediction 单次最多 50 个专业，第 51 个直接 400。此处前置拦截。 */
const MAX_BATCH_MAJORS = 50;

// ===== ① 考生 =====
const students = ref<Student[]>([]);
const selectedStudentId = ref<number | undefined>(undefined);
const studentOptions = computed(() =>
  students.value.map((s) => ({
    label: s.name ?? `未命名（ID: ${s.id}）`,
    value: s.id,
  })),
);
const selectedStudent = computed(() =>
  students.value.find((s) => s.id === selectedStudentId.value),
);

// ===== ② 年份 =====
// 🔴 后端无年份枚举接口，2026 年暂无数据（PM 10-27 实测）。改此处前需先确认 admission_codes 出现 2026 数据。
// 🔴 禁用 new Date().getFullYear() —— 会默认到 2026 从而查出 0 条院校。
const YEARS = [2025, 2024, 2023];
const yearOptions = YEARS.map((y) => ({ label: `${y}`, value: y }));
const selectedYear = ref<number>(2025);

// ===== ③ 院校 =====
const codes = ref<AdmissionCode[]>([]);
const selectedCodeId = ref<number | undefined>(undefined);
const codeOptions = computed(() =>
  codes.value.map((c) => ({
    label: c.project_name ?? `院校#${c.id}`,
    value: c.id,
  })),
);

// ===== ④ 专业 =====
const majors = ref<AdmissionMajor[]>([]);
const selectedMajorIds = ref<number[]>([]);
// 🔴 先不过滤科类：全量列出，选项上显示 candidate_type_display，由使用者判断
const majorOptions = computed(() =>
  majors.value.map((m) => ({
    label: `${m.major_name ?? m.major_code ?? `专业#${m.id}`}（${m.candidate_type_display}）`,
    value: m.id,
  })),
);
const majorNameMap = computed(() => {
  const map: Record<number, string> = {};
  for (const m of majors.value) {
    map[m.id] = m.major_name ?? m.major_code ?? `专业#${m.id}`;
  }
  return map;
});

// ===== 预测结果 =====
const loading = ref(false);
const predictions = ref<BatchPredictionItem[]>([]);
const total = ref(0);
const submitted = ref(false);
const errorMsg = ref('');
// B 方案：数据源加载失败页面内持久标注（不弹 toast，失败可回看）
const loadErrors = ref<string[]>([]);
function pushLoadError(e: any, what: string) {
  const msg = describeLoadError(e, what);
  if (!loadErrors.value.includes(msg)) loadErrors.value.push(msg);
}

const counts = computed(() => {
  const c = { pillow: 0, rush: 0, safe: 0, stable: 0 };
  for (const p of predictions.value) {
    if (p.error) continue;
    const grad = p.gradient;
    if (grad === 'rush') c.rush++;
    else if (grad === 'stable') c.stable++;
    else if (grad === 'safe') c.safe++;
    else if (grad === 'pillow') c.pillow++;
  }
  return c;
});

function gradientColor(label: string): string {
  const map: Record<string, string> = {
    冲刺: 'red',
    稳妥: 'blue',
    保底: 'green',
    垫: 'gray',
  };
  return map[label] ?? 'gray';
}

interface ResultRow {
  admission_major_id: number;
  name: string;
  gradient: string | null;
  gradient_label: string;
  score_gap: number | null | undefined;
  error: string | undefined;
}

const resultRows = computed<ResultRow[]>(() =>
  predictions.value.map((p) => ({
    admission_major_id: p.admission_major_id,
    name: majorNameMap.value[p.admission_major_id] ?? `专业#${p.admission_major_id}`,
    gradient: (p.gradient as string | null) ?? null,
    gradient_label: p.gradient_label ?? '',
    score_gap: p.score_gap,
    error: p.error,
  })),
);

// ===== 数据加载 =====
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('请求超时（30 秒），请稍后重试')),
      ms,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

async function loadCodes() {
  const student = selectedStudent.value;
  if (!student) {
    codes.value = [];
    return;
  }
  try {
    codes.value = await getAdmissionCodes({
      admission_year: selectedYear.value,
      exam_type: student.exam_type,
    });
  } catch (e: any) {
    codes.value = [];
    pushLoadError(e, '院校列表');
  }
}

async function loadMajors() {
  if (!selectedCodeId.value) {
    majors.value = [];
    return;
  }
  try {
    majors.value = await getAdmissionMajors({
      admission_code_id: selectedCodeId.value,
      limit: 500,
    });
  } catch (e: any) {
    majors.value = [];
    pushLoadError(e, '专业列表');
  }
}

/** 多选超上限时截断并提示（后端第 51 个即 400，不让用户白等一次请求） */
function handleMajorChange(ids: number[]) {
  if (ids.length <= MAX_BATCH_MAJORS) {
    errorMsg.value = '';
    return;
  }
  selectedMajorIds.value = ids.slice(0, MAX_BATCH_MAJORS);
  errorMsg.value = `单次最多选择 ${MAX_BATCH_MAJORS} 个专业，已保留前 ${MAX_BATCH_MAJORS} 个`;
}

async function submit() {
  if (!selectedStudentId.value || selectedMajorIds.value.length === 0) return;
  if (selectedMajorIds.value.length > MAX_BATCH_MAJORS) {
    errorMsg.value = `单次最多预测 ${MAX_BATCH_MAJORS} 个专业，当前已选 ${selectedMajorIds.value.length} 个，请减少后重试`;
    return;
  }
  loading.value = true;
  submitted.value = false;
  errorMsg.value = '';
  try {
    const res = await withTimeout(
      batchPrediction({
        student_id: selectedStudentId.value,
        admission_major_ids: selectedMajorIds.value,
      }),
      30_000,
    );
    predictions.value = res?.predictions ?? [];
    total.value = res?.total ?? predictions.value.length;
    submitted.value = true;
  } catch (err) {
    errorMsg.value =
      err instanceof Error ? err.message : '批量预测失败，请稍后重试';
    predictions.value = [];
    submitted.value = false;
  } finally {
    loading.value = false;
  }
}

watch(selectedStudentId, () => {
  selectedCodeId.value = undefined;
  codes.value = [];
  majors.value = [];
  selectedMajorIds.value = [];
  predictions.value = [];
  submitted.value = false;
  total.value = 0;
  errorMsg.value = '';
  if (selectedStudent.value) {
    loadCodes();
  }
});

watch(selectedYear, () => {
  if (selectedStudent.value) {
    loadCodes();
  }
});

watch(selectedCodeId, () => {
  majors.value = [];
  selectedMajorIds.value = [];
  predictions.value = [];
  submitted.value = false;
  total.value = 0;
  errorMsg.value = '';
  if (selectedCodeId.value) {
    loadMajors();
  }
});

onMounted(async () => {
  try {
    const sp = await getStudentListPage({ page: 1, page_size: 100 });
    students.value = sp?.data ?? [];
  } catch (e: any) {
    students.value = [];
    pushLoadError(e, '考生列表');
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

    <h1 class="mb-6 text-2xl font-bold">批量梯度预测</h1>

    <!-- 选择区 -->
    <div class="mb-6 rounded-lg bg-white p-6 shadow">
      <h2 class="mb-4 text-lg font-semibold">选择考生与专业</h2>
      <p v-if="!selectedStudent" class="mb-3 text-sm text-gray-400">
        请先选择考生
      </p>
      <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <div class="mb-1 text-sm text-gray-600">① 考生</div>
          <ASelect
            v-model:value="selectedStudentId"
            :options="studentOptions"
            placeholder="请选择考生"
            style="width: 100%"
          />
        </div>
        <div>
          <div class="mb-1 text-sm text-gray-600">② 年份</div>
          <ASelect
            v-model:value="selectedYear"
            :disabled="!selectedStudent"
            :options="yearOptions"
            style="width: 100%"
          />
        </div>
        <div>
          <div class="mb-1 text-sm text-gray-600">③ 院校</div>
          <ASelect
            v-model:value="selectedCodeId"
            :disabled="!selectedStudent"
            :options="codeOptions"
            placeholder="请选择院校"
            style="width: 100%"
          />
        </div>
        <div>
          <div class="mb-1 text-sm text-gray-600">
            ④ 专业（可多选，单次最多 {{ MAX_BATCH_MAJORS }} 个）
          </div>
          <ASelect
            v-model:value="selectedMajorIds"
            :disabled="!selectedCodeId"
            mode="multiple"
            :options="majorOptions"
            placeholder="请选择专业"
            style="width: 100%"
            @change="handleMajorChange"
          />
        </div>
      </div>
      <div class="mt-5 flex items-center gap-3">
        <AButton
          type="primary"
          :disabled="!selectedStudentId || selectedMajorIds.length === 0"
          :loading="loading"
          @click="submit"
        >
          开始批量预测
        </AButton>
        <span
          v-if="!selectedStudentId || selectedMajorIds.length === 0"
          class="text-xs text-gray-400"
        >
          至少选择 1 个专业
        </span>
        <span v-if="errorMsg" class="text-sm text-red-500">{{ errorMsg }}</span>
      </div>
    </div>

    <!-- 结果区 -->
    <div class="rounded-lg bg-white p-6 shadow">
      <h2 class="mb-4 text-lg font-semibold">预测结果</h2>
      <div
        v-if="submitted && resultRows.length > 0"
        class="mb-4 flex flex-wrap gap-4 rounded bg-gray-50 px-4 py-2 text-sm"
      >
        <span>共 {{ total }} 条</span>
        <span>冲 <b class="text-red-500">{{ counts.rush }}</b></span>
        <span>稳 <b class="text-blue-500">{{ counts.stable }}</b></span>
        <span>保 <b class="text-green-600">{{ counts.safe }}</b></span>
        <span>垫 <b class="text-gray-500">{{ counts.pillow }}</b></span>
      </div>
      <p v-if="!submitted || resultRows.length === 0" class="text-sm text-gray-400">
        暂无结果，请选择专业后开始预测
      </p>
      <table v-else class="w-full text-left text-sm">
        <thead>
          <tr class="border-b text-gray-500">
            <th class="py-2">专业名</th>
            <th class="py-2">梯度</th>
            <th class="py-2">分数差</th>
            <th class="py-2">错误信息</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in resultRows" :key="row.admission_major_id" class="border-b">
            <td class="py-2">{{ row.name }}</td>
            <td class="py-2">
              <span v-if="row.error" class="text-gray-400">—</span>
              <span
                v-else-if="!row.gradient"
                class="text-sm text-amber-600"
              >
                科类不匹配
              </span>
              <ATag v-else :color="gradientColor(row.gradient_label)">
                {{ row.gradient_label || row.gradient }}
              </ATag>
            </td>
            <td class="py-2">
              <span v-if="row.error">—</span>
              <span v-else>{{ row.score_gap ?? '—' }}</span>
            </td>
            <td class="py-2">
              <span v-if="row.error" class="text-red-500">{{ row.error }}</span>
              <span v-else class="text-gray-400">—</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>