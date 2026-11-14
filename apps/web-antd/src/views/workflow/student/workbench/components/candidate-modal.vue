<script setup lang="ts">
/**
 * FE-W3 · 候选池弹窗（四档 Tab）
 * 🔴 四档计数 N 直接取响应 band_counts（截断前总数，API-R1-FIX 新增），不是本页条数。
 * 🔴 关键词搜索走 ragSearch，criteria 只传 exam_type / candidate_type，
 *    禁传任何年份键（P0-R1 根因：2026 届会被全过滤成空）。
 * 🔴 「加入」后弹窗不关（连续挑），右上角显示已加入条数，关闭时统一提交给志愿表。
 * W13：AModal → useVbenModal（Vben 构件化），自造 CSS 归零。
 * W14-3：筛选区并入弹窗（双 Tab + 12 输入），候选集改由弹窗内自取。
 */
import type { FilterOptions } from '#/api/core_data/filter-options';
import type { PreferenceOptions } from '#/api/core_data/preference';
import type {
  RankRecommendFilters,
  RankRecommendItem,
  RankRecommendResponse,
} from '#/api/core_data/rank-recommend';
import type { RagSearchItem } from '#/api/rag/search';

import { computed, ref, watch } from 'vue';

import {
  Button as AButton,
  InputNumber as AInputNumber,
  message,
  Segmented as ASegmented,
  Switch as ASwitch,
  TabPane as ATabPane,
  Tabs as ATabs,
  Tag as ATag,
  Textarea as ATextarea,
} from 'ant-design-vue';

import { useVbenModal } from '@vben/common-ui';

import { useVbenForm } from '#/adapter/form';
import { getFilterOptions } from '#/api/core_data/filter-options';
import { getPreferenceOptions } from '#/api/core_data/preference';
import { rankRecommend } from '#/api/core_data/rank-recommend';
import { ragSearch } from '#/api/rag/search';

import { isHighTuition } from '../constants';

const props = defineProps<{
  /** 已收藏条目的 admission_data_id（用于 ★/☆ 回显） */
  favoriteKeys?: number[];
  /** 收藏 Tab 数据源，默认 [] */
  favorites?: RankRecommendItem[];
  /** 由 plan.vue 计算的自动预选条件（地域偏好反推 + 候选维度偏好） */
  prefill?: RankRecommendFilters;
  /** 志愿表已含的 admission_data_id：重开弹窗时据此回显「已加」 */
  pickedKeys?: number[];
  /** 志愿表上限（VE 30 / GK 40），已满时禁止再加 */
  maxCount?: number;
  studentId: number;
  open: boolean;
}>();

const emit = defineEmits<{
  (e: 'commit', picked: RankRecommendItem[]): void;
  (e: 'favorite', item: RankRecommendItem): void;
  (e: 'loaded', meta: { bandCounts?: any; dataYear: number }): void;
  (e: 'remove', keys: number[]): void;
  (e: 'remove-favorite', item: RankRecommendItem): void;
  (e: 'update:open', v: boolean): void;
}>();

const [Modal, modalApi] = useVbenModal({
  // W14-2：`width` 不是 Vben5 ModalProps 字段（写了无效，实际恒 520px）⇒ 用 class 覆盖
  class: '!w-[min(90vw,1600px)] !max-w-none !p-5',
  footer: false,
  onOpenChange: (v: boolean) => afterOpenChange(v),
  title: '候选池',
});

const filters = ref<RankRecommendFilters>({});
const resp = ref<null | RankRecommendResponse>(null);
const loading = ref(false);
const fetchError = ref('');
const activeMode = ref<'favorite' | 'filter' | 'rag'>('filter');
const options = ref<FilterOptions | null>(null);

const dataYear = computed(() => resp.value?.data_year ?? new Date().getFullYear() - 1);
/** W15-5：VE（高职分类考试）无参考折算基准 ⇒ 不展示「参考数据」组两列 */
const isVE = computed(() => resp.value?.student_context?.exam_type === 'VE');
/** T42：GK 判定只认 exam_type；未取得上下文前该组不渲染（不会闪现） */
const isGK = computed(() => resp.value?.student_context?.exam_type === 'GK');
const prevLowMin = ref<number | undefined>();
const prevLowMax = ref<number | undefined>();
const refMin = ref<number | undefined>();
const refMax = ref<number | undefined>();
const unrestricted = ref(false);
/** 列模板随 isVE 收窄（VE 少「最低分」「参考位次」两列） */
const GRID_COLS = computed(() =>
  isVE.value
    ? 'grid-cols-[50px_90px_minmax(150px,1.2fr)_80px_minmax(120px,1fr)_60px_60px_60px_60px_60px_70px_70px_60px]'
    : 'grid-cols-[50px_90px_minmax(150px,1.2fr)_80px_minmax(120px,1fr)_60px_60px_60px_60px_60px_70px_60px_70px_70px_60px]',
);
const bandCounts = computed(() => resp.value?.band_counts);

/**
 * W14-3 M19：地域偏好 → 区域类型反推。
 * 🔴 映射表来自后端 filter-options 的 region_type_by_province，禁前端硬编码。
 *    已实测：福建 ⇒ ['FC','FI']、浙江 ⇒ ['EA']、江西 ⇒ ['CE']（31 省全量）。
 */
function buildPrefill(): RankRecommendFilters {
  const pf = { ...(props.prefill ?? {}) };
  if (!pf.region_type?.length && pf.region?.length && options.value) {
    const rt = [
      ...new Set(
        pf.region.flatMap(
          (p) => options.value!.region_type_by_province[p] ?? [],
        ),
      ),
    ];
    if (rt.length > 0) pf.region_type = rt;
  }
  return pf;
}

/** 打开时：拉选项（一次）+ 回填 prefill 到表单 + 首个查询 */
async function onOpen() {
  if (prefOptions.value.major_tree.length === 0) {
    prefOptions.value = await getPreferenceOptions().catch(
      () => prefOptions.value,
    );
  }
  if (!options.value) {
    options.value = await getFilterOptions().catch(() => null);
    applyOptions();
  }
  const pf = buildPrefill();
  // 🔴 顺序不可换：先设联动基准 → 再刷下级选项 → 最后写表单。
  //    否则 handleValuesChange 判定「省份变更」，会把刚写进去的 city 清空。
  selectedProvince.value = pf.region?.[0] ?? '';
  selectedMajorCats.value = [...(pf.major_category ?? [])];
  filterFormApi.updateSchema([
    {
      componentProps: { options: CITY_OPTIONS.value },
      fieldName: 'city',
    },
    {
      componentProps: { options: SUBS_OF_SELECTED.value },
      fieldName: 'sub_category',
    },
  ]);
  await filterFormApi.setValues(pf, false);
  filters.value = pf;
  await load();
}

async function load() {
  loading.value = true;
  fetchError.value = '';
  try {
    const extra: RankRecommendFilters = { ...compact(filters.value) };
    if (prevLowMin.value != null) extra.lowest_score_min = prevLowMin.value;
    if (prevLowMax.value != null) extra.lowest_score_max = prevLowMax.value;
    if (isGK.value && refMin.value != null) extra.ref_score_min = refMin.value;
    if (isGK.value && refMax.value != null) extra.ref_score_max = refMax.value;
    resp.value = await rankRecommend({
      filters: extra,
      limit: 100,
      student_id: props.studentId,
      unrestricted: unrestricted.value,
    });
    emit('loaded', {
      bandCounts: resp.value?.band_counts,
      dataYear: resp.value?.data_year ?? new Date().getFullYear() - 1,
    });
  } catch (e: any) {
    // 🔴 request-client 抛的是响应体（{error, detail, query}），没有 message 键
    fetchError.value = `候选集获取失败：${e?.detail ?? e?.error ?? '未知错误'}`;
  } finally {
    loading.value = false;
  }
}

function compact(f: RankRecommendFilters): RankRecommendFilters {
  const out: RankRecommendFilters = {};
  for (const [k, v] of Object.entries(f)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v) && v.length === 0) continue;
    (out as any)[k] = v;
  }
  return out;
}

const FILTER_KEYS = [
  'region_type', 'region', 'city', 'city_type', 'school_nature', 'education_level',
  'candidate_category', 'major_category', 'sub_category',
  'tuition_max', 'planned_min', 'keyword',
] as const;

/** 表单值 → 筛选对象。空值一律不出现在结果里（后端见空即跳过） */
function pickFilters(values: Record<string, any>): RankRecommendFilters {
  const out: RankRecommendFilters = {};
  for (const k of FILTER_KEYS) {
    const v = values[k];
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v) && v.length === 0) continue;
    (out as any)[k] = v;
  }
  return out;
}

const [FilterForm, filterFormApi] = useVbenForm({
  commonConfig: { componentProps: { class: 'w-full' } },
  layout: 'horizontal',
  schema: [
    { component: 'Select', componentProps: { mode: 'multiple', options: [], placeholder: '不限' }, fieldName: 'region_type', label: '区域类型' },
    { component: 'Select', componentProps: { mode: 'multiple', options: [], placeholder: '不限' }, fieldName: 'region', label: '所在省份' },
    { component: 'Select', componentProps: { mode: 'multiple', options: [], placeholder: '不限' }, fieldName: 'city', label: '所在城市' },
    { component: 'Select', componentProps: { mode: 'multiple', options: [], placeholder: '不限' }, fieldName: 'city_type', label: '城市类别' },
    { component: 'Select', componentProps: { mode: 'multiple', options: [], placeholder: '不限' }, fieldName: 'school_nature', label: '办学性质' },
    { component: 'Select', componentProps: { mode: 'multiple', options: [], placeholder: '不限' }, fieldName: 'education_level', label: '办学层次' },
    { component: 'Select', componentProps: { mode: 'multiple', options: [], placeholder: '不限' }, fieldName: 'candidate_category', label: '招生类别' },
    { component: 'Select', componentProps: { mode: 'multiple', options: [], placeholder: '不限' }, fieldName: 'major_category', label: '专业大类' },
    { component: 'Select', componentProps: { mode: 'multiple', options: [], placeholder: '不限' }, fieldName: 'sub_category', label: '专业小类' },
    { component: 'InputNumber', componentProps: { controlsPosition: 'right', max: 200000, min: 0, placeholder: '不限' }, fieldName: 'tuition_max', label: '学费上限' },
    { component: 'InputNumber', componentProps: { controlsPosition: 'right', min: 0, placeholder: '不限' }, fieldName: 'planned_min', label: '计划下限' },
    { component: 'Input', componentProps: { allowClear: true, placeholder: '院校名 / 专业名 / 招生项目，如：铁道' }, fieldName: 'keyword', label: '关键词' },
  ],
  showDefaultActions: false,
  wrapperClass: 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3',
  handleValuesChange: (values: any) => {
    // 表单是筛选条件的唯一来源 ⇒ 整体替换（不是 merge，否则清空的键会残留）
    filters.value = pickFilters(values);
    // 省-市联动：省份变更时清空城市并按 cities_by_province 换选项
    const prv = values.region?.[0] ?? '';
    if (prv !== selectedProvince.value) {
      selectedProvince.value = prv;
      filterFormApi.updateSchema([
        { componentProps: { options: CITY_OPTIONS.value }, fieldName: 'city' },
      ]);
      filterFormApi.setValues({ city: [] });
    }
    // 专业大类-小类联动（大类多选：小类候选改为所选大类的小类并集）
    // 🔴 大类变更即清空已选小类：与上方「省份变更清空城市」同构，避免残留小类与
    //    新大类在 SQL 侧 AND 成空集（后端 major_category__in AND sub_category__in）。
    const cats: string[] = Array.isArray(values.major_category)
      ? values.major_category
      : [];
    if (cats.join('\u0001') !== selectedMajorCats.value.join('\u0001')) {
      selectedMajorCats.value = cats;
      filterFormApi.updateSchema([
        { componentProps: { options: SUBS_OF_SELECTED.value }, fieldName: 'sub_category' },
      ]);
      filterFormApi.setValues({ sub_category: [] });
    }
  },
});

const prefOptions = ref<PreferenceOptions>({
  cities_by_province: {}, major_tree: [], major_tree_full: [], majors: [], provinces: [],
});
const selectedMajorCats = ref<string[]>([]);

const MAJOR_CATS = computed(() =>
  prefOptions.value.major_tree.map((c) => ({ label: c.name, value: c.name })),
);
// 小类候选＝所选各大类的小类并集（同一小类名只出现一次）
const SUBS_OF_SELECTED = computed(() => {
  const seen = new Set<string>();
  const out: { label: string; value: string }[] = [];
  for (const c of prefOptions.value.major_tree) {
    if (!selectedMajorCats.value.includes(c.name)) continue;
    for (const s of c.subs ?? []) {
      if (seen.has(s.name)) continue;
      seen.add(s.name);
      out.push({ label: s.name, value: s.name });
    }
  }
  return out;
});
const CITY_OPTIONS = computed(() =>
  (prefOptions.value.cities_by_province[selectedProvince.value] ?? [])
    .map((c) => ({ label: c, value: c })),
);
const selectedProvince = ref('');

function applyOptions() {
  const o = options.value;
  if (!o) return;
  filterFormApi.updateSchema([
    { componentProps: { options: o.region_types.map((x) => ({ label: x.label, value: x.value })) }, fieldName: 'region_type' },
    { componentProps: { options: o.city_types.map((x) => ({ label: x.label, value: x.value })) }, fieldName: 'city_type' },
    { componentProps: { options: o.candidate_categories.map((x) => ({ label: x, value: x })) }, fieldName: 'candidate_category' },
    { componentProps: { options: prefOptions.value.provinces.map((p) => ({ label: p, value: p })) }, fieldName: 'region' },
    { componentProps: { options: CITY_OPTIONS.value }, fieldName: 'city' },
    { componentProps: { options: o.school_natures ?? [] }, fieldName: 'school_nature' },
    { componentProps: { options: o.levels ?? [] }, fieldName: 'education_level' },
    { componentProps: { options: MAJOR_CATS.value }, fieldName: 'major_category' },
    { componentProps: { options: SUBS_OF_SELECTED.value }, fieldName: 'sub_category' },
  ]);
}

function onReset() {
  const pf = buildPrefill();
  selectedProvince.value = pf.region?.[0] ?? '';
  selectedMajorCats.value = [...(pf.major_category ?? [])];
  filterFormApi.updateSchema([
    {
      componentProps: { options: CITY_OPTIONS.value },
      fieldName: 'city',
    },
    {
      componentProps: { options: SUBS_OF_SELECTED.value },
      fieldName: 'sub_category',
    },
  ]);
  filters.value = pf;
  prevLowMin.value = undefined;
  prevLowMax.value = undefined;
  refMin.value = undefined;
  refMax.value = undefined;
  unrestricted.value = false;
  void filterFormApi.setValues(pf, false);
  void load();
}

// 父级用 v-model:open 控制开合；Vben 弹窗 open 状态由 modalApi 管理，故用 watch 同步
watch(
  () => props.open,
  (v) => {
    if (v) {
      initialKeys.value = new Set(props.pickedKeys ?? []);
      removedKeys.value = new Set();
      modalApi.open();
      void onOpen();
    } else {
      modalApi.close();
    }
  },
  { immediate: true },
);

const BAND_META: Record<string, { color: string; text: string }> = {
  pillow: { color: '#8B8B94', text: '垫' },
  rush: { color: '#FF4D4F', text: '冲' },
  safe: { color: '#2BA471', text: '保' },
  stable: { color: '#006BE6', text: '稳' },
};

const activeBand = ref('all');
const keyword = ref('');
const searching = ref(false);
const searchError = ref('');
const ragExtra = ref<RagSearchItem[]>([]);
const picked = ref<Map<number, RankRecommendItem>>(new Map());
/** 打开弹窗时志愿表已有的行：点「已加」置为待移除 */
const initialKeys = ref<Set<number>>(new Set());
/** 本次要移除的已保存行：关闭弹窗时统一提交 */
const removedKeys = ref<Set<number>>(new Set());

interface CandRow {
  band: string;
  key: number;
  major: string;
  majorCode: string;
  nature: string;
  plan: null | string;
  planPrev: null | string;
  prevAvg: null | string;
  prevHigh: null | string;
  prevLow: null | string;
  prevRank: null | string;
  projectCode: string;
  projectName: string;
  raw: RankRecommendItem;
  refRank: null | number;
  refScore: null | number;
  /** rag=关键词通道（列降级显示—）；rank=位次通道 */
  src: 'rag' | 'rank';
  tuition: null | string;
  uni: string;
}

/** rag 关键词通道结果归一为候选行（无 R2 五键的列显示「—」；参考两列取后端折算键） */
function fromRagItem(r: RagSearchItem): RankRecommendItem {
  const s = r.source ?? {};
  const amid = r.admission_major_id ?? s.admission_major_id;
  return {
    admission_data_id: r.admission_data_id,
    admission_major_id:
      typeof amid === 'number' && amid > 0 ? amid : -r.admission_data_id,
    latest: {
      planned_enrollment: r.raw?.planned_enrollment ?? null,
      tuition_fee: r.raw?.tuition_fee ?? null,
    },
    major: { name: r.major_name },
    major_code: r.admission_major_code ?? s.admission_major_code ?? undefined,
    project_code: r.project_code ?? s.project_code ?? undefined,
    project_name: r.project_name ?? s.project_name ?? undefined,
    prev_year: {
      admission_rank: r.raw?.admission_rank ?? null,
      lowest_score: r.raw?.lowest_score ?? null,
    },
    ref_rank: r.ref_rank ?? null,
    ref_score: r.ref_score ?? null,
    suggest_band: r.suggest_band ?? '',
    university: { name: r.university_name },
  } as RankRecommendItem;
}

/** W15-5：单行归一（两条通道共用同一列结构；不再并集去重） */
function toCandRow(it: RankRecommendItem, src: 'rag' | 'rank'): CandRow {
  return {
    key: it.admission_data_id ?? it.admission_major_id,
    uni: it.university?.name ?? '—',
    nature: it.university?.school_nature ?? '',
    major: it.major?.name ?? '—',
    majorCode: it.major_code ?? '',
    projectCode: it.project_code ?? '',
    projectName: it.project_name ?? '',
    plan: it.latest?.planned_enrollment ?? null,
    planPrev: it.prev_year?.planned_enrollment ?? null,
    prevHigh: it.prev_year?.highest_score ?? null,
    prevLow: it.prev_year?.lowest_score ?? null,
    prevAvg: it.prev_year?.average_score ?? null,
    prevRank: it.prev_year?.admission_rank ?? null,
    refRank: it.ref_rank ?? null,
    refScore: it.ref_score ?? null,
    tuition: it.latest?.tuition_fee ?? null,
    band: it.suggest_band ?? '',
    src,
    raw: it,
  };
}

/** 筛选/位次通道（本弹窗自取，不再由父级传入） */
const filterRows = computed<CandRow[]>(() =>
  (resp.value?.items ?? []).map((it) => toCandRow(it, 'rank')),
);
/** RAG 关键词通道：独立列表，不与筛选结果合并 */
const ragRows = computed<CandRow[]>(() =>
  (ragExtra.value ?? []).map((r) => toCandRow(fromRagItem(r), 'rag')),
);
/** 当前 Tab 展示的行：两通道互不干扰 */
const displayRows = computed<CandRow[]>(() =>
  activeMode.value === 'rag'
    ? ragRows.value
    : filterRows.value.filter(
        (c) => activeBand.value === 'all' || c.band === activeBand.value,
      ),
);

function bandTotal() {
  const b = bandCounts.value;
  if (!b) return '—';
  return (b.rush ?? 0) + (b.stable ?? 0) + (b.safe ?? 0) + (b.pillow ?? 0);
}

const bandSegOptions = computed(() => [
  { label: `全部 ${bandTotal()}`, value: 'all' },
  { label: `冲 ${bandCounts.value?.rush ?? 0}`, value: 'rush' },
  { label: `稳 ${bandCounts.value?.stable ?? 0}`, value: 'stable' },
  { label: `保 ${bandCounts.value?.safe ?? 0}`, value: 'safe' },
  { label: `垫 ${bandCounts.value?.pillow ?? 0}`, value: 'pillow' },
]);

function isPicked(key: number) {
  if (initialKeys.value.has(key)) return !removedKeys.value.has(key);
  return picked.value.has(key);
}

function isFav(key: number) {
  return (props.favoriteKeys ?? []).includes(key);
}

/** 「已加 ↔ 加入」统一切换：已在志愿表里的行置为待移除，新行置为待加入 */
function toggleKey(key: number, raw: RankRecommendItem) {
  if (initialKeys.value.has(key)) {
    const removed = new Set(removedKeys.value);
    if (removed.has(key)) removed.delete(key);
    else removed.add(key);
    removedKeys.value = removed;
    return;
  }
  const map = new Map(picked.value);
  if (map.has(key)) {
    map.delete(key);
  } else {
    const limit = props.maxCount ?? 0;
    const effective = initialKeys.value.size - removedKeys.value.size + picked.value.size;
    if (limit > 0 && effective >= limit) {
      message.warning(`志愿表已满（${limit} 条），请先移除不需要的志愿`);
      return;
    }
    map.set(key, raw);
  }
  picked.value = map;
}

function togglePick(row: CandRow) {
  toggleKey(row.key, row.raw);
}

/** 收藏项的统一 key（与候选行 key 口径一致：admission_data_id，number） */
function favoriteKeyOf(f: RankRecommendItem) {
  return Number(f.admission_data_id ?? 0);
}

function togglePickFavorite(f: RankRecommendItem) {
  const key = favoriteKeyOf(f);
  if (!key) return;
  toggleKey(key, f);
}

async function doSearch() {
  const q = keyword.value.trim();
  searchError.value = '';
  if (!q) {
    ragExtra.value = [];
    return;
  }
  searching.value = true;
  try {
    const criteria: Record<string, string | number> = {};
    const ctx = resp.value?.student_context;
    if (ctx?.exam_type) criteria.exam_type = ctx.exam_type;
    if (ctx?.candidate_type) criteria.candidate_type = ctx.candidate_type;
    const res = await ragSearch({
      criteria,
      include_raw: true,
      query: q,
      student_id: props.studentId,
      top_k: 20,
    });
    ragExtra.value = res.results ?? [];
  } catch (e: any) {
    searchError.value = `关键词通道检索失败：${e?.detail ?? e?.error ?? '未知错误'}（位次通道不受影响）`;
  } finally {
    searching.value = false;
  }
}

function afterOpenChange(v: boolean) {
  emit('update:open', v);
  if (!v) {
    // 关闭时统一提交给志愿表：先移除、后新增，避免瞬时触顶
    if (removedKeys.value.size > 0) emit('remove', [...removedKeys.value]);
    emit('commit', [...picked.value.values()]);
    picked.value = new Map();
    initialKeys.value = new Set();
    removedKeys.value = new Set();
    ragExtra.value = [];
  }
}
</script>

<template>
  <Modal>
    <ATabs v-model:activeKey="activeMode" size="small">
      <ATabPane key="filter" tab="按条件筛选">
        <FilterForm />
        <div class="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          <div class="flex items-center gap-2">
            <span class="w-24 shrink-0 text-sm">前一年录取分</span>
            <AInputNumber v-model:value="prevLowMin" :max="750" :min="0" class="w-full" placeholder="最低" />
            <span>～</span>
            <AInputNumber v-model:value="prevLowMax" :max="750" :min="0" class="w-full" placeholder="最高" />
          </div>
          <div v-if="isGK" class="flex items-center gap-2">
            <span class="w-24 shrink-0 text-sm">当年参考分</span>
            <AInputNumber v-model:value="refMin" :max="750" :min="0" class="w-full" placeholder="最低" />
            <span>～</span>
            <AInputNumber v-model:value="refMax" :max="750" :min="0" class="w-full" placeholder="最高" />
          </div>
          <div class="flex items-center gap-2">
            <ASwitch v-model:checked="unrestricted" />
            <span class="text-sm">显示全部符合条件</span>
          </div>
        </div>
        <div class="mt-3 flex justify-end gap-2">
          <AButton @click="onReset">重置</AButton>
          <AButton :loading="loading" type="primary" @click="load">查询</AButton>
        </div>
      </ATabPane>
      <ATabPane key="rag" tab="RAG 智能检索">
        <div class="mb-2 flex items-start gap-2">
          <ATextarea
            v-model:value="keyword"
            :auto-size="{ minRows: 2, maxRows: 4 }"
            allow-clear
            class="flex-1"
            placeholder="一句话描述想找的院校专业（语义检索）"
          />
          <AButton :loading="searching" type="primary" @click="doSearch">检索</AButton>
        </div>
      </ATabPane>
      <ATabPane key="favorite" :tab="`收藏（${props.favorites?.length ?? 0}）`">
        <div class="text-sm text-muted-foreground">
          反复比对用；加入志愿表与候选池同一路径（关闭弹窗时统一提交）。
        </div>
      </ATabPane>
    </ATabs>
    <div v-if="fetchError" class="mb-2 rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-sm text-destructive">
      {{ fetchError }}
    </div>
    <div v-if="searchError" class="mb-2 rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-sm text-destructive">
      {{ searchError }}
    </div>
    <div v-if="activeMode === 'filter'" class="mb-3 flex flex-wrap items-center gap-3">
      <ASegmented v-model:value="activeBand" :options="bandSegOptions" />
    </div>

    <div class="max-h-[52vh] overflow-auto rounded-md border border-border">
      <div class="min-w-[1280px]">
        <div
          :class="[
            'grid',
            GRID_COLS,
            'grid-rows-[auto_auto] items-center gap-1.5 border-b border-border bg-muted px-2 py-1 text-center text-sm font-semibold',
          ]"
        >
          <span class="row-span-2">档位</span>
          <span class="row-span-2">招生代码</span>
          <span class="row-span-2">招生项目名称</span>
          <span class="row-span-2">专业代码</span>
          <span class="row-span-2">专业名称</span>
          <span class="col-span-2">招生计划</span>
          <span class="col-span-4">{{ dataYear - 1 }} 年录取数据</span>
          <span v-if="!isVE" class="col-span-2">{{ dataYear }} 年参考数据</span>
          <span class="row-span-2">学费</span>
          <span class="row-span-2">操作</span>
          <span>{{ dataYear }}</span>
          <span>{{ dataYear - 1 }}</span>
          <span>最高分</span>
          <span>最低分</span>
          <span>平均分</span>
          <span>投档位次</span>
          <span v-if="!isVE">最低分</span>
          <span v-if="!isVE">参考位次</span>
        </div>
        <template v-if="activeMode !== 'favorite'">
        <div
          v-for="c in displayRows"
          :key="c.key"
          :class="['grid', GRID_COLS, 'items-center gap-1.5 border-b border-border px-2 py-1 text-center text-sm']"
        >
          <span>
            <ATag v-if="BAND_META[c.band]" :color="BAND_META[c.band].color" class="m-0 text-white">
              {{ BAND_META[c.band].text }}
            </ATag>
            <template v-else>—</template>
          </span>
          <span>{{ c.projectCode || '—' }}</span>
          <span :title="c.projectName">{{ c.projectName || '—' }}</span>
          <span>{{ c.majorCode || '—' }}</span>
          <span :title="c.major">{{ c.major }}</span>
          <span>{{ c.plan ?? '—' }}</span>
          <span>{{ c.planPrev ?? '—' }}</span>
          <span>{{ c.prevHigh ?? '—' }}</span>
          <span>{{ c.prevLow ?? '—' }}</span>
          <span>{{ c.prevAvg ?? '—' }}</span>
          <span>{{ c.prevRank ?? '—' }}</span>
          <span v-if="!isVE">{{ c.refScore ?? '—' }}</span>
          <span v-if="!isVE">{{ c.refRank ?? '—' }}</span>
          <span :class="isHighTuition(c.tuition, c.nature) ? 'font-semibold text-red-500' : ''">
            {{ c.tuition ?? '—' }}
          </span>
          <span class="flex items-center justify-center gap-1">
            <AButton
              :title="isFav(c.key) ? '已收藏' : '收藏'"
              size="small"
              type="text"
              @click="emit('favorite', c.raw)"
            >
              {{ isFav(c.key) ? '★' : '☆' }}
            </AButton>
            <AButton
              :type="isPicked(c.key) ? 'default' : 'primary'"
              size="small"
              @click="togglePick(c)"
            >
              {{ isPicked(c.key) ? '已加' : '加入' }}
            </AButton>
          </span>
        </div>
        </template>
        <template v-if="activeMode === 'favorite'">
          <div
            v-for="(f, i) in (props.favorites ?? [])"
            :key="f.admission_data_id ?? i"
            :class="['grid', GRID_COLS, 'items-center gap-1.5 border-b border-border px-2 py-1 text-center text-sm']"
          >
            <span>
              <ATag v-if="BAND_META[f.suggest_band ?? '']" :color="BAND_META[f.suggest_band ?? ''].color" class="m-0 text-white">
                {{ BAND_META[f.suggest_band ?? ''].text }}
              </ATag>
              <template v-else>—</template>
            </span>
            <span>{{ f.project_code || '—' }}</span>
            <span :title="f.project_name ?? ''">{{ f.project_name || '—' }}</span>
            <span>—</span>
            <span :title="f.major?.name ?? ''">{{ f.major?.name || f.university?.name || '—' }}</span>
            <span>—</span>
            <span>—</span>
            <span>—</span>
            <span>—</span>
            <span>—</span>
            <span>{{ f.prev_year?.admission_rank ?? '—' }}</span>
            <span v-if="!isVE">{{ f.ref_score ?? '—' }}</span>
            <span v-if="!isVE">{{ f.ref_rank ?? '—' }}</span>
            <span>—</span>
            <span class="flex items-center justify-center gap-1">
              <AButton size="small" type="text" @click="emit('remove-favorite', f)">★</AButton>
              <AButton
                :type="isPicked(favoriteKeyOf(f)) ? 'default' : 'primary'"
                size="small"
                @click="togglePickFavorite(f)"
              >
                {{ isPicked(favoriteKeyOf(f)) ? '已加' : '加入' }}
              </AButton>
            </span>
          </div>
        </template>
        <div
          v-if="
            activeMode === 'favorite'
              ? (props.favorites?.length ?? 0) === 0
              : displayRows.length === 0
          "
          class="p-6 text-center text-muted-foreground"
        >
          {{
            activeMode === 'favorite'
              ? '暂无收藏——在候选池行内点 ☆ 即可收藏'
              : fetchError
                ? '候选集未能获取，请按上方提示处理后重新查询'
                : '当前档位暂无候选——调整上方筛选条件后重新查询'
          }}
        </div>
      </div>
    </div>
  </Modal>
</template>