<script setup lang="ts">
/**
 * FE-15a · 填报工作台 - 候选区（本笔只做左半部分）
 * 路由：/workflow/plan-workbench（相对路径，父级已带 /workflow）
 * 左侧：选考生 → RAG 检索候选院校专业 → 显示梯度 → 收藏（本笔只暂存内存，落库在 C 笔）
 * 右侧：本笔为占位区，「志愿表将在本笔之后接入」；可编辑志愿表在下一笔（FE-15b）接入。
 *
 * 🔴 禁词：页面语义：只展示梯度档位，不展示录取比例类指标；旧方案 content 残留相关字段一律忽略、禁渲染。
 * 🔴 梯度四档：rush=冲刺红 / stable=稳妥蓝 / safe=保底绿 / pillow=垫灰（必须认第四档）。
 * 🔴 梯度必须批量算：先 resolveAdmissionMajors 映射，再一次 batchPrediction，禁逐行单条预测调用。
 * 🔴 服务进度只读展示，禁止自动 PATCH 任何状态。
 */
import type { TableColumnsType } from 'ant-design-vue';

import { computed, h, onMounted, ref } from 'vue';

import {
  Button as AButton,
  Card as ACard,
  Input as AInput,
  Select as ASelect,
  Table as ATable,
  Tag as ATag,
  Tooltip as ATooltip,
  message,
} from 'ant-design-vue';

import { batchPrediction } from '#/api/ai_analysis/prediction';
import { resolveAdmissionMajors } from '#/api/core_data/admission-data';
import { ragSearch, type RagSearchItem } from '#/api/rag/search';
import { getStudentPlans } from '#/api/workflow/plan';
import { getStudentProgress } from '#/api/workflow/progress';
import { getStudentList, type Student } from '#/api/workflow/student';

// ===== 梯度四档（后端可能只返前三档，前端必须认第四档 pillow）=====
const GRADIENT_META: Record<string, { label: string; color: string }> = {
  rush: { label: '冲刺', color: 'red' },
  stable: { label: '稳妥', color: 'blue' },
  safe: { label: '保底', color: 'green' },
  pillow: { label: '垫', color: 'default' },
};

/** 收藏元素结构（C 笔落库要用，本笔就按这个建） */
interface FavoriteItem {
  volunteer_index?: number;
  university_name: string;
  major_name: string;
  gradient_label: string;
  note?: string;
  saved_at: string;
}

// ===== 状态 =====
const students = ref<Student[]>([]);
const studentId = ref<number | null>(null);
const keyword = ref('');
const topK = ref(10);

const studentOptions = computed(() =>
  students.value.map((s) => ({
    label: s.name || `未命名（ID:${s.id}）`,
    value: s.id,
  })),
);

const topKOptions = [5, 10, 15, 20].map((n) => ({
  label: `top ${n}`,
  value: n,
}));
const loading = ref(false);
const searched = ref(false);
const results = ref<RagSearchItem[]>([]);
const resolvedMap = ref<Record<number, number>>({}); // admission_data_id -> admission_major_id
const gradientMap = ref<
  Record<number, { gradient: string; gradient_label: string }>
>({});
const favorites = ref<FavoriteItem[]>([]);
const favoritedIds = ref<Set<number>>(new Set());
const progressLine = ref('');

// ===== 考生下拉（getStudentList 返回数组本身，禁再取 .data）=====
async function loadStudents() {
  try {
    const list = await getStudentList();
    students.value = Array.isArray(list) ? list : [];
  } catch {
    students.value = [];
  }
}

// ===== 服务进度提示条（只读，禁止自动 PATCH 状态）=====
async function loadProgress(sid: number) {
  try {
    const [prog, plans] = await Promise.all([
      getStudentProgress(sid),
      getStudentPlans(sid),
    ]);
    const status = prog?.status_display ?? prog?.status ?? '—';
    const count = Array.isArray(plans) ? plans.length : 0;
    progressLine.value = `服务进度：${status} · 当前方案 ${count} 份`;
  } catch {
    progressLine.value = '服务进度：—';
  }
}

function handleStudentChange() {
  if (studentId.value) {
    loadProgress(studentId.value);
  } else {
    progressLine.value = '';
  }
}

// ===== 检索 → 批量算梯度 =====
async function handleSearch() {
  if (!studentId.value) {
    message.warning('请先选择考生');
    return;
  }
  const q = keyword.value.trim();
  if (!q) {
    message.warning('请输入检索关键词');
    return;
  }
  loading.value = true;
  try {
    // 按考生口径构造 criteria（只放有值的字段；未选考生已在上面拦截）
    const st = students.value.find((s) => s.id === studentId.value);
    const criteria: Record<string, string | number> = {};
    if (st?.exam_type) criteria.exam_type = st.exam_type;
    if (st?.candidate_type) criteria.candidate_type = st.candidate_type;
    if (st?.admission_year) criteria.admission_year = st.admission_year;
    const resp = await ragSearch({
      query: q,
      criteria,
      top_k: topK.value,
      include_raw: true,
      include_numeric: true,
    });
    results.value = resp?.results ?? [];
    searched.value = true;
    await computeGradients();
  } catch (e: any) {
    message.error(e?.message || '检索失败');
  } finally {
    loading.value = false;
  }
}

/** 🔴 梯度批量算：先 resolve 映射，再一次 batchPrediction（禁逐行单条预测调用） */
async function computeGradients() {
  resolvedMap.value = {};
  gradientMap.value = {};
  if (results.value.length === 0) return;
  const ids = results.value.map((r) => r.admission_data_id);
  const resolved = await resolveAdmissionMajors(ids);
  const map: Record<number, number> = {};
  const majorIds: number[] = [];
  for (const item of resolved ?? []) {
    map[item.admission_data_id] = item.admission_major_id;
    majorIds.push(item.admission_major_id);
  }
  resolvedMap.value = map;
  if (majorIds.length === 0) return;
  const pred = await batchPrediction({
    student_id: studentId.value!,
    admission_major_ids: majorIds,
  });
  const gm: Record<number, { gradient: string; gradient_label: string }> = {};
  for (const p of pred?.predictions ?? []) {
    gm[p.admission_major_id] = {
      gradient: p.gradient,
      gradient_label:
        p.gradient_label ?? GRADIENT_META[p.gradient]?.label ?? p.gradient,
    };
  }
  gradientMap.value = gm;
}

// ===== 表格行（合并梯度）=====
interface DisplayRow {
  key: number;
  admission_data_id: number;
  university_name: string;
  major_name: string;
  admission_year: number;
  candidate_type_display: string;
  lowest_score: null | string;
  admission_rank: null | string;
  gradient: null | string;
  gradient_label: null | string;
  admission_major_id: null | number;
}

const displayRows = computed<DisplayRow[]>(() =>
  results.value.map((r, idx) => {
    const majorId = resolvedMap.value[r.admission_data_id];
    const grad = majorId ? gradientMap.value[majorId] : undefined;
    const raw = r.raw ?? {};
    return {
      key: idx,
      admission_data_id: r.admission_data_id,
      university_name: r.university_name,
      major_name: r.major_name,
      admission_year: r.admission_year,
      candidate_type_display: r.candidate_type_display,
      lowest_score: raw.lowest_score ?? null,
      admission_rank: raw.admission_rank ?? null,
      gradient: grad?.gradient ?? null,
      gradient_label: grad?.gradient_label ?? null,
      admission_major_id: majorId ?? null,
    };
  }),
);

function addFavorite(record: DisplayRow) {
  const key = `${record.university_name}|${record.major_name}`;
  if (favoritedIds.value.has(record.admission_data_id)) return;
  const item: FavoriteItem = {
    university_name: record.university_name,
    major_name: record.major_name,
    gradient_label: record.gradient_label ?? '—',
    saved_at: new Date().toISOString(),
  };
  favoritedIds.value.add(record.admission_data_id);
  favorites.value.push(item);
}

const columns: TableColumnsType = [
  { title: '序', dataIndex: 'key', key: 'idx', width: 60, customRender: ({ index }) => index + 1 },
  { title: '院校', dataIndex: 'university_name', key: 'university_name', width: 180 },
  { title: '专业', dataIndex: 'major_name', key: 'major_name', width: 160 },
  { title: '年份', dataIndex: 'admission_year', key: 'admission_year', width: 70 },
  { title: '类别', dataIndex: 'candidate_type_display', key: 'candidate_type_display', width: 110 },
  {
    title: '最低分',
    dataIndex: 'lowest_score',
    key: 'lowest_score',
    width: 80,
    customRender: ({ text }) => (text == null || text === '' ? '—' : text),
  },
  {
    title: '位次',
    dataIndex: 'admission_rank',
    key: 'admission_rank',
    width: 100,
    customRender: ({ text }) => (text == null || text === '' ? '—' : text),
  },
  {
    title: '梯度',
    dataIndex: 'gradient_label',
    key: 'gradient',
    width: 90,
    customRender: ({ record }) => {
      const row = record as DisplayRow;
      if (!row.gradient) {
        return h(
          ATooltip,
          { title: '该专业暂无招生专业档案，无法计算梯度' },
          () => '—',
        );
      }
      const meta = GRADIENT_META[row.gradient];
      return h(
        ATag,
        { color: meta?.color ?? 'default' },
        () => row.gradient_label,
      );
    },
  },
  {
    title: '操作',
    dataIndex: 'operation',
    key: 'operation',
    width: 100,
    customRender: ({ record }) => {
      const row = record as DisplayRow;
      const already = favoritedIds.value.has(row.admission_data_id);
      return h(
        AButton,
        {
          size: 'small',
          type: 'primary' as const,
          disabled: already,
          onClick: () => addFavorite(row),
        },
        () => (already ? '已收藏' : '收藏'),
      );
    },
  },
];

onMounted(loadStudents);
</script>

<template>
  <div class="p-4">
    <div class="mb-3 flex items-center justify-between">
      <div>
        <h2 class="mb-1 text-lg font-semibold">填报工作台</h2>
        <p class="text-sm text-gray-500">
          检索候选院校专业 → 计算梯度 → 收藏暂存（志愿表将在本笔之后接入）
        </p>
      </div>
      <ATag color="blue">已收藏 {{ favorites.length }} 条</ATag>
    </div>

    <ACard class="mb-3">
      <div class="mb-2 flex flex-wrap items-center gap-3">
        <ASelect
          v-model:value="studentId"
          :options="studentOptions"
          placeholder="请选择考生"
          style="width: 200px"
          :show-search="true"
          option-filter-prop="label"
          allow-clear
          @change="handleStudentChange"
        />
        <AInput.Search
          v-model:value="keyword"
          placeholder="如：计算机科学与技术"
          style="width: 260px"
          @search="handleSearch"
        />
        <ASelect
          v-model:value="topK"
          :options="topKOptions"
          style="width: 110px"
        />
        <AButton type="primary" :loading="loading" @click="handleSearch">
          检索
        </AButton>
      </div>
      <div class="text-sm text-gray-600">
        <span v-if="progressLine">{{ progressLine }}</span>
        <span v-else>服务进度：—</span>
      </div>
    </ACard>

    <ACard>
      <ATable
        :columns="columns"
        :data-source="displayRows"
        :loading="loading"
        row-key="key"
        size="small"
        :pagination="false"
        :scroll="{ x: 900 }"
      >
        <template #emptyText>
          <div class="py-8 text-gray-400">
            <span v-if="!studentId">请先选择考生</span>
            <span v-else-if="!searched">输入关键词开始检索</span>
            <span v-else>未找到匹配的院校专业</span>
          </div>
        </template>
      </ATable>
    </ACard>
  </div>
</template>