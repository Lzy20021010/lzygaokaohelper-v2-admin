<script setup lang="ts">
/**
 * FE-W4 · 方案 Tab 持久化闭环：10s 草稿自动落 localStorage、进入时提示恢复（不自动覆盖）、
 * 显式保存走「新建 createPlan / 编辑先 getPlanDetail 回读再合并 PATCH」、保存后双动作，
 * 并补 AI 初稿导入（追加去重）与收藏面板。
 * 🔴 草稿键名 wb_draft_${studentId}；保存成功清草稿。
 * 🔴 保存后禁止自动 PATCH 服务进度（W1 红线沿用）。
 */
import { Files } from '@vben/icons';
import type {
  RankRecommendFilters,
  RankRecommendItem,
  RankRecommendResponse,
} from '#/api/core_data/rank-recommend';
import type { Plan } from '#/api/workflow/plan';
import type { StudentProfile } from '#/api/workflow/student';

import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import {
  Alert as AAlert,
  Button as AButton,
  Modal,
  Select as ASelect,
  Tooltip as ATooltip,
  message,
} from 'ant-design-vue';

import { rankRecommend } from '#/api/core_data/rank-recommend';
import { getLatestPlan } from '#/api/ai_analysis/plan';
import { requestClient } from '#/api/request';
import { copyPlanAsCs, createPlan, deletePlan, getPlanDetail, patchPlan } from '#/api/workflow/plan';

import CandidateModal from '../components/candidate-modal.vue';
import DetailDrawer from '../components/detail-drawer.vue';
import FavoritePanel from '../components/favorite-panel.vue';
import FilterPanel from '../components/filter-panel.vue';
import GradientBar from '../components/gradient-bar.vue';
import PlanDetailDrawer from '../components/plan-detail-drawer.vue';
import PlanSavedTable from '../components/plan-saved-table.vue';
import PlanVersionsModal from '../components/plan-versions-modal.vue';
import VolunteerTable from '../components/volunteer-table.vue';

/** B 方案 FE-2：读取参考数据依据漂移状态（只读，零成本）。 */
async function fetchRefBasis(planId: number) {
  try {
    const res = await requestClient.get(
      `/workflow/api/plans/${planId}/ref-basis-check/`,
    );
    return res as {
      drifted: boolean;
      reasons: string[];
      stored: Record<string, any> | null;
      current: Record<string, any> | null;
    };
  } catch {
    // 🔴 端点不可用/无权限时静默降级：不显示提示条，不阻塞方案加载
    return null;
  }
}

/** B 方案 FE-2：显式重算（写库 + 压快照）。只在用户点按钮时调用。 */
async function recalcRef(planId: number) {
  const res = await requestClient.post(
    `/workflow/api/plans/${planId}/recalc-ref/`,
  );
  return res as { changed_rows: number; total_rows: number };
}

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

// B 方案 FE-2：参考数据漂移状态
const refDrifted = ref(false);
const refReasons = ref<string[]>([]);
const refRecalculating = ref(false);
let draftTimer: null | ReturnType<typeof setInterval> = null;

// ===== A7-IMPL：已存方案管理 =====
const detailOpen = ref(false);
const detailPlanId = ref<null | number>(null);
const versionsOpen = ref(false);
const versionsPlan = ref<null | Plan>(null);
const finalingId = ref<null | number>(null);
const deletingId = ref<null | number>(null);
const copyingId = ref<null | number>(null);

function viewPlan(p: Plan) {
  detailPlanId.value = p.id;
  detailOpen.value = true;
}

/** UAT-D6：编辑历史方案——载入编辑区（替换语义），保存走既有「回读＋合并 PATCH」；
 *  AI 方案守只读红线（复制CS 后编辑副本），载入由快照机制兜底历史可回滚 */
async function editPlan(p: Plan) {
  if (p.type === 'AI') {
    message.warning('AI 方案只读，请用「复制CS」后编辑副本');
    return;
  }
  const doLoad = async () => {
    try {
      const detail = await getPlanDetail(p.id);
      const rows = (detail?.content?.optimal_plan ?? []) as Record<string, unknown>[];
      const favRows = (detail?.content?.favorites ?? []) as Record<string, unknown>[];
      if (rows.length === 0) {
        message.warning(`方案「${p.name}」无可编辑志愿行`);
        return;
      }
      volunteers.value = rows.map(savedRowToItem);
      favorites.value = favRows.map(savedRowToItem);
      planId.value = p.id;
      draftDirty.value = false;
      await checkRefBasis();
      message.success(`已载入「${p.name}」，编辑后点「保存方案草稿」落库`);
    } catch {
      // 错误 toast 已由 request.ts 全局弹出
    }
  };
  if (volunteers.value.length > 0 || favorites.value.length > 0) {
    Modal.confirm({
      cancelText: '取消',
      content: `编辑区当前内容（志愿 ${volunteers.value.length} 行 / 收藏 ${favorites.value.length} 条）将被方案「${p.name}」替换，未保存的修改会丢失。继续？`,
      okText: '替换载入',
      onOk: doLoad,
      title: '载入历史方案',
    });
  } else {
    await doLoad();
  }
}

/** B 方案 FE-2：校验当前方案的参考数据依据是否漂移（无 planId / 未迁移方案静默）。 */
async function checkRefBasis() {
  const pid = Number(planId.value);
  if (!pid) {
    refDrifted.value = false;
    refReasons.value = [];
    return;
  }
  const r = await fetchRefBasis(pid);
  if (!r || !r.stored) {
    refDrifted.value = false;
    refReasons.value = [];
    return;
  }
  refDrifted.value = !!r.drifted;
  refReasons.value = Array.isArray(r.reasons) ? r.reasons : [];
}

/** B 方案 FE-2：把方案详情载入编辑区（与 editPlan 的载入逻辑同源，供重算后刷新用）。 */
async function loadPlanDetail(pid: number) {
  const detail = await getPlanDetail(pid);
  const rows = (detail?.content?.optimal_plan ?? []) as Record<string, unknown>[];
  const favRows = (detail?.content?.favorites ?? []) as Record<string, unknown>[];
  volunteers.value = rows.map(savedRowToItem);
  favorites.value = favRows.map(savedRowToItem);
  planId.value = pid;
  draftDirty.value = false;
}

async function onRecalcRef() {
  const pid = Number(planId.value);
  if (!pid || refRecalculating.value) return;
  refRecalculating.value = true;
  try {
    const r = await recalcRef(pid);
    message.success(
      `参考数据已重算：${r.changed_rows}/${r.total_rows} 行有变化（已存档，可回滚）`,
    );
    await loadPlanDetail(pid);
    await checkRefBasis();
  } catch (e: any) {
    message.error(e?.message || '重算失败');
  } finally {
    refRecalculating.value = false;
  }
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
/** AI 初稿的 major_code 是 `project_code + major_code` 拼接串（PlanGenerator.py:1206 产出）；
 *  schema 统一迁移前按前缀剥离取短码，避免「专业代码」列显示 7 位（如 8329004 → 004）。 */
function pickMajorCode(raw: unknown, projectCode: unknown): null | string {
  const mc = typeof raw === 'string' ? raw.trim() : '';
  if (!mc) return null;
  const pc = typeof projectCode === 'string' ? projectCode.trim() : '';
  return pc && mc.length > pc.length && mc.startsWith(pc) ? mc.slice(pc.length) : mc;
}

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
    ref_score: item.ref_score ?? null,
    band: item.suggest_band ?? '',
    tuition: latest?.tuition_fee ?? null,
    admission_data_id: item.admission_data_id,
    university_name: item.university?.name ?? '',
  };
}

/** B 方案：保存时行级整行替换会抹掉 toSavedRow 白名单之外的快照字段
 *  （citation / city / province / school_nature / remarks / score_gap / gradient 等）。
 *  这里以旧行为基底补回「新行没有的键」：toSavedRow 产出的 17 键仍全量覆盖（含 null），
 *  仅旧行独有的键原样保留。
 *  🔴 匹配键只能用「内容键」：实测 A/B 类行（PlanGenerator / agent）**无** admission_data_id、
 *     无 seq、无 project_code，只有 admission_code（4 位年编代码）＋ 7 位拼接 major_code；
 *     C 类行（工作台）反之，有 admission_data_id / seq / project_code。
 *  🔴 禁按行序 / volunteer_index 兜底：删行后重排会把旧行的 remarks 串到别校，错配比丢失更糟。 */

/** project_code：C 类取 project_code，A/B 类取 admission_code（同为 4 位年编代码） */
function pcOf(r: Record<string, unknown>) {
  const v = r.project_code ?? r.admission_code;
  return v === null || v === undefined || v === '' ? '' : String(v);
}

/** major_code 归一：A 类为 `project_code + 短码` 拼接串（如 8329004），
 *  C 类与迁移后为短码（如 004 / 53）⇒ 必须剥离前缀才能同键比较 */
function mcOf(r: Record<string, unknown>) {
  const pc = pcOf(r);
  let mc = r.major_code === null || r.major_code === undefined ? '' : String(r.major_code);
  if (pc && mc.startsWith(pc)) mc = mc.slice(pc.length);
  return mc;
}

function rowKeyOf(r: Record<string, unknown>) {
  const pc = pcOf(r);
  const mc = mcOf(r);
  return pc && mc ? `${pc}|${mc}` : '';
}

function mergeSavedRows(
  nextRows: Record<string, unknown>[],
  prevRows: unknown,
) {
  const prev = (Array.isArray(prevRows) ? prevRows : []) as Record<string, unknown>[];
  const byAdmit = new Map<number, Record<string, unknown>>();
  const byCode = new Map<string, Record<string, unknown>>();
  const byName = new Map<string, Record<string, unknown>>();
  const nameCount = new Map<string, number>();
  for (const p of prev) {
    if (typeof p.admission_data_id === 'number' && p.admission_data_id > 0) {
      byAdmit.set(p.admission_data_id, p);
    }
    const codeKey = rowKeyOf(p);
    if (codeKey) byCode.set(codeKey, p);
    if (p.university_name && p.major_name) {
      const nameKey = `${String(p.university_name)}|${String(p.major_name)}`;
      const c = (nameCount.get(nameKey) ?? 0) + 1;
      nameCount.set(nameKey, c);
      if (c === 1) byName.set(nameKey, p);
      else byName.delete(nameKey); // 同校同名专业可重复 ⇒ 该键作废，宁可丢也不串
    }
  }
  return nextRows.map((r) => {
    const nameKey = `${String(r.university_name ?? '')}|${String(r.major_name ?? '')}`;
    const p =
      byAdmit.get(r.admission_data_id as number) ??
      byCode.get(rowKeyOf(r)) ??
      byName.get(nameKey);
    if (!p) return r;
    const out: Record<string, unknown> = { ...r };
    for (const k of Object.keys(p)) {
      if (!(k in out)) out[k] = p[k];
    }
    return out;
  });
}

/** UAT-D6：已存扁平行 → 编辑器行（toSavedRow 逆映射）。university.name 与
 *  admission_major_id 存库时未保存：后者用负哨兵 -(1000+idx) 占位（与 aiRowToItem
 *  同范式），展示列不依赖院校名；再保存时 toSavedRow 不读这两者，内容零失真 */
function savedRowToItem(r: Record<string, unknown>, idx: number): RankRecommendItem {
  const amaj =
    typeof r.admission_major_id === 'number' ? r.admission_major_id : -(1000 + idx);
  const adat =
    typeof r.admission_data_id === 'number' ? r.admission_data_id : -(1000 + idx);
  // B 方案兼容层：库里存量的 AI 初稿（PlanGenerator / agent 两套产出）用旧键名，
  // 迁移命令跑完前用 ?? 兜底读取，避免打开旧方案时整片读空。
  const pc = (r.project_code ?? r.admission_code ?? null) as null | string;
  const uniName = (r.university_name ?? null) as null | string;
  return {
    admission_data_id: adat,
    admission_major_id: amaj,
    latest: {
      planned_enrollment: ((r.plan_y ?? r.planned_enrollment) as string) ?? null,
      // 实库存键为 tuition（toSavedRow 写入「tuition」），兼容旧键 tuition_fee
      tuition_fee: ((r.tuition ?? r.tuition_fee) as string) ?? null,
    },
    major: { name: (r.major_name as string) ?? undefined },
    major_code: pickMajorCode(r.major_code, pc),
    prev_year: {
      admission_rank: (r.prev_rank as string) ?? null,
      average_score: (r.prev_average as string) ?? null,
      highest_score: (r.prev_highest as string) ?? null,
      lowest_score: (r.prev_lowest as string) ?? null,
      planned_enrollment: (r.plan_prev as string) ?? null,
    },
    project_code: pc,
    project_name: ((r.project_name ?? uniName) as string) ?? undefined,
    ref_rank: typeof r.ref_rank === 'number' ? r.ref_rank : null,
    ref_score: typeof r.ref_score === 'number' ? r.ref_score : null,
    suggest_band: typeof r.band === 'string' ? r.band : '',
    university: { name: uniName ?? undefined },
  } as RankRecommendItem;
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
  const nextRows = volunteers.value.map(toSavedRow);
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
          optimal_plan: mergeSavedRows(nextRows, current.content?.optimal_plan),
          total_slots: nextRows.length,
        },
      });
    } else {
      const created = await createPlan(props.studentId, {
        content: {
          favorites: favRows,
          optimal_plan: nextRows,
          total_slots: nextRows.length,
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
  const pc = (r.project_code ?? r.admission_code ?? null) as null | string;
  return {
    admission_data_id: adat,
    admission_major_id: amaj,
    latest: {
      planned_enrollment: ((r.plan_y ?? r.planned_enrollment) as string) ?? null,
      tuition_fee: ((r.tuition ?? r.tuition_fee) as string) ?? null,
    },
    major: { name: majorName ?? undefined },
    major_code: pickMajorCode(r.major_code, pc),
    prev_year: {
      admission_rank: (r.prev_rank as string) ?? null,
      average_score: (r.prev_average as string) ?? null,
      highest_score: (r.prev_highest as string) ?? null,
      lowest_score: (r.prev_lowest as string) ?? null,
      planned_enrollment: (r.plan_prev as string) ?? null,
    },
    project_code: pc,
    project_name: (r.project_name ?? uniName) as string | undefined,
    ref_rank: typeof r.ref_rank === 'number' ? r.ref_rank : null,
    ref_score: typeof r.ref_score === 'number' ? r.ref_score : null,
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
      <h2 class="mb-4 flex items-center text-base font-semibold">
        <Files :size="16" class="mr-2" />考生方案
      </h2>
      <PlanSavedTable
        :plans="plans"
        @view="viewPlan"
        @versions="openVersions"
        @copy="copyToCs"
        @final="setFinal"
        @remove="removePlan"
        @edit="editPlan"
      />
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
        <AButton type="primary">专科批</AButton>
        <AButton disabled>本科批（待接入）</AButton>
      </span>
      <span class="font-semibold">已填 {{ volunteers.length }}/40</span>
      <span class="text-sm text-muted-foreground">
        冲 {{ volunteerCounts.rush }} · 稳 {{ volunteerCounts.stable }} ·
        保 {{ volunteerCounts.safe }} · 垫 {{ volunteerCounts.pillow }}
      </span>
      <ASelect
        v-model:value="sortMode"
        :options="sortOptions"
        style="width: 150px"
        @change="applySort"
      />
      <AButton :loading="importing" @click="importAiDraft">导入 AI 初稿</AButton>
      <AButton @click="favoriteSelected">收藏选中行</AButton>
      <ATooltip :title="planId ? `更新已有方案 #${planId}` : '新建 CS 方案'">
        <AButton :loading="saving" type="primary" @click="savePlan">
          保存方案草稿
        </AButton>
      </ATooltip>
    </div>

    <div v-if="fetchError" class="rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-sm text-destructive">{{ fetchError }}</div>
    <div v-if="addHint" class="rounded-md border border-success/40 bg-success/10 px-2.5 py-1.5 text-sm text-success">{{ addHint }}</div>

    <!-- B 方案 FE-2：参考依据漂移提示（只在 drifted 时出现，未迁移方案不显示） -->
    <AAlert
      v-if="refDrifted"
      show-icon
      class="mb-3"
      type="warning"
      :message="'参考数据基于旧参数计算，可重算'"
    >
      <template #description>
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-xs">{{ refReasons.join('；') }}</span>
          <AButton
            type="link"
            size="small"
            :loading="refRecalculating"
            @click="onRecalcRef"
          >
            重算参考数据
          </AButton>
        </div>
      </template>
    </AAlert>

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
      :data-year="dataYear"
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
