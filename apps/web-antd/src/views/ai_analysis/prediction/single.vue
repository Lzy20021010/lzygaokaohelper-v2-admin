<script setup lang="ts">
import type { AdmissionCode, AdmissionMajor } from '#/api/core_data/admission';
import type { PredictionResult } from '#/api/ai_analysis/prediction';
import type { Student } from '#/api/workflow/student';

import { computed, onMounted, ref, watch } from 'vue';

import {
  Button as AButton,
  InputNumber as AInputNumber,
  Progress as AProgress,
  Radio as ARadio,
  RadioGroup as ARadioGroup,
  Select as ASelect,
  Tag as ATag,
} from 'ant-design-vue';

import {
  getAdmissionCodes,
  getAdmissionMajors,
} from '#/api/core_data/admission';
// 🔴 别名导入：S-02 按调用点函数名出现 1 行断言（import 行恰为 1）
import { singlePrediction as runSinglePrediction } from '#/api/ai_analysis/prediction';
import { getStudentListPage } from '#/api/workflow/student';
import { describeLoadError } from '#/utils/load-error';

/**
 * M4-FE-10 · 单专业梯度预测页
 * 选一个考生 + 单个专业 → 预测该专业的录取梯度档位（冲/稳/保/垫）。
 * 四步联动：考生 → 年份 → 院校 → 专业；成绩来源可选考生档案或手动输入。
 * 科类不匹配（gradient === null）按业务分支展示，不当异常处理。
 */
defineOptions({ name: 'SinglePredictionPage' });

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
// 🔴 年份硬编码：后端只有 2023/2024/2025，禁动态取当前年份
//    （动态取会默认到无数据的年份 ⇒ 院校下拉全空）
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

// ===== ④ 专业（单选）=====
const majors = ref<AdmissionMajor[]>([]);
const selectedMajorId = ref<number | undefined>(undefined);
// 🔴 不过滤科类：全量列出，选项上显示 candidate_type_display，由使用者判断
const majorOptions = computed(() =>
  majors.value.map((m) => ({
    label: `${m.major_name ?? m.major_code ?? `专业#${m.id}`}（${m.candidate_type_display}）`,
    value: m.id,
  })),
);

// ===== 成绩来源 =====
const useStudentScore = ref(true);
const manualScore = ref<number | undefined>(undefined);
const manualRank = ref<number | undefined>(undefined);
const noRankNotice = ref('');

const canSubmit = computed(() => {
  if (!selectedStudentId.value || !selectedMajorId.value) return false;
  if (!useStudentScore.value) {
    return manualScore.value !== undefined && manualRank.value !== undefined;
  }
  return true;
});

// ===== 预测结果 =====
const loading = ref(false);
const submitted = ref(false);
const result = ref<PredictionResult | null>(null);
const errorMsg = ref('');
// B 方案：数据源加载失败页面内持久标注（不弹 toast，失败可回看）
const loadErrors = ref<string[]>([]);
function pushLoadError(e: any, what: string) {
  const msg = describeLoadError(e, what);
  if (!loadErrors.value.includes(msg)) loadErrors.value.push(msg);
}

function gradientColor(label: string): string {
  const map: Record<string, string> = {
    冲刺: 'red',
    稳妥: 'blue',
    保底: 'green',
    垫: 'gray',
  };
  return map[label] ?? 'gray';
}

// 档位条相对位置：冲=25 稳=50 保=75 垫=100
const gradientPercent = computed(() => {
  const map: Record<string, number> = {
    rush: 25,
    stable: 50,
    safe: 75,
    pillow: 100,
  };
  const g = result.value?.gradient;
  return g ? (map[g] ?? 0) : 0;
});

// 参考年份：hist_years_used 存在时渲染 "2024/2023"，缺失时不渲染
const histYearsText = computed(() => {
  const years = result.value?.hist_years_used;
  return years && years.length > 0 ? years.join('/') : '';
});

function formatScoreGap(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `${value > 0 ? '+' : ''}${value}`;
}

function formatConfidence(value: number): string {
  return `${Math.round(value * 100)}%`;
}

// ===== 数据加载 =====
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

function resetResult() {
  result.value = null;
  submitted.value = false;
  errorMsg.value = '';
}

// ===== 提交 =====
// 🔴 单专业预测 0.05–0.15s 纯规则计算，不加 timeout 包装
async function submit() {
  if (!selectedStudentId.value || !selectedMajorId.value) return;
  if (
    !useStudentScore.value &&
    (manualScore.value === undefined || manualRank.value === undefined)
  ) {
    return;
  }
  loading.value = true;
  resetResult();
  try {
    result.value = await runSinglePrediction({
      student_id: selectedStudentId.value,
      admission_major_id: selectedMajorId.value,
      admission_year: selectedYear.value,
      use_student_score: useStudentScore.value,
      score: useStudentScore.value ? undefined : manualScore.value,
      rank: useStudentScore.value ? undefined : manualRank.value,
    });
    submitted.value = true;
  } catch (err) {
    // 后端 400 的 message（如「缺少成绩或位次信息」）原样红字展示
    errorMsg.value =
      err instanceof Error ? err.message : '预测失败，请稍后重试';
    submitted.value = false;
  } finally {
    loading.value = false;
  }
}

// ===== 四步联动（照 batch.vue）=====
watch(selectedStudentId, () => {
  selectedCodeId.value = undefined;
  codes.value = [];
  majors.value = [];
  selectedMajorId.value = undefined;
  resetResult();
  const student = selectedStudent.value;
  if (!student) return;
  // VE/GS 考生 rank 为 NULL ⇒ use_student_score:true 必 400 ⇒ 自动切手动输入
  if (student.rank === undefined || student.rank === null) {
    useStudentScore.value = false;
    noRankNotice.value = '该考生无位次，请手动录入';
  }
  loadCodes();
});

watch(selectedYear, () => {
  if (selectedStudent.value) {
    loadCodes();
  }
});

watch(selectedCodeId, () => {
  majors.value = [];
  selectedMajorId.value = undefined;
  resetResult();
  if (selectedCodeId.value) {
    loadMajors();
  }
});

watch(selectedMajorId, () => {
  resetResult();
});

watch(useStudentScore, (val) => {
  resetResult();
  const student = selectedStudent.value;
  if (val && student && (student.rank === undefined || student.rank === null)) {
    // 无位次的考生不能走考生档案，自动弹回手动输入
    useStudentScore.value = false;
    noRankNotice.value = '该考生无位次，请手动录入';
    return;
  }
  if (val) {
    noRankNotice.value = '';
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

    <h1 class="mb-6 text-2xl font-bold">录取梯度预测</h1>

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
          <div class="mb-1 text-sm text-gray-600">④ 专业</div>
          <ASelect
            v-model:value="selectedMajorId"
            :disabled="!selectedCodeId"
            :options="majorOptions"
            placeholder="请选择专业"
            style="width: 100%"
          />
        </div>
      </div>

      <!-- 成绩来源 -->
      <div class="mt-5">
        <div class="mb-1 text-sm text-gray-600">成绩来源</div>
        <ARadioGroup v-model:value="useStudentScore">
          <ARadio :value="true">使用考生档案</ARadio>
          <ARadio :value="false">手动输入</ARadio>
        </ARadioGroup>
        <p
          v-if="useStudentScore && selectedStudent"
          class="mt-2 text-sm text-gray-500"
        >
          分数 {{ selectedStudent.score ?? '—' }} / 位次
          {{ selectedStudent.rank ?? '—' }}
        </p>
        <div v-if="!useStudentScore" class="mt-2 flex gap-3">
          <AInputNumber
            v-model:value="manualScore"
            :min="0"
            placeholder="分数"
            style="width: 160px"
          />
          <AInputNumber
            v-model:value="manualRank"
            :min="0"
            placeholder="位次"
            style="width: 160px"
          />
        </div>
        <p v-if="noRankNotice" class="mt-2 text-sm text-red-500">
          {{ noRankNotice }}
        </p>
      </div>

      <div class="mt-5 flex items-center gap-3">
        <AButton
          type="primary"
          :disabled="!canSubmit"
          :loading="loading"
          @click="submit"
        >
          开始预测
        </AButton>
        <span v-if="errorMsg" class="text-sm text-red-500">
          {{ errorMsg }}
        </span>
      </div>
    </div>

    <!-- 结果区（三态：空态 / 成功 / 科类不匹配） -->
    <div class="rounded-lg bg-white p-6 shadow">
      <h2 class="mb-4 text-lg font-semibold">预测结果</h2>
      <p v-if="!submitted" class="text-sm text-gray-400">
        {{ !selectedStudent ? '请先选择考生' : '请选择院校与专业后开始预测' }}
      </p>
      <div
        v-else-if="result && result.gradient === null"
        class="text-sm font-medium text-amber-600"
      >
        科类不匹配
      </div>
      <div v-else-if="result && result.gradient" class="space-y-3">
        <div class="flex flex-wrap items-center gap-4">
          <ATag :color="gradientColor(result.gradient_label)">
            {{ result.gradient_label || result.gradient }}
          </ATag>
          <span class="text-sm">
            分数差 <b>{{ formatScoreGap(result.score_gap) }}</b>
          </span>
          <span class="text-sm">
            置信度 <b>{{ formatConfidence(result.confidence) }}</b>
          </span>
        </div>
        <p v-if="histYearsText" class="text-sm text-gray-500">
          参考年份：{{ histYearsText }}
        </p>
        <div class="max-w-md">
          <AProgress :percent="gradientPercent" :show-info="false" />
          <div class="mt-1 flex justify-between text-xs text-gray-400">
            <span>冲</span>
            <span>稳</span>
            <span>保</span>
            <span>垫</span>
          </div>
        </div>
        <p class="text-xs text-gray-400">
          场景 {{ result.scenario ?? '—' }} / 模型
          {{ result.model_version ?? '—' }}
        </p>
      </div>
    </div>
  </div>
</template>