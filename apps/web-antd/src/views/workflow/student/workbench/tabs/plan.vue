<script setup lang="ts">
/**
 * FE-W4 · 方案 Tab 持久化闭环：10s 草稿自动落 localStorage、进入时提示恢复（不自动覆盖）、
 * 显式保存走「新建 createPlan / 编辑先 getPlanDetail 回读再合并 PATCH」、保存后双动作，
 * 并补 AI 初稿导入（追加去重）与收藏面板。
 * 🔴 草稿键名 wb_draft_${studentId}；保存成功清草稿。
 * 🔴 保存后禁止自动 PATCH 服务进度（W1 红线沿用）。
 */
import type {
  RankRecommendFilters,
  RankRecommendItem,
  RankRecommendResponse,
} from '#/api/core_data/rank-recommend';
import type { Plan } from '#/api/workflow/plan';
import type { StudentProfile } from '#/api/workflow/student';

import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import {
  Button as AButton,
  Empty as AEmpty,
  Modal,
  Select as ASelect,
  Tag as ATag,
  Tooltip as ATooltip,
  message,
} from 'ant-design-vue';

import { rankRecommend } from '#/api/core_data/rank-recommend';
import { getLatestPlan } from '#/api/ai_analysis/plan';
import { copyPlanAsCs, createPlan, deletePlan, getPlanDetail, patchPlan } from '#/api/workflow/plan';

import CandidateModal from '../components/candidate-modal.vue';
import DetailDrawer from '../components/detail-drawer.vue';
import FavoritePanel from '../components/favorite-panel.vue';
import FilterPanel from '../components/filter-panel.vue';
import GradientBar from '../components/gradient-bar.vue';
import PlanDetailDrawer from '../components/plan-detail-drawer.vue';
import PlanVersionsModal from '../components/plan-versions-modal.vue';
import VolunteerTable from '../components/volunteer-table.vue';

const props = defineProps<{ plans: Plan[]; profile: null | StudentProfile; studentId: number }>();
const emit = defineEmits<{ refresh: [] }>();
const MAX_VOLUNTEERS = 40;
const DRAFT_INTERVAL_MS = 10000;

const resp = ref<null | RankRecommendResponse>(null);
const loading = ref(false);
const fetchError = ref('');
const filters = ref<RankRecommendFilters>({});
const volunteers = ref<RankRecommendItem[]>([]);
const sortMode = ref('default');

const poolOpen = ref(false);
const drawerOpen = ref(false);
const drawerItem = ref<null | RankRecommendItem>(null);
const addHint = ref('');

// ===== W4 新增状态 =====
const planId = ref<null | number>(null);
const favorites = ref<RankRecommendItem[]>([]);
const selectedIdx = ref<null | number>(null);
const saving = ref(false);
const importing = ref(false);
let draftTimer: null | ReturnType<typeof setInterval> = null;

// ===== A7-IMPL：已存方案管理 =====
const detailOpen = ref(false);
const detailPlanId = ref<null | number>(null);
const versionsOpen = ref(false);
const versionsPlan = ref<null | Plan>(null);
const finalingId = ref<null | number>(null);
const deletingId = ref<null | number>(null);
const copyingId = ref<null | number>(null);

function fmtTime(ts?: string) {
  return ts ? ts.slice(0, 16).replace('T', ' ') : '—';
}

function viewPlan(p: Plan) {
  detailPlanId.value = p.id;
  detailOpen.value = true;
}

function openVersions(p: Plan) {
  versionsPlan.value = p;
  versionsOpen.value = true;
}

async function copyToCs(p: Plan) {
  copyingId.value = p.id;
  try {
    await copyPlanAsCs(p.id);
    message.success('已复制为 CS 方案，可修改后保存');
    emit('refresh');
  } catch {
    // 全局拦截器已弹错
  } finally {
    copyingId.value = null;
  }
}

async function setFinal(p: Plan) {
  finalingId.value = p.id;
  try {
    await patchPlan(p.id, { is_final: true });
    message.success(`方案 #${p.id} 已设为终稿`);
    emit('refresh');
  } catch {
    // 全局拦截器已弹错（含 409 终稿互斥）
  } finally {
    finalingId.value = null;
  }
}

function removePlan(p: Plan) {
  Modal.confirm({
    title: '删除方案',
    content: `确定删除「${p.name}」？删除后不可恢复（历史快照一并删除）。`,
    okText: '删除',
    okType: 'danger',
    cancelText: '取消',
    async onOk() {
      deletingId.value = p.id;
      try {
        await deletePlan(p.id);
        if (planId.value === p.id) planId.value = null;
        message.success('已删除');
        emit('refresh');
      } catch {
        // 全局拦截器已弹错
      } finally {
        deletingId.value = null;
      }
    },
  });
}

// FE-W4 待修（PM 2026-11-01 P1）：草稿只在「有未保存变更」时写——
// 保存成功后定时器不得把草稿写回（否则每次刷新都弹恢复）；同时消除无变更的 10s 无谓写入。
const draftDirty = ref(false);

watch(
  [volunteers, favorites],
  () => {
    draftDirty.value = true;
  },
  { deep: true },
);

const dataYear = computed(
  () => resp.value?.data_year ?? new Date().getFullYear() - 1,
);
const bandCounts = computed(() => resp.value?.band_counts);

/** 默认预填自画像：省份 / 学费上限 / 专业 Top3 */
function prefillFrom(p: null | StudentProfile): RankRecommendFilters {
  const prefs = p?.preferences;
  const regions = [
    ...new Set(
      (prefs?.region_preference ?? []).map((r) => r.prv).filter((x): x is string => !!x),
    ),
  ];
  return {
    major_keyword: undefined,
    region: regions.length > 0 ? regions : undefined,
    tuition_max: prefs?.constraint_req?.tuition_max ?? undefined,
  };
}

let prefilled = false;
watch(
  () => props.profile,
  (p) => {
    if (p && !prefilled) {
      prefilled = true;
      filters.value = prefillFrom(p);
    }
  },
  { immediate: true },
);

const majorSuggestions = computed(() =>
  [...(props.profile?.preferences?.major_preference ?? [])]
    .sort((a, b) => (a.pri ?? 99) - (b.pri ?? 99))
    .slice(0, 3)
    .map((m) => m.name),
);

const filterOptions = computed(() => {
  const items = resp.value?.items ?? [];
  const uniq = (vals: (null | string | undefined)[]) =>
    [...new Set(vals.filter((x): x is string => !!x))].sort();
  return {
    levels: uniq(items.map((i) => i.university?.education_level)),
    natures: uniq(items.map((i) => i.university?.school_nature)),
    regions: uniq(items.map((i) => i.university?.region)),
  };
});

function compactFilters(f: RankRecommendFilters): RankRecommendFilters {
  const out: RankRecommendFilters = {};
  if (f.region?.length) out.region = f.region;
  if (f.education_level) out.education_level = f.education_level;
  if (f.school_nature?.length) out.school_nature = f.school_nature;
  if (f.tuition_max != null) out.tuition_max = f.tuition_max;
  if (f.planned_min != null) out.planned_min = f.planned_min;
  if (f.major_keyword) out.major_keyword = f.major_keyword;
  return out;
}

async function loadRecommend() {
  loading.value = true;
  fetchError.value = '';
  try {
    resp.value = await rankRecommend({
      filters: compactFilters(filters.value),
      limit: 100,
      student_id: props.studentId,
    });
  } catch (e: any) {
    fetchError.value = `候选集获取失败：${e?.message ?? '未知错误'}（不影响已填志愿行）`;
  } finally {
    loading.value = false;
  }
}

async function openPool() {
  await loadRecommend();
  poolOpen.value = true;
}

function resetFilters() {
  filters.value = prefillFrom(props.profile);
  prefilled = true;
}

/** 关闭候选池统一提交：按 admission_data_id 去重、40 上限 */
function onPoolCommit(picked: RankRecommendItem[]) {
  if (picked.length === 0) return;
  let skippedDup = 0;
  let skippedFull = 0;
  for (const p of picked) {
    if (volunteers.value.some((v) => v.admission_data_id === p.admission_data_id)) {
      skippedDup++;
      continue;
    }
    if (volunteers.value.length >= MAX_VOLUNTEERS) {
      skippedFull++;
      continue;
    }
    volunteers.value.push(p);
  }
  const parts = [`已填 ${volunteers.value.length}/${MAX_VOLUNTEERS}`];
  if (skippedDup > 0) parts.push(`跳过重复 ${skippedDup} 条`);
  if (skippedFull > 0) parts.push(`超出上限丢弃 ${skippedFull} 条`);
  addHint.value = parts.join('，');
}

const BAND_ORDER: Record<string, number> = {
  pillow: 2,
  rush: 0,
  safe: 3,
  stable: 1,
};

const sortOptions = [
  { label: '默认（加入顺序）', value: 'default' },
  { label: '档位序', value: 'band' },
  { label: '参考位次 ↑', value: 'ref_asc' },
  { label: '参考位次 ↓', value: 'ref_desc' },
];

function applySort() {
  const list = [...volunteers.value];
  switch (sortMode.value) {
    case 'band': {
      list.sort(
        (a, b) =>
          (BAND_ORDER[a.suggest_band ?? ''] ?? 9) -
            (BAND_ORDER[b.suggest_band ?? ''] ?? 9) ||
          (a.ref_rank ?? Number.MAX_SAFE_INTEGER) -
            (b.ref_rank ?? Number.MAX_SAFE_INTEGER),
      );
      break;
    }
    case 'ref_asc': {
      list.sort(
        (a, b) =>
          (a.ref_rank ?? Number.MAX_SAFE_INTEGER) -
          (b.ref_rank ?? Number.MAX_SAFE_INTEGER),
      );
      break;
    }
    case 'ref_desc': {
      list.sort((a, b) => (b.ref_rank ?? -1) - (a.ref_rank ?? -1));
      break;
    }
    default: {
      break;
    }
  }
  volunteers.value = list;
}

function moveRow(index: number, delta: number) {
  const target = index + delta;
  if (target < 0 || target >= volunteers.value.length) return;
  const list = volunteers.value;
  [list[index], list[target]] = [list[target]!, list[index]!];
  applySort();
}

function removeRow(index: number) {
  volunteers.value.splice(index, 1);
  if (selectedIdx.value === index) selectedIdx.value = null;
}

function openDetail(index: number) {
  drawerItem.value = volunteers.value[index] ?? null;
  selectedIdx.value = index;
  drawerOpen.value = true;
}

const volunteerCounts = computed(() => {
  const c = { pillow: 0, rush: 0, safe: 0, stable: 0 };
  for (const v of volunteers.value) {
    const b = v.suggest_band as keyof typeof c | undefined;
    if (b && b in c) c[b]++;
  }
  return c;
});

// ===== 持久化行结构（与 volunteer-table 的 toRow 同构；W3 词预告「W4 给统一抽取口径」，
//       但本笔改动面仅 plan.vue + favorite-panel.vue，S1 恰好 2 行，无法就地统一——已回执上报） =====
function toSavedRow(item: RankRecommendItem, i: number) {
  const py = item.prev_year ?? null;
  const latest = item.latest ?? null;
  return {
    seq: i + 1,
    project_code: item.project_code ?? '',
    project_name: item.project_name ?? '',
    major_code: item.major_code ?? '',
    major_name: item.major?.name ?? '',
    plan_y: latest?.planned_enrollment ?? null,
    plan_prev: py?.planned_enrollment ?? null,
    prev_highest: py?.highest_score ?? null,
    prev_lowest: py?.lowest_score ?? null,
    prev_average: py?.average_score ?? null,
    prev_rank: py?.admission_rank ?? null,
    ref_rank: item.ref_rank ?? null,
    band: item.suggest_band ?? '',
    tuition: latest?.tuition_fee ?? null,
    admission_data_id: item.admission_data_id,
  };
}

// ===== 草稿自动保存（每 10 s 写 wb_draft_${studentId}） =====
function writeDraft() {
  // 🔴 无未保存变更不写（保存后防写回；恢复草稿后的编辑仍会重新置脏）
  if (!draftDirty.value) return;
  if (volunteers.value.length === 0 && favorites.value.length === 0 && planId.value == null) {
    return;
  }
  try {
    localStorage.setItem(
      `wb_draft_${props.studentId}`,
      JSON.stringify({
        favorites: favorites.value,
        planId: planId.value,
        rows: volunteers.value,
        ts: Date.now(),
      }),
    );
  } catch {
    // localStorage 满/禁用：静默（不叠 message.error）
  }
}

function clearDraft() {
  localStorage.removeItem(`wb_draft_${props.studentId}`);
}

function offerRestore() {
  const raw = localStorage.getItem(`wb_draft_${props.studentId}`);
  if (!raw) return;
  let draft: any = null;
  try {
    draft = JSON.parse(raw);
  } catch {
    clearDraft();
    return;
  }
  const rows: RankRecommendItem[] = Array.isArray(draft?.rows) ? draft.rows : [];
  const favs: RankRecommendItem[] = Array.isArray(draft?.favorites) ? draft.favorites : [];
  if (rows.length === 0 && favs.length === 0) return;
  // 🔴 提示恢复，不自动覆盖已保存方案
  Modal.confirm({
    cancelText: '丢弃草稿',
    content: `发现未保存的编辑（志愿 ${rows.length} 行 / 收藏 ${favs.length} 条${
      draft?.planId ? `，关联方案 #${draft.planId}` : ''
    }），是否恢复？`,
    okText: '恢复',
    onOk: () => {
      volunteers.value = rows;
      favorites.value = favs;
      planId.value = draft?.planId ?? null;
    },
    onCancel: () => clearDraft(),
    title: '发现未保存的编辑',
  });
}

onMounted(() => {
  draftTimer = setInterval(writeDraft, DRAFT_INTERVAL_MS);
  offerRestore();
});

onUnmounted(() => {
  if (draftTimer) clearInterval(draftTimer);
});

// ===== 显式保存 =====
async function savePlan() {
  if (volunteers.value.length === 0) {
    message.warning('志愿表为空，先加入候选行再保存');
    return;
  }
  saving.value = true;
  const rows = volunteers.value.map(toSavedRow);
  const favRows = favorites.value.map(toSavedRow);
  try {
    if (planId.value != null) {
      // 🔴 编辑已有：先回读再合并（patchPlan 既有纪律）
      const current = await getPlanDetail(planId.value);
      await patchPlan(planId.value, {
        ...current,
        content: {
          ...(current.content || {}),
          favorites: favRows,
          optimal_plan: rows,
          total_slots: rows.length,
        },
      });
    } else {
      const created = await createPlan(props.studentId, {
        content: {
          favorites: favRows,
          optimal_plan: rows,
          total_slots: rows.length,
        },
        name: `工作台方案 ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
        type: 'CS',
      });
      planId.value = created?.id ?? null;
    }
    clearDraft(); // 🔴 保存成功清草稿
    draftDirty.value = false; // 🔴 待修：保存即落库，定时器不得再写回草稿
    message.success('方案草稿已保存');
    const pid = planId.value;
    Modal.confirm({
      cancelText: '继续编辑',
      content: '方案草稿已保存。',
      okText: '查看方案',
      onOk: () => {
        if (pid != null) {
          detailPlanId.value = pid;
          detailOpen.value = true;
        }
      },
      title: '保存成功',
    });
    emit('refresh');
  } catch {
    // 错误 toast 已由 request.ts 全局弹出；保留草稿供重试
  } finally {
    saving.value = false;
  }
}

// ===== AI 初稿导入（追加不覆盖，按 admission_major_id 去重；无该键的行按 院校|专业 兜底去重） =====
const BAND_BY_LABEL: Record<string, string> = { 保: 'safe', 垫: 'pillow', 冲: 'rush', 稳: 'stable' };

function aiRowToItem(r: Record<string, unknown>, idx: number): RankRecommendItem {
  const uniName = (r.university_name ?? r.university ?? null) as null | string;
  const majorName = (r.major_name ?? r.major ?? null) as null | string;
  const amaj = typeof r.admission_major_id === 'number' ? r.admission_major_id : -(1000 + idx);
  const adat = typeof r.admission_data_id === 'number' ? r.admission_data_id : -(1000 + idx);
  const label = String(r.gradient_label ?? '');
  return {
    admission_data_id: adat,
    admission_major_id: amaj,
    latest: {
      planned_enrollment: (r.planned_enrollment as string) ?? null,
      tuition_fee: (r.tuition_fee as string) ?? null,
    },
    major: { name: majorName ?? undefined },
    major_code: (r.major_code as string) ?? null,
    prev_year: null,
    project_code: (r.project_code as string) ?? null,
    project_name: (r.project_name as string) ?? uniName ?? undefined,
    ref_rank: typeof r.ref_rank === 'number' ? r.ref_rank : null,
    suggest_band: BAND_BY_LABEL[label] ?? (typeof r.suggest_band === 'string' ? r.suggest_band : ''),
    university: { name: uniName ?? undefined },
  } as RankRecommendItem;
}

async function importAiDraft() {
  importing.value = true;
  addHint.value = '';
  try {
    const latest = await getLatestPlan(props.studentId);
    const list = (latest?.content?.optimal_plan ?? []) as Record<string, unknown>[];
    if (list.length === 0) {
      message.warning('该考生暂无 AI 初稿可导入');
      return;
    }
    const idSet = new Set(volunteers.value.map((v) => v.admission_major_id));
    const nameSet = new Set(
      volunteers.value.map((v) => `${v.university?.name}|${v.major?.name}`),
    );
    let added = 0;
    let skipped = 0;
    list.forEach((r, idx) => {
      const item = aiRowToItem(r, idx);
      const nameKey = `${item.university?.name}|${item.major?.name}`;
      const dup =
        (item.admission_major_id > 0 && idSet.has(item.admission_major_id)) ||
        nameSet.has(nameKey);
      if (dup || volunteers.value.length >= MAX_VOLUNTEERS) {
        skipped++;
        return;
      }
      idSet.add(item.admission_major_id);
      nameSet.add(nameKey);
      volunteers.value.push(item);
      added++;
    });
    addHint.value = `AI 初稿导入：新增 ${added} 行，跳过 ${skipped} 行（去重/上限）`;
  } catch (e: any) {
    addHint.value = `AI 初稿导入失败：${e?.message ?? '未知错误'}`;
  } finally {
    importing.value = false;
  }
}

// ===== 收藏 =====
function favoriteSelected() {
  const item = selectedIdx.value != null ? volunteers.value[selectedIdx.value] : null;
  if (!item) {
    addHint.value = '先点击志愿表某一行选中，再收藏';
    return;
  }
  if (favorites.value.some((f) => f.admission_data_id === item.admission_data_id)) {
    addHint.value = '该行已在收藏中';
    return;
  }
  favorites.value.push(item);
  addHint.value = `已收藏（现 ${favorites.value.length} 条）`;
}

function removeFavorite(index: number) {
  favorites.value.splice(index, 1);
}

/** 收藏 → 志愿表（第二入口回流，同样去重+40 上限） */
function favoriteToPlan(item: RankRecommendItem) {
  if (volunteers.value.some((v) => v.admission_data_id === item.admission_data_id)) {
    addHint.value = '该行已在志愿表中';
    return;
  }
  if (volunteers.value.length >= MAX_VOLUNTEERS) {
    addHint.value = `已达 ${MAX_VOLUNTEERS} 上限`;
    return;
  }
  volunteers.value.push(item);
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="rounded-lg border border-border bg-card p-6">
      <h2 class="text-base font-semibold">已存方案</h2>
      <AEmpty v-if="plans.length === 0" class="mt-3" description="暂无方案，保存草稿后将出现在这里" />
      <div
        v-for="p in plans"
        :key="p.id"
        class="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-dashed border-border py-2.5 last:border-b-0"
      >
        <ATag :color="p.type === 'AI' ? 'blue' : 'purple'">{{ p.type_display ?? p.type }}</ATag>
        <span class="font-medium">#{{ p.id }} {{ p.name }}</span>
        <ATag v-if="p.is_final" color="gold">终稿</ATag>
        <span class="text-sm text-muted-foreground">更新于 {{ fmtTime(p.updated_at) }}</span>
        <span class="ml-auto flex flex-wrap items-center gap-2">
          <AButton size="small" @click="viewPlan(p)">查看</AButton>
          <AButton size="small" @click="openVersions(p)">版本/回滚</AButton>
          <AButton v-if="p.type === 'AI'" :loading="copyingId === p.id" size="small" @click="copyToCs(p)">
            复制为CS
          </AButton>
          <AButton v-if="!p.is_final" :loading="finalingId === p.id" size="small" @click="setFinal(p)">
            设为终稿
          </AButton>
          <AButton danger :loading="deletingId === p.id" size="small" @click="removePlan(p)">删除</AButton>
        </span>
      </div>
    </div>

    <FilterPanel
      v-model:modelValue="filters"
      :band-counts="bandCounts"
      :loading="loading"
      :major-suggestions="majorSuggestions"
      :options="filterOptions"
      @open-pool="openPool"
      @reset="resetFilters"
    />

    <div class="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-5 py-3">
      <span class="flex gap-1">
        <AButton size="small" type="primary">专科批</AButton>
        <AButton disabled size="small">本科批（待接入）</AButton>
      </span>
      <span class="font-semibold">已填 {{ volunteers.length }}/40</span>
      <span class="text-sm text-muted-foreground">
        冲 {{ volunteerCounts.rush }} · 稳 {{ volunteerCounts.stable }} ·
        保 {{ volunteerCounts.safe }} · 垫 {{ volunteerCounts.pillow }}
      </span>
      <ASelect
        v-model:value="sortMode"
        :options="sortOptions"
        size="small"
        style="width: 150px"
        @change="applySort"
      />
      <AButton :loading="importing" size="small" @click="importAiDraft">导入 AI 初稿</AButton>
      <AButton size="small" @click="favoriteSelected">收藏选中行</AButton>
      <ATooltip :title="planId ? `更新已有方案 #${planId}` : '新建 CS 方案'">
        <AButton :loading="saving" size="small" type="primary" @click="savePlan">
          保存方案草稿
        </AButton>
      </ATooltip>
    </div>

    <div v-if="fetchError" class="rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-sm text-destructive">{{ fetchError }}</div>
    <div v-if="addHint" class="rounded-md border border-success/40 bg-success/10 px-2.5 py-1.5 text-sm text-success">{{ addHint }}</div>

    <VolunteerTable
      :data-year="dataYear"
      :items="volunteers"
      @detail="openDetail"
      @move="moveRow"
      @remove="removeRow"
    />

    <GradientBar :counts="volunteerCounts" />

    <FavoritePanel
      :favorites="favorites"
      @add-to-plan="favoriteToPlan"
      @remove="removeFavorite"
    />

    <CandidateModal
      v-model:open="poolOpen"
      :band-counts="bandCounts"
      :candidate-type="resp?.student_context?.candidate_type"
      :exam-type="resp?.student_context?.exam_type"
      :items="resp?.items ?? []"
      @commit="onPoolCommit"
    />

    <DetailDrawer v-model:open="drawerOpen" :item="drawerItem" />

    <PlanVersionsModal
      v-model:open="versionsOpen"
      :plan="versionsPlan"
      @rolled-back="() => emit('refresh')"
    />
    <PlanDetailDrawer v-model:open="detailOpen" :plan-id="detailPlanId" />
  </div>
</template>
