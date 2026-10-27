<script setup lang="ts">
/**
 * FE-15a/FE-15b · 填报工作台
 * 路由：/workflow/plan-workbench（相对路径，父级已带 /workflow）
 * 左：选考生 → RAG 检索候选院校专业 → 显示梯度 → 收藏/加入志愿表
 * 右：可编辑志愿表（40 行 GK / 30 行 VE）→ 保存（新建走 CS，带 planId 走编辑合并保存）
 *
 * 🔴 禁词：页面语义：只展示梯度档位，不展示录取比例类指标；旧方案 content 残留相关字段一律忽略、禁渲染。
 * 🔴 梯度四档：rush=冲刺红 / stable=稳妥蓝 / safe=保底绿 / pillow=垫灰（必须认第四档）。
 * 🔴 梯度必须批量算：先 resolveAdmissionMajors 映射，再一次 batchPrediction，禁逐行单条预测调用。
 * 🔴 服务进度只读展示，禁止自动 PATCH 任何状态。
 * 🔴 保存必须合并 content：编辑模式先 GET 回读，用 {...current, optimal_plan, favorites} 再 PATCH，禁只传局部。
 */
import type { TableColumnsType } from 'ant-design-vue';

import { computed, h, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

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
import {
  createPlan,
  getPlanDetail,
  getStudentPlans,
  patchPlan,
  type Plan,
} from '#/api/workflow/plan';
import { getStudentProgress } from '#/api/workflow/progress';
import { getStudentList, type Student } from '#/api/workflow/student';

// ===== 梯度四档（后端可能只返前三档，前端必须认第四档 pillow）=====
const GRADIENT_META: Record<string, { label: string; color: string }> = {
  rush: { label: '冲刺', color: 'red' },
  stable: { label: '稳妥', color: 'blue' },
  safe: { label: '保底', color: 'green' },
  pillow: { label: '垫', color: 'default' },
};

/** 志愿表梯度下拉（值=中文标签，便于直接写入 content.optimal_plan） */
const TYPE_COLOR = (t: string) =>
  ({ AI: 'purple', CS: 'blue', SD: 'green' } as Record<string, string>)[t] ||
  'default';
const GRADIENT_OPTIONS = [
  { label: '冲刺', value: '冲刺' },
  { label: '稳妥', value: '稳妥' },
  { label: '保底', value: '保底' },
  { label: '垫', value: '垫' },
];

const TYPE_LABELS: Record<string, string> = {
  AI: 'AI生成方案',
  CS: '咨询师方案',
  SD: '考生最终方案',
};

/** 收藏元素结构（C 笔落库 content.favorites） */
interface FavoriteItem {
  volunteer_index?: number;
  university_name: string;
  major_name: string;
  gradient_label: string;
  note?: string;
  saved_at: string;
}

/** 志愿表单行 */
interface VolunteerRow {
  university_name: string;
  major_name: string;
  gradient_label: string;
}

// ===== 状态 =====
const route = useRoute();
const router = useRouter();
const students = ref<Student[]>([]);
const studentId = ref<number | null>(null);
const keyword = ref('');
const topK = ref(10);
const planId = ref<number | null>(null);
const editingPlan = ref<Plan | null>(null);
const slots = ref(40);
const rows = ref<VolunteerRow[]>([]);
const saving = ref(false);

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

function emptyRow(): VolunteerRow {
  return { university_name: '', major_name: '', gradient_label: '' };
}

function setRowsForStudent(sid: number) {
  const st = students.value.find((s) => s.id === sid);
  slots.value = st?.exam_type === 'VE' ? 30 : 40;
  rows.value = Array.from({ length: slots.value }, () => emptyRow());
}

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
    // 仅在非编辑模式重置志愿表
    if (!planId.value) {
      setRowsForStudent(studentId.value);
    }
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

// ===== 志愿表操作 =====
function addToTable(record: DisplayRow) {
  const uni = record.university_name;
  const maj = record.major_name;
  const dup = rows.value.some(
    (r) =>
      (r.university_name || '').trim() === uni &&
      (r.major_name || '').trim() === maj,
  );
  if (dup) {
    message.warning('该志愿已在表中');
    return;
  }
  const emptyIdx = rows.value.findIndex(
    (r) => !(r.university_name || '').trim() && !(r.major_name || '').trim(),
  );
  if (emptyIdx < 0) {
    message.warning(`志愿表已满 ${slots.value} 条`);
    return;
  }
  rows.value[emptyIdx] = {
    university_name: uni,
    major_name: maj,
    gradient_label: record.gradient_label ?? '—',
  };
}

function moveUp(idx: number) {
  if (idx <= 0) return;
  const tmp = rows.value[idx - 1];
  rows.value[idx - 1] = rows.value[idx];
  rows.value[idx] = tmp;
}

function moveDown(idx: number) {
  if (idx >= rows.value.length - 1) return;
  const tmp = rows.value[idx + 1];
  rows.value[idx + 1] = rows.value[idx];
  rows.value[idx] = tmp;
}

function removeRow(idx: number) {
  rows.value[idx] = emptyRow();
}

/** 只写已填行，volunteer_index 连续从 1 开始压缩重排 */
function buildRows() {
  return rows.value
    .filter(
      (r) =>
        (r.university_name || '').trim() !== '' ||
        (r.major_name || '').trim() !== '',
    )
    .map((r, i) => ({
      volunteer_index: i + 1,
      university_name: (r.university_name || '').trim(),
      major_name: (r.major_name || '').trim(),
      gradient_label: r.gradient_label || '—',
    }));
}

/** 保存：编辑模式合并 content，新建走 CS */
async function handleSave() {
  if (!studentId.value) {
    message.warning('请先选择考生');
    return;
  }
  saving.value = true;
  try {
    const builtRows = buildRows();
    const favoritesList = favorites.value;
    if (planId.value) {
      // 编辑模式：先 GET 回读，再合并 content（禁只传局部）
      const current = (await getPlanDetail(planId.value)).content ?? {};
      const nextContent = {
        ...current,
        optimal_plan: builtRows,
        favorites: favoritesList,
      };
      await patchPlan(planId.value, { content: nextContent });
      message.success('保存成功');
    } else {
      const st = students.value.find((s) => s.id === studentId.value);
      const now = new Date();
      const mmdd = `${String(now.getMonth() + 1).padStart(2, '0')}${String(
        now.getDate(),
      ).padStart(2, '0')}`;
      const hhmm = `${String(now.getHours()).padStart(2, '0')}${String(
        now.getMinutes(),
      ).padStart(2, '0')}`;
      const name = `工作台-${st?.name || `ID:${st?.id}`}-${mmdd}-${hhmm}`;
      const newPlan = await createPlan(studentId.value, {
        name,
        type: 'CS',
        is_final: false,
        content: {
          optimal_plan: builtRows,
          favorites: favoritesList,
          total_slots: slots.value,
        },
      });
      message.success('保存成功');
      planId.value = newPlan.id;
      editingPlan.value = newPlan;
      // 🔴 用 router.replace 进入编辑模式（禁 router.push 产生历史栈冗余）
      await router.replace({
        query: { ...route.query, planId: String(newPlan.id) },
      });
    }
  } catch (e: any) {
    message.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

/** 编辑模式：按 planId 拉取方案并回填表格与收藏 */
async function enterEditMode(pid: number) {
  try {
    const plan = await getPlanDetail(pid);
    editingPlan.value = plan;
    planId.value = pid;
    const sid = plan.student;
    if (sid) {
      studentId.value = sid;
      loadProgress(sid);
    }
    const ts = plan.content?.total_slots;
    const maxSlot = typeof ts === 'number' && ts > 0 ? ts : 40;
    slots.value = maxSlot;
    rows.value = Array.from({ length: maxSlot }, () => emptyRow());
    const op = plan.content?.optimal_plan ?? [];
    for (const item of op) {
      if (
        (item.university_name || '').trim() ||
        (item.major_name || '').trim()
      ) {
        const idx = (item.volunteer_index ?? 1) - 1;
        if (idx >= 0 && idx < maxSlot) {
          rows.value[idx] = {
            university_name: item.university_name ?? '',
            major_name: item.major_name ?? '',
            gradient_label: item.gradient_label ?? '',
          };
        }
      }
    }
    const favs = (plan.content?.favorites ?? []) as Array<Partial<FavoriteItem>>;
    favorites.value = favs.map((f) => ({
      university_name: f.university_name ?? '',
      major_name: f.major_name ?? '',
      gradient_label: f.gradient_label ?? '—',
      saved_at: f.saved_at ?? '',
    }));
  } catch {
    message.error('加载方案失败');
  }
}

// ===== 候选表列 =====
const columns: TableColumnsType = [
  {
    title: '序',
    dataIndex: 'key',
    key: 'idx',
    width: 60,
    customRender: ({ index }) => index + 1,
  },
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
    width: 160,
    customRender: ({ record }) => {
      const row = record as DisplayRow;
      const already = favoritedIds.value.has(row.admission_data_id);
      return h('div', { style: 'display:inline-flex;gap:4px' }, [
        h(
          AButton,
          { size: 'small', onClick: () => addToTable(row) },
          () => '加入志愿表',
        ),
        h(
          AButton,
          {
            size: 'small',
            disabled: already,
            onClick: () => addFavorite(row),
          },
          () => (already ? '已收藏' : '收藏'),
        ),
      ]);
    },
  },
];

onMounted(async () => {
  await loadStudents();
  const qp = route.query.planId;
  if (qp) {
    await enterEditMode(Number(qp));
  }
});
</script>

<template>
  <div class="p-4">
    <div class="mb-3 flex items-center justify-between">
      <div>
        <h2 class="mb-1 text-lg font-semibold">填报工作台</h2>
        <p class="text-sm text-gray-500">
          检索候选院校专业 → 计算梯度 → 收藏暂存 → 编排志愿表并保存
        </p>
        <p v-if="editingPlan" class="mt-1 text-sm text-blue-600">
          正在编辑：{{ editingPlan.name }}（{{
            editingPlan.type_display || TYPE_LABELS[editingPlan.type] || ''
          }}）
          <ATag v-if="editingPlan.type" :color="TYPE_COLOR(editingPlan.type)">
            {{ TYPE_LABELS[editingPlan.type] || editingPlan.type }}
          </ATag>
        </p>
      </div>
      <ATag color="blue">已收藏 {{ favorites.length }} 条</ATag>
    </div>

    <div class="flex flex-wrap gap-4">
      <!-- 左：候选区 -->
      <div class="min-w-[480px] flex-1">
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
              style="width: 240px"
              @search="handleSearch"
            />
            <ASelect
              v-model:value="topK"
              :options="topKOptions"
              style="width: 100px"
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

      <!-- 右：志愿表 -->
      <div class="min-w-[480px] flex-1">
        <ACard>
          <template #title>
            <div class="flex items-center justify-between">
              <span>志愿表（{{ slots }} 行）</span>
              <AButton type="primary" :loading="saving" @click="handleSave">
                保存
              </AButton>
            </div>
          </template>
          <div class="max-h-[560px] overflow-auto">
            <table class="w-full border-collapse text-sm">
              <thead>
                <tr class="bg-gray-100">
                  <th class="w-10 border px-1 py-1">序</th>
                  <th class="border px-1 py-1">院校</th>
                  <th class="border px-1 py-1">专业</th>
                  <th class="w-24 border px-1 py-1">梯度</th>
                  <th class="w-36 border px-1 py-1">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(row, idx) in rows" :key="idx">
                  <td class="border px-1 py-1 text-center">{{ idx + 1 }}</td>
                  <td class="border px-1 py-1">
                    <AInput
                      v-model:value="row.university_name"
                      size="small"
                      placeholder="院校"
                    />
                  </td>
                  <td class="border px-1 py-1">
                    <AInput
                      v-model:value="row.major_name"
                      size="small"
                      placeholder="专业"
                    />
                  </td>
                  <td class="border px-1 py-1">
                    <ASelect
                      v-model:value="row.gradient_label"
                      :options="GRADIENT_OPTIONS"
                      size="small"
                      style="width: 100%"
                      placeholder="—"
                    />
                  </td>
                  <td class="border px-1 py-1">
                    <div class="flex gap-1">
                      <AButton
                        size="small"
                        :disabled="idx === 0"
                        @click="moveUp(idx)"
                      >
                        上移
                      </AButton>
                      <AButton
                        size="small"
                        :disabled="idx === rows.length - 1"
                        @click="moveDown(idx)"
                      >
                        下移
                      </AButton>
                      <AButton size="small" @click="removeRow(idx)">删除</AButton>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </ACard>
      </div>
    </div>
  </div>
</template>