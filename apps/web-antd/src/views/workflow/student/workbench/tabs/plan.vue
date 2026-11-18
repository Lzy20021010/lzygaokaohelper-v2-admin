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
} from '#/api/core_data/rank-recommend';
import type {
  AgentAction,
  AgentBand,
  AgentOrderBy,
  AgentRowSummary,
  AgentRowWhere,
} from '#/api/agent/command';
import type { Plan } from '#/api/workflow/plan';
import type { StudentProfile } from '#/api/workflow/student';

import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import {
  Alert as AAlert,
  Button as AButton,
  Modal,
  Textarea as ATextarea,
  Tooltip as ATooltip,
  message,
} from 'ant-design-vue';

import { runAgentCommand } from '#/api/agent/command';
import { generatePlan, getPlanConfig } from '#/api/ai_analysis/plan';
import { requestClient } from '#/api/request';
import { createPlan, deletePlan, getPlanDetail, patchPlan } from '#/api/workflow/plan';
import { nowLocal } from '#/utils/datetime';

import CandidateModal from '../components/candidate-modal.vue';
import DetailDrawer from '../components/detail-drawer.vue';
import GradientBar from '../components/gradient-bar.vue';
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
/** 志愿上限（按考试类型）：优先取后端 settings 下发值，取不到用本地兜底 */
const FALLBACK_SLOTS: Record<string, number> = { GK: 40, VE: 30 };
/** 后端下发值（按考试类型）；未取到为 null，全部走本地兜底 */
const cfgSlots = ref<null | Record<string, number>>(null);
/** FE-W19-3：上限改为派生值——profile 迟到（如 Tab 记忆直落方案页）时自动落对，无需重载 */
const maxVolunteers = computed(() => {
  const key = ((props.profile as any)?.exam_type as string) || 'GK';
  const v = cfgSlots.value?.[key];
  return typeof v === 'number' && v > 0 ? v : (FALLBACK_SLOTS[key] ?? 40);
});
const DRAFT_INTERVAL_MS = 10000;

const volunteers = ref<RankRecommendItem[]>([]);

const poolOpen = ref(false);
const drawerOpen = ref(false);
const drawerItem = ref<null | RankRecommendItem>(null);
const addHint = ref('');

// ===== W4 新增状态 =====
const planId = ref<null | number>(null);
/** AI 一键填报覆盖后置真：保存时整表替换原方案，不与旧行做字段合并 */
const aiOverwrite = ref(false);
const favorites = ref<RankRecommendItem[]>([]);
const selectedIdx = ref<null | number>(null);
const saving = ref(false);
// W15-4：AI 一键填报进行中
const aiGenerating = ref(false);

// ===== W14-4：全局指令 =====
const commandText = ref('');
const commandRunning = ref(false);
const commandReply = ref('');
/** 一条指令一帧；最多保留 10 帧，超出丢最旧（防内存膨胀） */
const snapshotStack = ref<RankRecommendItem[][]>([]);

function pushSnapshot() {
  snapshotStack.value.push(JSON.parse(JSON.stringify(volunteers.value)));
  if (snapshotStack.value.length > 10) snapshotStack.value.shift();
}

function undoCommand() {
  const prev = snapshotStack.value.pop();
  if (!prev) {
    message.info('没有可撤销的指令');
    return;
  }
  volunteers.value = prev;
  message.success('已撤销上一步指令');
}

// B 方案 FE-2：参考数据漂移状态
const refDrifted = ref(false);
const refReasons = ref<string[]>([]);
const refRecalculating = ref(false);
let draftTimer: null | ReturnType<typeof setInterval> = null;

// ===== A7-IMPL：已存方案管理 =====
const versionsOpen = ref(false);
const versionsPlan = ref<null | Plan>(null);
const finalingId = ref<null | number>(null);
const deletingId = ref<null | number>(null);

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

function prefillFrom(p: null | StudentProfile): RankRecommendFilters {
  const prefs = p?.preferences;
  const d = prefs?.dim_pref ?? {};
  const provinces = [
    ...new Set((prefs?.region_preference ?? []).map((r) => r.prv).filter(Boolean)),
  ] as string[];
  const cities = [
    ...new Set((prefs?.region_preference ?? []).map((r) => r.cty).filter(Boolean)),
  ] as string[];
  // 专业偏好 → 专业大类（多选：候选池按并集识别，同一考生多个大类都要带上）
  const cats = [
    ...new Set(
      (prefs?.major_preference ?? []).map((m) => m.cat).filter(Boolean),
    ),
  ] as string[];
  // 🔴 v3：school_category / special_req / other 是「仅参考」字段，**禁止**带进候选池
  return {
    candidate_category: d.candidate_categories?.length ? d.candidate_categories : undefined,
    city: cities.length > 0 ? cities : undefined,
    education_level: d.school_level?.length ? d.school_level : undefined,
    major_category: cats.length > 0 ? cats : undefined,
    region: provinces.length > 0 ? provinces : undefined,
    school_nature: d.school_nature?.length ? d.school_nature : undefined,
    tuition_max: d.tuition_max ?? undefined,
  };
}

const prefill = computed(() => prefillFrom(props.profile));
/** [4] VE 判定：profile 运行时携带 Student 字段（StudentProfile 类型未声明 exam_type，此处窄化读取） */
const isVeStudent = computed(() => (props.profile as any)?.exam_type === 'VE');
const favoriteKeys = computed(() =>
  favorites.value.map((f) => f.admission_data_id).filter((x) => x > 0),
);

function onPoolFavorite(item: RankRecommendItem) {
  if (favorites.value.some((f) => f.admission_data_id === item.admission_data_id)) {
    addHint.value = '该行已在收藏中';
    return;
  }
  favorites.value.push(item);
  addHint.value = `已收藏（现 ${favorites.value.length} 条）`;
}

/** 弹窗回传当年，供志愿表表头使用（band_counts 在页面上已无消费方，不解构，避免未使用变量） */
const poolDataYear = ref(new Date().getFullYear() - 1);
function onPoolLoaded(meta: { bandCounts?: any; dataYear: number }) {
  poolDataYear.value = meta.dataYear;
}
const dataYear = computed(() => poolDataYear.value);

/** 关闭候选池统一提交：按 admission_data_id 去重、上限按考试类型 */
function onPoolCommit(picked: RankRecommendItem[]) {
  if (picked.length === 0) return;
  let skippedDup = 0;
  for (const p of picked) {
    if (volunteers.value.some((v) => v.admission_data_id === p.admission_data_id)) {
      skippedDup++;
      continue;
    }
    if (volunteers.value.length >= maxVolunteers.value) {
      continue;
    }
    volunteers.value.push(p);
  }
  const parts = [`已填 ${volunteers.value.length}/${maxVolunteers.value}`];
  if (skippedDup > 0) parts.push(`跳过重复 ${skippedDup} 条`);
  addHint.value = parts.join('，');
}

/** 候选池里取消「已加」：按 admission_data_id 从志愿表移除 */
function onPoolRemove(keys: number[]) {
  if (keys.length === 0) return;
  const drop = new Set(keys);
  const before = volunteers.value.length;
  volunteers.value = volunteers.value.filter((v) => !drop.has(v.admission_data_id));
  const parts = [`已填 ${volunteers.value.length}/${maxVolunteers.value}`];
  if (before !== volunteers.value.length) parts.push(`移除 ${before - volunteers.value.length} 条`);
  addHint.value = parts.join('，');
  if (selectedIdx.value != null) selectedIdx.value = null;
}

function moveRow(index: number, delta: number) {
  const target = index + delta;
  if (target < 0 || target >= volunteers.value.length) return;
  const list = volunteers.value;
  [list[index], list[target]] = [list[target]!, list[index]!];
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
//       但本笔改动面仅 plan.vue + 收藏面板，S1 恰好 2 行，无法就地统一——已回执上报） =====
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
    // Q-32：以下 8 键过去不在白名单 ⇒ 落库即丢，保存后行详情整片变空
    education_level: item.university?.education_level ?? null,
    school_nature: item.university?.school_nature ?? null,
    province: item.university?.region ?? null,
    city: item.university?.city ?? null,
    major_direction: item.major?.direction ?? null,
    target_region: item.major?.target_region ?? null,
    candidate_type_display: item.major?.candidate_type_display ?? null,
    major_category: item.major?.major_category ?? null,
    // 三年走势（数组照原样落库；候选池行为 9 键、AI 行改造后为 5 键）
    history: Array.isArray(item.history) ? item.history : [],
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
    major: {
      name: (r.major_name as string) ?? undefined,
      direction: (r.major_direction as string) ?? null,
      target_region: (r.target_region as string) ?? null,
      candidate_type_display: (r.candidate_type_display as string) ?? undefined,
      major_category: (r.major_category as string) ?? null,
    },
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
    history: Array.isArray(r.history) ? r.history : [],
    university: {
      name: uniName ?? undefined,
      education_level: (r.education_level as string) ?? null,
      school_nature: (r.school_nature as string) ?? null,
      region: (r.province as string) ?? null,
      city: (r.city as string) ?? null,
    },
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
  loadVolunteerLimit();
});

/** 志愿上限配置：拉一次后端 settings 下发值；失败保持 null，全部走本地兜底 */
async function loadVolunteerLimit() {
  try {
    const cfg = await getPlanConfig();
    const slots = cfg?.volunteer_slots;
    if (slots && typeof slots === 'object') cfgSlots.value = slots;
  } catch {
    // 端点不可用/无权限：保持本地兜底，不阻塞方案编辑
  }
}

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
          // AI 覆盖＝整表替换；普通编辑仍按既有纪律合并旧行字段
          optimal_plan: aiOverwrite.value ? nextRows : mergeSavedRows(nextRows, current.content?.optimal_plan),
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
        name: `工作台方案 ${nowLocal()}`,
        type: 'CS',
      });
      planId.value = created?.id ?? null;
    }
    clearDraft(); // 🔴 保存成功清草稿
    draftDirty.value = false; // 🔴 待修：保存即落库，定时器不得再写回草稿
    message.success('方案草稿已保存');
    Modal.confirm({
      content: '方案草稿已保存。',
      okCancel: false,
      okText: '继续编辑',
      title: '保存成功',
    });
    emit('refresh');
  } catch {
    // 错误 toast 已由 request.ts 全局弹出；保留草稿供重试
  } finally {
    saving.value = false;
    // 🔴 统一在此复位：PATCH / create 抛错时也必须复位，否则下一次普通保存会误走「整表替换」
    aiOverwrite.value = false;
  }
}

// ===== AI 初稿导入（追加不覆盖，按 admission_major_id 去重；无该键的行按 院校|专业 兜底去重） =====
// 🔴 后端 `_get_gradient_chinese_label` 返回**双字**（冲刺／稳妥／保底）＋单字「垫」；
//    本表若只收单字，「冲刺／稳妥／保底」三条全部落空 ⇒ AI 一键填报导入时 band 存空串，
//    志愿表「档位」一栏恒「—」（VE 考生必现，GK 走 AI 一键填报同样中招）。
const BAND_BY_LABEL: Record<string, string> = {
  冲: 'rush',
  冲刺: 'rush',
  稳: 'stable',
  稳妥: 'stable',
  保: 'safe',
  保底: 'safe',
  垫: 'pillow',
};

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
    major: {
      name: majorName ?? undefined,
      direction: (r.major_direction as string) ?? null,
      target_region: (r.target_region as string) ?? null,
      candidate_type_display: (r.candidate_type_display as string) ?? undefined,
      major_category: (r.major_category as string) ?? null,
    },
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
    history: Array.isArray(r.history) ? r.history : [],
    university: {
      name: uniName ?? undefined,
      education_level: (r.education_level as string) ?? null,
      school_nature: (r.school_nature as string) ?? null,
      region: (r.province as string) ?? null,
      city: (r.city as string) ?? null,
    },
  } as RankRecommendItem;
}

// ===== W15-4：AI 一键填报（直连生成接口，结果直接导入编辑区，不落库） =====
async function aiOneClickFill() {
  if (aiGenerating.value) return;
  const doFill = async () => {
    aiGenerating.value = true;
    addHint.value = '';
    try {
      const r = await generatePlan({ student_id: props.studentId });
      const rows = (r?.data?.optimal_plan ?? []) as Record<string, unknown>[];
      if (rows.length === 0) {
        message.warning('AI 未生成任何志愿行');
        return;
      }
      volunteers.value = rows.slice(0, maxVolunteers.value).map((x, i) => aiRowToItem(x, i));
      // 覆盖后仍关联原方案：已有方案走 PATCH 回写（不新建）；新建态 planId 本就为 null，照旧 create
      snapshotStack.value = [];
      draftDirty.value = true;
      aiOverwrite.value = true;
      addHint.value =
        planId.value == null
          ? `AI 一键填报：已导入 ${volunteers.value.length} 行，保存后新建方案`
          : `AI 一键填报：已导入 ${volunteers.value.length} 行，保存后将覆盖方案 #${planId.value}`;
    } catch (e: any) {
      message.error(e?.message || 'AI 生成失败');
    } finally {
      aiGenerating.value = false;
    }
  };
  if (volunteers.value.length === 0) {
    await doFill();
    return;
  }
  Modal.confirm({
    cancelText: '取消',
    content:
      planId.value == null
        ? `AI 生成结果将覆盖当前编辑区（现有 ${volunteers.value.length} 行，未保存的修改会丢失），继续？`
        : `AI 生成结果将覆盖当前编辑区（现有 ${volunteers.value.length} 行，未保存的修改会丢失），并写入方案 #${planId.value}（不会新建方案）。继续？`,
    okText: '覆盖导入',
    onOk: doFill,
    title: 'AI 一键填报',
  });
}

/** 导入合并：按 admission_data_id 与「院校|专业」双键去重，上限按考试类型 */
function mergeImport(
  base: RankRecommendItem[],
  incoming: RankRecommendItem[],
): RankRecommendItem[] {
  const out = [...base];
  const idSet = new Set(out.map((v) => v.admission_data_id));
  const nameSet = new Set(out.map((v) => `${v.university?.name}|${v.major?.name}`));
  for (const item of incoming) {
    if (out.length >= maxVolunteers.value) break;
    const nameKey = `${item.university?.name}|${item.major?.name}`;
    if (idSet.has(item.admission_data_id) || nameSet.has(nameKey)) continue;
    idSet.add(item.admission_data_id);
    nameSet.add(nameKey);
    out.push(item);
  }
  return out;
}

const BAND_ORDER_MAP: Record<string, number> = {
  pillow: 3,
  rush: 0,
  safe: 2,
  stable: 1,
};

/** 学费取数：非数字/0/空 ⇒ null（"待定""免费"等文本一律视为未知，不参与数值比较） */
function feeOf(v: RankRecommendItem): null | number {
  const n = Number(String(v.latest?.tuition_fee ?? '').replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** 参考位次取数：ref_rank 是 number|null，缺失 ⇒ null */
function rankOf(v: RankRecommendItem): null | number {
  const n = Number(v.ref_rank);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * 「上一年录取数据」判空：最高/最低/平均/投档位次四列全空才算空。
 * 🔴 招生计划（planned_enrollment）不计入——它是独立列，不属于录取数据。
 */
function prevEmpty(v: RankRecommendItem): boolean {
  const py = v.prev_year;
  if (!py) return true;
  const has = [py.highest_score, py.lowest_score, py.average_score, py.admission_rank].some(
    (x) => x != null && String(x).trim() !== '',
  );
  return !has;
}

function hitKeywords(kws: string[] | undefined, text: string) {
  return !kws?.length || kws.some((k) => text.includes(k));
}

/**
 * 行条件匹配（BE-W17-3 where 闭集）。
 * 🔴 where 缺省 ⇒ 恒 true（remove_rows 允许无条件下全删，由后端语义决定）。
 * 🔴 数值条件遇缺失值 ⇒ false（保守：不误删、也不把待定行当符合条件的保留）。
 */
function matchWhere(v: RankRecommendItem, where?: AgentRowWhere): boolean {
  if (!where) return true;
  if (!hitKeywords(where.major_keywords, v.major?.name ?? '')) return false;
  if (!hitKeywords(where.university_keywords, v.university?.name ?? '')) return false;
  if (!hitKeywords(where.project_keywords, v.project_name ?? '')) return false;
  if (where.bands?.length) {
    if (!where.bands.includes((v.suggest_band ?? '') as AgentBand)) return false;
  }
  if (where.ids?.length && !where.ids.includes(v.admission_data_id)) return false;
  if (where.prev_data === 'missing' && !prevEmpty(v)) return false;
  if (where.prev_data === 'present' && prevEmpty(v)) return false;
  const fee = feeOf(v);
  const rank = rankOf(v);
  if (where.tuition_gte !== undefined && (fee === null || fee < where.tuition_gte)) {
    return false;
  }
  if (where.tuition_lte !== undefined && (fee === null || fee > where.tuition_lte)) {
    return false;
  }
  if (where.rank_gte !== undefined && (rank === null || rank < where.rank_gte)) {
    return false;
  }
  if (where.rank_lte !== undefined && (rank === null || rank > where.rank_lte)) {
    return false;
  }
  return true;
}

/** 排序（不改原数组）。缺失值排末尾：降序用 -1 兜底，升序用 Infinity 兜底。 */
function sortRows(list: RankRecommendItem[], orderBy: AgentOrderBy) {
  const arr = [...list];
  switch (orderBy) {
    case 'band': {
      return arr.sort(
        (a, b) =>
          (BAND_ORDER_MAP[a.suggest_band ?? ''] ?? 9) -
          (BAND_ORDER_MAP[b.suggest_band ?? ''] ?? 9),
      );
    }
    case 'rank_asc': {
      return arr.sort((a, b) => (rankOf(a) ?? Infinity) - (rankOf(b) ?? Infinity));
    }
    case 'rank_desc': {
      return arr.sort((a, b) => (rankOf(b) ?? -1) - (rankOf(a) ?? -1));
    }
    case 'tuition_asc': {
      return arr.sort((a, b) => (feeOf(a) ?? Infinity) - (feeOf(b) ?? Infinity));
    }
    case 'tuition_desc': {
      return arr.sort((a, b) => (feeOf(b) ?? -1) - (feeOf(a) ?? -1));
    }
  }
  return arr;
}

function textOf(v: RankRecommendItem, field?: string) {
  if (field === 'university_name') return v.university?.name ?? '';
  if (field === 'project_name') return v.project_name ?? '';
  return v.major?.name ?? '';
}

/** 把一条指令的全部动作按序应用到编辑区；任何一步抛错则整条回滚 */
function applyActions(actions: AgentAction[], importMode: 'append' | 'overwrite') {
  pushSnapshot();
  const unknown: string[] = [];
  try {
    for (const a of actions) {
      switch (a.op) {
        case 'clear_all': {
          volunteers.value = [];
          break;
        }
        case 'dedupe': {
          const seen = new Set<string>();
          volunteers.value = volunteers.value.filter((v) => {
            const key = `${v.university?.name ?? ''}|${v.major?.name ?? ''}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });
          break;
        }
        case 'filter_tuition': {
          const max = Number(a.max ?? 0);
          volunteers.value = volunteers.value.filter((v) => {
            const fee = feeOf(v);
            if (fee === null) return true; // 待定/免费等文本一律保留（与旧行为一致）
            return fee <= max;
          });
          break;
        }
        case 'import_plan': {
          const rows = (a.rows ?? []).map((r, i) => savedRowToItem(r, i));
          volunteers.value =
            importMode === 'overwrite'
              ? rows.slice(0, maxVolunteers.value)
              : mergeImport(volunteers.value, rows);
          break;
        }
        case 'keep_band': {
          const band = String(a.band ?? '');
          const keep = Number(a.count ?? 0);
          let seen = 0;
          volunteers.value = volunteers.value.filter((v) => {
            if (v.suggest_band !== band) return true;
            seen += 1;
            return seen <= keep;
          });
          break;
        }
        case 'keep_rows': {
          const limit = Number(a.limit ?? 0);
          const hits = volunteers.value.filter((v) => matchWhere(v, a.where));
          volunteers.value = limit > 0 ? hits.slice(0, limit) : hits;
          break;
        }
        case 'move_to': {
          const pos = Math.max(1, Math.min(maxVolunteers.value, Number(a.position ?? 1)));
          const hits = volunteers.value.filter((v) => matchWhere(v, a.where));
          if (hits.length === 0) break;
          const hitSet = new Set(hits);
          const rest = volunteers.value.filter((v) => !hitSet.has(v));
          const at = Math.min(pos - 1, rest.length);
          volunteers.value = [...rest.slice(0, at), ...hits, ...rest.slice(at)];
          break;
        }
        case 'move_top': {
          // where 形态（W17-3）与 keywords 形态（W14-4 规则层）都要支持
          const limit = Number(a.limit ?? 0);
          let hits: RankRecommendItem[];
          if (a.where) {
            hits = volunteers.value.filter((v) => matchWhere(v, a.where));
          } else {
            const keys = a.keywords ?? [];
            hits = volunteers.value.filter((v) =>
              keys.some((k) => textOf(v, a.field).includes(k)),
            );
          }
          if (limit > 0) hits = hits.slice(0, limit);
          if (hits.length === 0) break;
          const hitSet = new Set(hits);
          volunteers.value = [...hits, ...volunteers.value.filter((v) => !hitSet.has(v))];
          break;
        }
        case 'remove_rows': {
          // 🔴 空条件 ≡ 全表删除：后端已拦，前端再兜一层（防旧版后端/手写动作）
          if (!a.where || Object.keys(a.where).length === 0) break;
          let pool = volunteers.value.filter((v) => matchWhere(v, a.where));
          if (a.order_by) pool = sortRows(pool, a.order_by);
          const limit = Number(a.limit ?? 0);
          const victims = new Set(limit > 0 ? pool.slice(0, limit) : pool);
          if (victims.size === 0) break;
          volunteers.value = volunteers.value.filter((v) => !victims.has(v));
          break;
        }
        case 'sort_by_band': {
          volunteers.value = sortRows(volunteers.value, 'band');
          break;
        }
        case 'truncate': {
          const count = Math.max(0, Math.min(maxVolunteers.value, Number(a.count ?? 0)));
          volunteers.value = volunteers.value.slice(0, count);
          break;
        }
        default: {
          // 🔴 不再静默：闭集漂移必须可见
          unknown.push(String((a as { op?: unknown }).op ?? '未知'));
          break;
        }
      }
    }
    if (unknown.length > 0) {
      message.warning(`有 ${unknown.length} 个动作当前版本不支持：${unknown.join('、')}`);
    }
    addHint.value = `指令已应用（${actions.length - unknown.length} 个动作），满意后点「保存方案草稿」入库`;
  } catch (e: any) {
    const prev = snapshotStack.value.pop();
    if (prev) volunteers.value = prev;
    message.error(`指令应用失败，已回滚：${e?.message ?? ''}`);
  }
}

async function runCommand() {
  const text = commandText.value.trim();
  if (!text) {
    message.warning('请先输入指令');
    return;
  }
  if (commandRunning.value) return;
  commandRunning.value = true;
  commandReply.value = '';
  try {
    const rows: AgentRowSummary[] = volunteers.value.map((v) => ({
      admission_data_id: v.admission_data_id,
      admission_rank: v.ref_rank ?? null,
      band: v.suggest_band ?? '',
      has_prev: !prevEmpty(v),
      major_name: v.major?.name ?? '',
      project_name: v.project_name ?? '',
      tuition_fee: v.latest?.tuition_fee ?? null,
      university_name: v.university?.name ?? '',
    }));
    const r = await runAgentCommand({
      current_count: volunteers.value.length,
      data_year: dataYear.value || undefined,
      rows,
      student_id: props.studentId,
      text,
    });
    commandReply.value = r.reply;
    if (!r.actions || r.actions.length === 0) {
      message.info(r.reply);
      return;
    }
    const hasImport = r.actions.some((a) => a.op === 'import_plan');
    const hasClear = r.actions.some((a) => a.op === 'clear_all');
    if ((hasImport || hasClear) && r.need_confirm) {
      if (hasImport) {
        Modal.confirm({
          cancelText: '追加合并',
          content:
            (r.confirm_text || '当前编辑区非空，导入将覆盖。') +
            '（关闭此框＝追加合并，不丢现有行）',
          okText: '覆盖导入',
          onCancel: () => applyActions(r.actions, 'append'),
          onOk: () => applyActions(r.actions, 'overwrite'),
          title: '导入方式',
        });
      } else {
        Modal.confirm({
          cancelText: '取消',
          content: r.confirm_text || `当前编辑区已有 ${volunteers.value.length} 行，清空后无法从库中恢复。`,
          okText: '清空',
          // 🔴 取消必须什么都不做：沿用旧的 onCancel=append 语义会把"清空"点成"追加"
          onCancel: () => undefined,
          onOk: () => applyActions(r.actions, 'append'),
          title: '清空确认',
        });
      }
      return;
    }
    applyActions(r.actions, 'append');
  } catch (e: any) {
    message.error(e?.message || '指令执行失败');
  } finally {
    commandRunning.value = false;
  }
}

function applyExample(t: string) {
  commandText.value = t;
}

// ===== 收藏 =====
function removeFavorite(item: RankRecommendItem) {
  const idx = favorites.value.findIndex(
    (f) => f.admission_data_id === item.admission_data_id,
  );
  if (idx >= 0) favorites.value.splice(idx, 1);
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="rounded-lg border border-border bg-card p-6">
      <h2 class="mb-4 flex items-center text-base font-semibold">
        <Files :size="16" class="mr-2" />
        考生方案
      </h2>
      <PlanSavedTable
        :plans="plans"
        @versions="openVersions"
        @final="setFinal"
        @remove="removePlan"
        @edit="editPlan"
      />
    </div>
    <!-- W14-4：全局 RAG 指令（Agent 编排 · 批量操作） -->
    <div class="rounded-lg border border-primary/40 bg-card p-5">
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 class="flex items-center text-base font-semibold">全局 RAG 指令</h2>
        <span class="text-xs text-muted-foreground">Agent 编排 · 批量操作</span>
      </div>

      <ATextarea
        v-model:value="commandText"
        :maxlength="1000"
        :rows="2"
        placeholder="例：把工作台-ID:6-1027-1502 导入进来，然后把计算机类相关专业上移到前 6 个志愿，保底保留 2 个"
      />

      <div class="mt-2 flex flex-wrap items-center gap-2">
        <span class="flex flex-wrap gap-1">
          <AButton size="small" @click="applyExample('按梯度重排')">示例：按梯度重排</AButton>
          <AButton size="small" @click="applyExample('剔除学费超限')">
            示例：剔除学费超限
          </AButton>
          <AButton size="small" @click="applyExample('把最近一次方案导入进来')">
            示例：导入最近一次方案
          </AButton>
        </span>
        <span class="ml-auto flex gap-2">
          <AButton :disabled="snapshotStack.length === 0" @click="undoCommand">
            ↶ 撤销上一步
          </AButton>
          <AButton :loading="commandRunning" type="primary" @click="runCommand">
            执行指令
          </AButton>
        </span>
      </div>

      <div
        v-if="commandReply"
        class="mt-2 rounded border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs text-muted-foreground"
      >
        {{ commandReply }}
      </div>
    </div>
    <div class="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-5 py-3">
      <span class="flex gap-1">
        <AButton type="primary">专科批</AButton>
      </span>
      <span class="font-semibold">已填 {{ volunteers.length }}/{{ maxVolunteers }}</span>
      <span class="text-sm text-muted-foreground">
        冲 {{ volunteerCounts.rush }} · 稳 {{ volunteerCounts.stable }} ·
        保 {{ volunteerCounts.safe }} · 垫 {{ volunteerCounts.pillow }}
      </span>
      <span v-if="addHint" class="text-sm text-muted-foreground">{{ addHint }}</span>
      <span class="ml-auto flex flex-wrap items-center gap-2">
        <AButton danger type="primary" :loading="aiGenerating" @click="aiOneClickFill">AI 一键填报</AButton>
        <AButton class="!border-success !bg-success !text-white" @click="poolOpen = true">
          从候选池添加
        </AButton>
        <ATooltip :title="planId ? `更新已有方案 #${planId}` : '新建 CS 方案'">
          <AButton :loading="saving" type="primary" @click="savePlan">
            保存方案草稿
          </AButton>
        </ATooltip>
      </span>
    </div>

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

    <GradientBar :counts="volunteerCounts" :limit="maxVolunteers" />

    <VolunteerTable
      :data-year="dataYear"
      :exam-type="isVeStudent ? 'VE' : ''"
      :items="volunteers"
      @detail="openDetail"
      @move="moveRow"
      @remove="removeRow"
    />

    <CandidateModal
      v-model:open="poolOpen"
      :favorite-keys="favoriteKeys"
      :favorites="favorites"
      :max-count="maxVolunteers"
      :picked-keys="volunteers.map((v) => v.admission_data_id)"
      :prefill="prefill"
      :student-id="studentId"
      @commit="onPoolCommit"
      @favorite="onPoolFavorite"
      @loaded="onPoolLoaded"
      @remove="onPoolRemove"
      @remove-favorite="removeFavorite"
    />

    <DetailDrawer v-model:open="drawerOpen" :is-ve="isVeStudent" :item="drawerItem" />

    <PlanVersionsModal
      v-model:open="versionsOpen"
      :plan="versionsPlan"
      @rolled-back="() => emit('refresh')"
    />
  </div>
</template>
