<script setup lang="ts">
/**
 * FE-W3 · 方案 Tab：上筛选区（每字段一行）+ 下 15 列志愿表 + 候选池弹窗 + 抽屉详情 + 梯度统计
 * 数据：POST /core_data/api/rank-recommend/（api/core_data/rank-recommend.ts，显式 timeout）
 * 🔴 不传年份参数（由后端取考生届次）；筛选绝不过滤已填行；批次仅视觉占位（不传参、不预埋键）。
 */
import type {
  RankRecommendFilters,
  RankRecommendItem,
  RankRecommendResponse,
} from '#/api/core_data/rank-recommend';
import type { StudentProfile } from '#/api/workflow/student';

import { computed, ref, watch } from 'vue';

import { Button as AButton, Select as ASelect, Tooltip as ATooltip } from 'ant-design-vue';

import { rankRecommend } from '#/api/core_data/rank-recommend';

import CandidateModal from '../components/candidate-modal.vue';
import DetailDrawer from '../components/detail-drawer.vue';
import FilterPanel from '../components/filter-panel.vue';
import GradientBar from '../components/gradient-bar.vue';
import VolunteerTable from '../components/volunteer-table.vue';

const props = defineProps<{ profile: null | StudentProfile; studentId: number }>();

const MAX_VOLUNTEERS = 40;

const resp = ref<null | RankRecommendResponse>(null);
const loading = ref(false);
const fetchError = ref('');
const filters = ref<RankRecommendFilters>({});
const volunteers = ref<RankRecommendItem[]>([]);
const sortMode = ref('default');
// 服从调剂开关：content.obey_adjust 键在本笔只定义，持久化由 FE-W4 接入
const obeyAdjust = ref(false);

const poolOpen = ref(false);
const drawerOpen = ref(false);
const drawerItem = ref<null | RankRecommendItem>(null);
const addHint = ref('');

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

/** 候选集实际值域 → chips 选项（避免与后端精确值对不上） */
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
    // 全局 toast 已由 request.ts 弹出，这里只做页面内持久标注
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
      list.sort(
        (a, b) => (b.ref_rank ?? -1) - (a.ref_rank ?? -1),
      );
      break;
    }
    default: {
      // default：保持加入顺序，不重排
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
  applySort(); // 手动重排后取消激活排序，保持所见即所得
}

function removeRow(index: number) {
  volunteers.value.splice(index, 1);
}

function openDetail(index: number) {
  drawerItem.value = volunteers.value[index] ?? null;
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
</script>

<template>
  <div class="plan-tab">
    <!-- 上区：筛选区（每字段一行） -->
    <FilterPanel
      v-model:modelValue="filters"
      :band-counts="bandCounts"
      :loading="loading"
      :major-suggestions="majorSuggestions"
      :options="filterOptions"
      @open-pool="openPool"
      @reset="resetFilters"
    />

    <!-- 下区：工具条 -->
    <div class="plan-toolbar">
      <span class="batch-tabs">
        <!-- 🔴 批次切换仅视觉占位：不写任何请求参数、不预埋键（W7 之后再议后端） -->
        <AButton size="small" type="primary">专科批</AButton>
        <AButton disabled size="small">本科批（待接入）</AButton>
      </span>
      <span class="filled-count">已填 {{ volunteers.length }}/40</span>
      <span class="band-counts">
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
      <ATooltip title="方案生成与草稿保存在 FE-W4 接入">
        <AButton disabled size="small" type="primary">生成方案</AButton>
      </ATooltip>
    </div>

    <div v-if="fetchError" class="plan-note">{{ fetchError }}</div>
    <div v-if="addHint" class="plan-note plan-note-ok">{{ addHint }}</div>

    <VolunteerTable
      :data-year="dataYear"
      :items="volunteers"
      @detail="openDetail"
      @move="moveRow"
      @open-pool="openPool"
      @remove="removeRow"
    />

    <GradientBar
      :counts="volunteerCounts"
      :obey-adjust="obeyAdjust"
      @update:obey-adjust="obeyAdjust = $event"
    />

    <CandidateModal
      v-model:open="poolOpen"
      :band-counts="bandCounts"
      :candidate-type="resp?.student_context?.candidate_type"
      :exam-type="resp?.student_context?.exam_type"
      :items="resp?.items ?? []"
      @commit="onPoolCommit"
    />

    <DetailDrawer
      v-model:open="drawerOpen"
      :item="drawerItem"
    />
  </div>
</template>

<style scoped>
.plan-tab {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.plan-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  padding: 8px 12px;
  border: 1px solid var(--border, #f0f0f0);
  border-radius: 8px;
}

.batch-tabs {
  display: flex;
  gap: 4px;
}

.filled-count {
  font-weight: 600;
}

.band-counts {
  font-size: 12px;
  color: var(--muted-foreground, #666);
}

.plan-note {
  padding: 6px 10px;
  font-size: 12px;
  color: #cf1322;
  background: #fff1f0;
  border: 1px solid #ffa39e;
  border-radius: 6px;
}

.plan-note-ok {
  color: #389e0d;
  background: #f6ffed;
  border-color: #b7eb8f;
}
</style>