<script setup lang="ts">
/**
 * FE-W2 + FE-W12 · 需求 Tab：按档案页版式重做
 * - 保留需求分析、自动回写、inline 重试、专业/地域偏好编辑、分数/特殊/约束条件
 * - 补 profile 独有的「咨询备注」与「AI地理推荐」
 * - 版式：useVbenForm 表单 + ATag 只读区 + @vben/icons 图标 + getEnumLabel 转中文
 * - 壳已并发加载 profile，走 props.profile，不重复调 getStudentProfile
 * - demandAnalysis 内部已显式传 { timeout }（LLM 接口必须显式超时），禁止改 api 层与全局默认
 */
import type {
  DemandAnalysisResult,
  MajorPreference,
  RegionPreference,
} from '#/api/ai_analysis/demand';
import type { StudentProfile } from '#/api/workflow/student';
import type { FilterOptions } from '#/api/core_data/filter-options';
import type { PreferenceOptions } from '#/api/core_data/preference';
import { getFilterOptions } from '#/api/core_data/filter-options';
import { getPreferenceOptions } from '#/api/core_data/preference';

import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';

import { onBeforeRouteLeave } from 'vue-router';

import {
  Button as AButton,
  Empty as AEmpty,
  InputNumber as AInputNumber,
  Modal,
  Select as ASelect,
  Tag as ATag,
  message,
} from 'ant-design-vue';

import { CircleHelp, Search, Sun } from '@vben/icons';

import { useVbenForm } from '#/adapter/form';
import { demandAnalysis } from '#/api/ai_analysis/demand';
import {
  CAREER_GOAL_OPTIONS,
  saveStudentProfile,
  SCHOOL_CATEGORY_OPTIONS,
} from '#/api/workflow/student';

const props = defineProps<{ profile: null | StudentProfile; studentId: number }>();

const emit = defineEmits<{
  (e: 'update:profile', p: StudentProfile): void;
  (e: 'update:dirty', n: number): void;
}>();

const year = ref<number | undefined>();
const analyzing = ref(false);
const saving = ref(false);
/** 上方「候选维度偏好」保存按钮独立状态：行级即时保存不点亮、不转圈 */
const dimSaving = ref(false);
// 行级保存队列：并发时用 pending 标记补发，禁止静默丢弃（W17-3 修）
let persistPending = false;
let persistRunning = false;
const result = ref<null | DemandAnalysisResult>(null);
const resultError = ref<null | { message: string; status?: number }>(null);
// 回写失败必须可见：分析成功 ≠ 整体成功（inline 持久提示 + 可重试保存）
const writeBackFailed = ref(false);
/** Q-12：分析返回的语义矛盾提示（只提示不阻断；后端可能不返回 ⇒ 兜底空数组） */
const conflicts = ref<Array<{ code?: string; level?: string; message?: string }>>([]);

// 人工修正的可编辑副本（专业优先级 / 地域增删）
type MajorRow = MajorPreference & { _base?: any; editing?: boolean; isDraft?: boolean };
/** 地域行同样带行级编辑标记：多行可并行编辑，不再共用一个全局索引（FE-W20-3） */
type RegionRow = RegionPreference & { _base?: any; editing?: boolean; isDraft?: boolean };
const majors = ref<MajorRow[]>([]);
const regions = ref<RegionRow[]>([]);
// ===== W16：候选维度偏好 v3（8 键，与后端 DimPrefSerializer 一一对应）=====
interface DimPref {
  candidate_categories: string[];
  /** 职业目标（报告口径参考，可多选） */
  career_goal: string[];
  other: string[];
  school_category: string[];
  school_level: string[];
  school_nature: string[];
  special_req: string[];
  tuition_max: null | number;
}

// UAT-R6[(一)]：特殊要求七码（PU/LF/NH 已由办学性质/学费上限/地域偏好承载，前端不再展示）
// BE-W18：PR(体面) 已换码 DC —— PR 在 school_nature 是「民办」、在地域 lvl 是「仅省份」，
//    多字段重码极易串味，故本字段改用 DC(decent)。历史档案由后端迁移命令统一改码。
const SPECIAL_REQ_TEXT: Record<string, string> = {
  PA: '包分配', HE: '好就业', HS: '工资高', ST: '稳定', DC: '体面',
  MI: '当兵', LI: '考编',
};

/**
 * 后端码集里前端不展示的码（UAT-R6：PU/LF/NH 已由办学性质/学费上限/地域偏好承载）。
 * 注：LF/NH 已由 BE-W17-4 裁掉并迁移存量；PU 已由 BE-W18 归位 school_nature。
 *    ⇒ 新数据通常不再产生被抑制的码，本兜底仅用于尚未迁移的历史档案。
 * 🔴 禁止静默丢弃：LF『学费低』在 tuition_max 为空时无其它控件承载（id18 即此情形），
 *    洗掉会永久丢失该信号 ⇒ 回填时抽出暂存，保存时原样带回。
 */
const suppressedSpecial = ref<string[]>([]);

const dimPref = ref<DimPref>(blankDim());
const baseline = ref('');
const formTick = ref(0); // 表单值非响应式，靠它触发 dirtyCount 重算
/** W14-7：表单值同步镜像。formApi.getValues() 是 async，snapshot() 取到的是 Promise，必须靠这里兜住 */
const lastForm = ref<Record<string, any>>({});

// 值域一律来自后端（GET /core_data/api/filter-options/），禁前端硬编码码值。
// 失败静默：下拉退化为空态，不阻断 Tab（与 prefOptions 同一策略）。
const filterOptions = ref<FilterOptions | null>(null);
void getFilterOptions().then((o) => (filterOptions.value = o)).catch(() => {});

// 办学性质码值来自 University.SCHOOL_NATURE_CHOICES
const SCHOOL_NATURE_OPTIONS = computed(() => filterOptions.value?.school_natures ?? []);
// 办学层次码值来自 University.EDUCATION_LEVEL_CHOICES（UG/JC）
const SCHOOL_LEVEL_OPTIONS = computed(() => filterOptions.value?.levels ?? []);
// 招生类别：由 project_name 括号后缀派生，6 类与后端 BE-W14-3 口径一致（禁增删）
const CANDIDATE_CATEGORY_OPTIONS = computed(() =>
  (filterOptions.value?.candidate_categories ?? []).map((x) => ({ label: x, value: x })),
);
// 分析请求固定批次码：按 BE-W16-1 §4.6，当前只开放专科批（BATCH_UG_ENABLED=False），非 ZK 会 400
const BATCH_CODE = 'ZK';

/** 职业目标读兼容：旧档案是单值字符串（或 null），新契约是数组；写一律数组 */
function asCareerList(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string');
  return typeof v === 'string' && v ? [v] : [];
}

/** 办学层次读兼容：旧档案是字符串 'JC'，新契约为数组；非法码丢弃 */
function asLevelList(v: unknown): string[] {
  const src = Array.isArray(v) ? v : typeof v === 'string' && v ? [v] : [];
  return src.filter((x): x is string => x === 'UG' || x === 'JC');
}

function blankDim(): DimPref {
  return {
    candidate_categories: [],
    career_goal: [],
    other: [],
    school_category: [],
    school_level: [],
    school_nature: [],
    special_req: [],
    tuition_max: null,
  };
}

/** 编辑态标记不参与脏判定：进出编辑态不算改动，只有内容变化才算（FE-W20-3） */
function stripEditing<T extends { editing?: boolean; isDraft?: boolean }>(
  list: T[],
): Array<Omit<T, 'editing' | 'isDraft'>> {
  return list.map((row) => {
    const copy: any = { ...row };
    delete copy.editing;
    delete copy.isDraft;
    delete copy._base;
    return copy;
  });
}
/**
 * 专业偏好父子归一：已选某大类时，其下的小类／专业不再单独列出。
 * 只按 lvl='CA' 与 cat 精确判定，幂等；不重排优先级、不动其它字段。
 */
function absorbChildMajors<
  T extends { cat?: string; lvl?: string; name?: string },
>(rows: T[]): T[] {
  const parents = new Set(
    rows
      .filter((r) => r.lvl === 'CA')
      .flatMap((r) => [String(r.name ?? '').trim(), String(r.cat ?? '').trim()])
      .filter(Boolean),
  );
  if (parents.size === 0) return rows;
  return rows.filter(
    (r) =>
      !(r.lvl === 'SC' || r.lvl === 'EX') ||
      !parents.has(String(r.cat ?? '').trim()),
  );
}

/**
 * Q-09：整份 PUT 会带走数组里所有行的当前值 —— 用户在 A 行改了大类却没点确定，
 *      点 B 行「确定」时 A 行的半成品会被静默写库。故提交一律取「进入编辑态时的快照」。
 */
function committed<T extends { _base?: any; editing?: boolean }>(row: T): any {
  return row.editing && row._base ? row._base : row;
}

function snapshot(): string {
  const v = lastForm.value;
  return JSON.stringify({
    dim: dimPref.value,
    majors: stripEditing(majors.value),
    notes: v.notes ?? '',
    raw: v.raw_demand ?? '',
    regions: stripEditing(regions.value),
  });
}

function captureBaseline() {
  baseline.value = snapshot();
}

const dirtyCount = computed(() => {
  void formTick.value; // 依赖占位：表单值变化时 handleValuesChange 会 +1
  if (!baseline.value) return 0;
  try {
    const a = JSON.parse(baseline.value);
    const b = JSON.parse(snapshot());
    let n = 0;
    if (a.raw !== b.raw) n += 1;
    if (a.notes !== b.notes) n += 1;
    if (JSON.stringify(a.dim) !== JSON.stringify(b.dim)) n += 1;
    if (JSON.stringify(a.majors) !== JSON.stringify(b.majors)) n += 1;
    if (JSON.stringify(a.regions) !== JSON.stringify(b.regions)) n += 1;
    return n;
  } catch {
    return 0;
  }
});

/**
 * 上方「候选维度偏好」保存按钮只按本区（原始需求／咨询备注／候选维度）判脏。
 * 专业／地域偏好行级操作有自己的即时保存，不再点亮本按钮；
 * 全页 dirtyCount 保留给 Tab 切换拦截，口径不放宽。
 */
const formDirty = computed(() => {
  void formTick.value;
  if (!baseline.value) return 0;
  try {
    const a = JSON.parse(baseline.value);
    const b = JSON.parse(snapshot());
    let n = 0;
    if (a.raw !== b.raw) n += 1;
    if (a.notes !== b.notes) n += 1;
    if (JSON.stringify(a.dim) !== JSON.stringify(b.dim)) n += 1;
    return n;
  } catch {
    return 0;
  }
});

// W14-7：把未保存改动数上报给壳，供 Tab 切换拦截
watch(
  () => dirtyCount.value,
  (n) => emit('update:dirty', n),
  { immediate: true },
);

// UAT-R3[一4]：偏好选项（专业名/省份/城市），一次拉取、失败静默（下拉退化为空态，不阻断 Tab）
const prefOptions = ref<PreferenceOptions>({ majors: [], major_tree: [], major_tree_full: [], provinces: [], cities_by_province: {} });
void getPreferenceOptions().then((o) => (prefOptions.value = o)).catch(() => {});

const provinceOptions = computed(() =>
  prefOptions.value.provinces.map((n) => ({ label: n, value: n })),
);
function cityOptions(prv: string) {
  return (prefOptions.value.cities_by_province[prv] ?? []).map((n) => ({ label: n, value: n }));
}
function filterOption(input: string, option: any) {
  return String(option?.label ?? '').toLowerCase().includes(input.toLowerCase());
}
// 缩略词→中文（v3：lvl 只有三档，CA 大类 / SC 小类 / EX 专业）
const MAJOR_LVL_TEXT: Record<string, string> = { CA: '大类', EX: '专业', SC: '小类' };
function majorLvlText(lvl?: string) {
  return lvl ? (MAJOR_LVL_TEXT[lvl] ?? lvl) : '手动录入';
}

let historyInitialized = false;

const [DemandForm, formApi] = useVbenForm({
  handleSubmit: saveManualEdits,
  handleValuesChange: (values: Record<string, any>) => {
    lastForm.value = values ?? {};
    formTick.value += 1;
  },
  layout: 'horizontal',
  commonConfig: {
    componentProps: {
      class: 'w-full',
    },
  },
  schema: [
    {
      component: 'Textarea',
      formItemClass: 'col-span-full',
      componentProps: {
        placeholder:
          '请输入考生的原始咨询需求（如：我是2025年考生，想报计算机专业，希望在杭州就业，学费低一些）',
        maxlength: 2000,
        showCount: true,
        autoSize: { minRows: 10, maxRows: 20 },
        allowClear: true,
        onPaste: (e: ClipboardEvent) => {
          e.preventDefault();
          const t = e.clipboardData?.getData('text/plain') || '';
          document.execCommand('insertText', false, t);
        },
      },
      fieldName: 'raw_demand',
      label: '原始需求',
      help: '这是考生提出的原始需求文本，将用于后续的AI智能分析',
    },
    {
      component: 'Textarea',
      formItemClass: 'col-span-full',
      componentProps: {
        placeholder:
          '请输入咨询备注（如：考生特别关注就业前景、家庭经济情况、需要后续跟进等）',
        maxlength: 1000,
        showCount: true,
        autoSize: { minRows: 4, maxRows: 8 },
        allowClear: true,
        onPaste: (e: ClipboardEvent) => {
          e.preventDefault();
          const t = e.clipboardData?.getData('text/plain') || '';
          document.execCommand('insertText', false, t);
        },
      },
      fieldName: 'notes',
      label: '咨询备注',
      help: '咨询师记录的额外备注信息，用于补充说明考生的特殊情况或注意事项（选填）',
    },
  ],
  wrapperClass: 'grid-cols-1',
});

/**
 * 壳里已载入 profile 时自动预填（只填一次，不覆盖正在编辑的内容）。
 * 🔴 W14-7 修：本组件是 ATabPane 懒渲染 ⇒ 挂载时 profile 已就绪，
 *    setup 期写入会早于表单 mount；改为挂载后 await 写入。
 * 🔴 filterFields 传 false：绕过 setValues 的字段合并（合并会用 form.values 覆盖同名键）。
 */
/**
 * Q-10：dim_pref 归一回灌。applyProfile（回显档案）与 startAnalysis（写入分析结果）必须共用本函数——
 *      两处各写一套口径就会像这次一样分叉：分析结果被回显口径的旧值顶掉，5 个字段静默丢失。
 * 入参允许 undefined / null（老档案可能没有 dim_pref）。
 */
function applyDimPref(d: null | undefined | Record<string, any>) {
  const rawSpecial = [...(d?.special_req ?? [])];
  suppressedSpecial.value = rawSpecial.filter((c) => !(c in SPECIAL_REQ_TEXT));
  dimPref.value = {
    candidate_categories: [...(d?.candidate_categories ?? [])],
    career_goal: asCareerList(d?.career_goal),
    other: [...(d?.other ?? [])],
    school_category: [...(d?.school_category ?? [])],
    // 🔴 回填库值（BE-W17-5 起为数组）：'不默认专科' 指『无值时不臆造』，不是『有值也不显示』。
    //    读兼容旧字符串，写恒为数组。
    school_level: asLevelList(d?.school_level),
    school_nature: [...(d?.school_nature ?? [])],
    special_req: rawSpecial.filter((c) => c in SPECIAL_REQ_TEXT),
    tuition_max: d?.tuition_max ?? null,
  };
}

async function applyProfile(p: null | StudentProfile, force = false) {
  if (!p) return;
  if (historyInitialized && !force) return;
  historyInitialized = true;
  const payload = {
    raw_demand: p.raw_demand ?? '',
    notes: p.notes ?? '',
  };
  await formApi.setValues(payload, false);
  lastForm.value = { ...lastForm.value, ...payload };
  if (p.preferences?.metadata?.admission_year) {
    year.value = p.preferences.metadata.admission_year;
  }
  majors.value = absorbChildMajors(
    (p.preferences?.major_preference ?? []).map((x) => ({ ...x })),
  );
  regions.value = (p.preferences?.region_preference ?? []).map((x) => ({
    cty: x.cty ?? null,
    lvl: x.lvl ?? '',
    pri: x.pri ?? 0,
    prv: x.prv ?? '',
    rsn: x.rsn ?? '',
  }));
  applyDimPref(p.preferences?.dim_pref);
  captureBaseline();
}

onMounted(() => {
  void nextTick().then(() => applyProfile(props.profile));
});

watch(
  () => props.profile,
  (p) => {
    void nextTick().then(() => applyProfile(p));
  },
);

function dash(v: unknown): string {
  return v == null || v === '' ? '—' : String(v);
}

const prefs = computed<any>(() => result.value ?? props.profile?.preferences ?? {});

const specialReqOptions = computed(() =>
  Object.entries(SPECIAL_REQ_TEXT).map(([value, label]) => ({ label, value })),
);

/** 「其他」为 tags 自由输入，不提供候选；历史未知码由 suppressedSpecial 兜住，禁作为候选回流 */
const OTHER_OPTIONS: Array<{ label: string; value: string }> = [];

/** 候选维度偏好是否被填过（任一非空即算）——用于「执行 AI 分析」前的覆盖确认 */
function hasManualDim(): boolean {
  const d = dimPref.value;
  return (
    (d.candidate_categories?.length ?? 0) > 0 ||
    (d.school_category?.length ?? 0) > 0 ||
    (d.school_nature?.length ?? 0) > 0 ||
    (d.special_req?.length ?? 0) > 0 ||
    (d.other?.length ?? 0) > 0 ||
    d.tuition_max != null ||
    (d.career_goal?.length ?? 0) > 0 ||
    (d.school_level?.length ?? 0) > 0
  );
}

/** 状态行四态：尚未分析 / AI 分析中… / 完成（时间·模型·耗时）/ 回写失败 */
function clockOf(iso?: string): string {
  const m = /T(\d{2}:\d{2})/.exec(String(iso ?? ''));
  return m ? m[1]! : '—';
}
const dimStatusText = computed(() => {
  if (analyzing.value) return 'AI 分析中…';
  if (writeBackFailed.value) return '分析完成但回写失败，请重试';
  const meta: any = result.value?.metadata ?? props.profile?.preferences?.metadata;
  if (!meta?.time) return '尚未分析';
  const parts = [`${result.value ? 'AI 分析完成' : '上次分析'} · ${clockOf(meta.time)}`];
  if (meta.model) parts.push(String(meta.model));
  if (typeof result.value?.duration === 'number') {
    parts.push(`${result.value.duration.toFixed(1)}s`);
  }
  return parts.join(' · ');
});
const geoCities = computed<string[]>(() => props.profile?.geo_recommendations?.cities ?? []);
const geoReason = computed<string>(() => props.profile?.geo_recommendations?.reason ?? '');

const hasResult = computed(
  () =>
    result.value !== null ||
    majors.value.length > 0 ||
    regions.value.length > 0 ||
    hasManualDim(),
);

function extract400Message(e: any): string {
  if (e?.errors && typeof e.errors === 'object') {
    const first = Object.values(e.errors)[0];
    if (Array.isArray(first) && first.length > 0) return String(first[0]);
  }
  return String(e?.message ?? '');
}

/** 合并式回写：existing 全量保留，覆盖 raw_demand、notes 与 preferences；不得丢 geo_recommendations */
async function persistProfile(preferences: StudentProfile['preferences']) {
  const values = await formApi.getValues();
  const merged: StudentProfile = {
    ...(props.profile ?? {}),
    preferences,
    raw_demand: values.raw_demand ?? '',
    notes: values.notes ?? '',
  };
  const hasExisting = props.profile !== null; // 复用壳的 getStudentProfile 结果，不重复请求
  const saved = await saveStudentProfile(props.studentId, merged, hasExisting);
  emit('update:profile', saved ?? merged);
  // W15-3：以库值为准强制回显（并复位编辑态），确保「保存即所见」
  await applyProfile(saved ?? merged, true);
}

/**
 * 行级操作专用：只整份 PUT 并回写父组件，**不复位本地数组**。
 * 🔴 与 persistProfile 的唯一差别就是不调 applyProfile —— 因为 applyProfile 会用库值
 *    重置 majors/regions，队列补发时会把用户等待期间继续点击造成的改动冲掉。
 */
async function saveProfileSilently(preferences: StudentProfile['preferences']) {
  const values = await formApi.getValues();
  const merged: StudentProfile = {
    ...(props.profile ?? {}),
    preferences,
    raw_demand: values.raw_demand ?? '',
    notes: values.notes ?? '',
  };
  const hasExisting = props.profile !== null;
  const saved = await saveStudentProfile(props.studentId, merged, hasExisting);
  const result0 = (saved ?? merged) as StudentProfile;
  emit('update:profile', result0);
  return result0;
}

/**
 * 🔴 v3 契约：只提交 4 个顶层键。
 *    禁止 `...base` 整包展开——分析响应里的 dropped / catalog_unverified /
 *    strategy / duration 不是 preferences 字段，展开会把它们写进档案。
 */
function buildPreferences(): StudentProfile['preferences'] {
  const base: any = result.value ?? props.profile?.preferences ?? {};
  // 🔴 只落库「已确认」的行：editing 行是还没点确定的草稿，不得被整份 PUT 顺手带走；
  //    同名专业 / 同省份+城市 的地域各保留首条，堵住重复录入（FE-W20-3）
  const seenMajor = new Set<string>();
  const majorList = majors.value
    .map((m) => committed(m))
    .filter((m) => !m.isDraft && String(m.name ?? '').trim())
    .filter((m) => {
      const key = String(m.name).trim();
      if (seenMajor.has(key)) return false;
      seenMajor.add(key);
      return true;
    })
    .map((m) => ({
      name: String(m.name).trim(),
      cat: m.cat ?? '',
      conf: m.conf,
      lvl: m.lvl ?? '',
      pri: m.pri,
      sub: m.sub ?? '',
    }));
  const seenRegion = new Set<string>();
  const regionList = regions.value
    .map((r) => committed(r))
    .filter((r) => !r.isDraft && String(r.prv ?? '').trim())
    .filter((r) => {
      const key = `${String(r.prv).trim()}|${String(r.cty ?? '').trim()}`;
      if (seenRegion.has(key)) return false;
      seenRegion.add(key);
      return true;
    })
    .map((r) => ({
      cty: r.cty ?? null,
      lvl: r.cty ? 'CI' : 'PV',
      pri: r.pri,
      prv: String(r.prv).trim(),
      rsn: r.rsn ?? '',
    }));
  return {
    major_preference: absorbChildMajors(majorList),
    region_preference: regionList,
    dim_pref: {
      ...dimPref.value,
      // 隐藏码回带：可选码在前、暂存码在后（属预期归一，下游 QwenAnalyzer 只做 join，不依赖顺序）
      special_req: [...dimPref.value.special_req, ...suppressedSpecial.value],
    },
    metadata: base.metadata ?? {},
  };
}

function confirmOverwriteDim(): Promise<boolean> {
  return new Promise((resolve) => {
    Modal.confirm({
      cancelText: '取消',
      content:
        '执行 AI 分析会以本次分析结果整体替换「候选维度偏好」的当前内容（专业偏好与地域偏好也会按分析结果重建），手工填写的内容将丢失。是否继续？',
      okText: '继续分析',
      onCancel: () => resolve(false),
      onOk: () => resolve(true),
      title: '将覆盖当前候选维度偏好',
    });
  });
}

async function startAnalysis() {
  resultError.value = null;
  writeBackFailed.value = false;
  conflicts.value = [];
  await formApi.validate();
  const values = await formApi.getValues();
  const t = String(values.raw_demand ?? '').trim();
  if (t.length < 5) {
    message.warning('需求文本至少 5 个字符');
    return;
  }
  // [5]：分析结果整体覆盖候选维度偏好，手工填过就先确认
  if (hasManualDim() && !(await confirmOverwriteDim())) return;
  analyzing.value = true;
  try {
    const r = await demandAnalysis({
      admission_year: year.value,
      batch: BATCH_CODE,
      student_id: props.studentId,
      text: t,
      force: true,
    });
    result.value = r;
    // 🔴 Q-10：分析结果是八键全量，必须落进 dimPref，否则 buildPreferences 会用旧档案值顶掉它
    applyDimPref(r.dim_pref);
    // Q-12：语义矛盾提示（只提示不阻断）
    conflicts.value = Array.isArray(r.conflicts) ? r.conflicts : [];
    majors.value = absorbChildMajors(
      (r.major_preference ?? []).map((x) => ({ ...x })),
    );
    regions.value = (r.region_preference ?? []).map((x) => ({
      ...x,
      cty: x.cty ?? null,
      prv: x.prv ?? '',
    }));
    // 🔴 分析成功后自动回写（打通「分析结果不进档案」断链）
    await persistProfile(buildPreferences());
    captureBaseline();
  } catch (e: any) {
    if (result.value) {
      // 分析已成功、仅回写失败：不得当成整体成功
      writeBackFailed.value = true;
    } else {
      const status: number | undefined = e?.__httpStatus;
      resultError.value = {
        message: status === 400 ? extract400Message(e) : String(e?.message ?? e ?? ''),
        status,
      };
    }
  } finally {
    analyzing.value = false;
  }
}

async function saveManualEdits() {
  if (persistRunning) {
    message.warning('行级修改正在保存，请稍候再试');
    return;
  }
  saving.value = true;
  dimSaving.value = true;
  writeBackFailed.value = false;
  try {
    await formApi.validate();
    // W15-3：编辑中的行先自动确认粒度；仍未选出名称 ⇒ 阻止保存
    // FE-W20-3：这里只做本地兜底，不逐行调 confirmMajor —— 那会让每行各发一次 PUT + 回显，互相打架
    majors.value.forEach((m) => {
      if (!m.editing) return;
      if (!String(m.name ?? '').trim()) m.name = m.sub || m.cat || '';
      if (String(m.name ?? '').trim()) {
        m.editing = false;
        m.isDraft = false;
        delete m._base;
      }
    });
    regions.value.forEach((r) => {
      if (r.editing && String(r.prv ?? '').trim()) {
        r.editing = false;
        r.isDraft = false;
        delete r._base;
      }
    });
    if (majors.value.some((m) => !String(m.name ?? '').trim())) {
      message.warning('存在未选定大类/专业的行，请完成选择或删除该行');
      return;
    }
    // W14-7：raw_demand 后端 allow_blank=False，空值必 400；前端先拦，避免落到「档案回写失败」
    if (!String(lastForm.value.raw_demand ?? '').trim()) {
      message.warning('原始需求不能为空');
      return;
    }
    await persistProfile(buildPreferences());
    captureBaseline();
    message.success('已保存到考生档案');
  } catch {
    // 全局 message.error 已由 request.ts 弹出，此处只做 inline 状态
    writeBackFailed.value = true;
  } finally {
    saving.value = false;
    dimSaving.value = false;
  }
}

/**
 * 行级操作（删 / 上 / 下 / 确定）后的即时持久化。
 * 与 saveManualEdits 的区别：不做全表单 validate、不校验专业行完整性、不弹成功 toast，
 * 只把当前 preferences 整份 PUT（与手册"逐条保存仍是整份 PUT"口径一致）。
 *
 * 🔴 W17-3 修：原实现首行 `if (saving) return;` 会静默丢弃并发操作 —— 连点「↑」时
 *    第二次不写库，界面已变而库里未变，刷新回弹。改为「pending 标记 + 排空后统一回显」：
 *    · 在途时只置 pending，不丢操作；
 *    · 每轮循环都重新 buildPreferences()（取最新数组），等价于"最后一次操作生效"；
 *    · 队列排空后才 applyProfile 一次，避免中途回显把后续改动冲掉。
 */
async function persistRows() {
  if (!String(lastForm.value.raw_demand ?? '').trim()) {
    message.warning('原始需求不能为空，无法保存');
    return;
  }
  // 被 saveManualEdits 占用（同一 PUT 通道）：不并发，明确提示而非静默
  if (saving.value && !persistRunning) {
    message.warning('正在保存，请稍候再操作');
    return;
  }
  persistPending = true;
  if (persistRunning) return;
  persistRunning = true;
  saving.value = true;
  writeBackFailed.value = false;
  let lastSaved: null | StudentProfile = null;
  try {
    while (persistPending) {
      persistPending = false;
      lastSaved = await saveProfileSilently(buildPreferences());
    }
    if (lastSaved) {
      // 草稿行不进 PUT（见 buildPreferences），但 applyProfile 会用库值整体覆盖数组 ⇒
      // 回显前再摘一次（await 期间用户可能又新增），回显后原样追加回去，避免「存一行、其余凭空消失」
      const keepMajors = majors.value.filter((m) => m.isDraft);
      const keepRegions = regions.value.filter((r) => r.isDraft);
      await applyProfile(lastSaved, true);
      if (keepMajors.length > 0) majors.value = [...majors.value, ...keepMajors];
      if (keepRegions.length > 0) regions.value = [...regions.value, ...keepRegions];
      // 基线已由 applyProfile 以库值捕获；草稿行留在数组里 ⇒ dirty 继续为真，不会被误判成已保存
    } else {
      captureBaseline();
    }
  } catch {
    writeBackFailed.value = true;
    persistPending = false;
  } finally {
    persistRunning = false;
    saving.value = false;
  }
  // 🔴 排空回显（applyProfile 是异步）期间若又有点击，pending 会残留而无人消费 ⇒ 交回队列重跑。
  //    锁已释放，重跑不会自锁；catch 分支已把 pending 清零，失败路径不会无限重试。
  if (persistPending) void persistRows();
}

function moveMajor(index: number, delta: number) {
  const target = index + delta;
  if (target < 0 || target >= majors.value.length) return;
  const list = majors.value;
  [list[index], list[target]] = [list[target]!, list[index]!];
  // W14-2：交换后按数组顺序重算全表 pri（原来只换位置不动 pri ⇒ 保存后顺序回弹）
  majors.value = list.map((m, i) => ({ ...m, pri: i + 1 }));
  void persistRows();
}

/**
 * 手改优先级：把该行移到「输入值」所指位置，并按数组顺序整表重编号 1..N
 * —— 与 ↑↓ 同一套语义（移动＋重编号），保证「数字＝行序」，也保证落库。
 * 越界夹紧：>N → N；空值/非正数（清空、0、负数）回退到原位置。
 * 🔴 按行对象定位而非下标：数组换序后行对象被浅拷贝替换，陈旧闭包再触发时
 *    indexOf 返回 -1 直接忽略，天然幂等，不会误移别的行。
 */
function applyMajorPri(row: MajorRow, input?: unknown) {
  const len = majors.value.length;
  const index = majors.value.indexOf(row);
  if (index < 0 || len === 0) return;
  const n = Number(input ?? row.pri);
  const to = Number.isFinite(n) && n > 0 ? Math.min(Math.trunc(n), len) : index + 1;
  // 已是目标位置且全表编号连续 ⇒ 无变化，不重复写库（change 与 blur 可能各触发一次）
  if (to === index + 1 && majors.value.every((m, k) => m.pri === k + 1)) return;
  const list = majors.value.filter((m) => m !== row);
  list.splice(to - 1, 0, row);
  majors.value = list.map((m, k) => ({ ...m, pri: k + 1 }));
  // 输入新优先级即直接落库：不再依赖上方「候选维度偏好」的保存按钮
  void persistRows();
}

// ===== 专业偏好（UAT-R5[(一)<2>]：新增嵌入列表，与地域偏好一致；行内大类→小类→专业三级级联）=====
function addMajor() {
  const maxPri = majors.value.reduce((mx, m) => Math.max(mx, m.pri ?? 0), 0);
  majors.value.push({
    cat: '',
    conf: null as any,
    editing: true,
    isDraft: true,
    lvl: '',
    name: '',
    pri: maxPri + 1,
    sub: '',
  });
}

const catOptions = computed(() =>
  prefOptions.value.major_tree.map((c) => ({ label: c.name, value: c.name })),
);
function subOptions(cat: string) {
  return (prefOptions.value.major_tree.find((c) => c.name === cat)?.subs ?? []).map((s) => ({
    label: s.name,
    value: s.name,
  }));
}
function majorOptions(cat: string, sub?: string) {
  return (
    prefOptions.value.major_tree
      .find((c) => c.name === cat)
      ?.subs.find((s) => s.name === sub)?.majors.map((n) => ({ label: n, value: n })) ?? []
  );
}
/**
 * 次级文案由 lvl 唯一决定（v3 的 cat / sub 都是后端给的**名称**，直接用，不再查前端树）：
 *   EX → 大类 · 小类   SC → 大类   CA → —（大类下无小类可言）
 * 🔴 查不到就显示 —，禁止回退成大类代码（BE-W16-1 [3] 的原始缺陷就是这里回退出的代码）。
 */
function majorSubText(m: MajorPreference) {
  if (m.lvl === 'EX') return [m.cat, m.sub].filter(Boolean).join(' · ') || '—';
  if (m.lvl === 'SC') return m.cat || '—';
  return '—';
}

function removeMajor(index: number) {
  majors.value.splice(index, 1);
  void persistRows();
}

// ===== FE-W16-2：AI 未入库条目提示 =====
/** 本次分析里被后端剔除的专业（reason 目前恒为 not_in_catalog） */
const droppedList = computed(() => result.value?.dropped ?? []);
const droppedText = computed(() =>
  droppedList.value
    .map((x) => String(x?.name ?? ''))
    .filter(Boolean)
    .join('、'),
);

// ===== FE-W16-2：行级脏判定与行内取消（取消只还原本行）=====
function parseBaseline(): { majors: any[]; regions: any[] } {
  try {
    const b = JSON.parse(baseline.value);
    return { majors: b?.majors ?? [], regions: b?.regions ?? [] };
  } catch {
    return { majors: [], regions: [] };
  }
}
/** 取消：既有行还原到基线；新增行直接移除 */
function cancelMajor(i: number) {
  const b = parseBaseline().majors[i];
  if (!b) {
    majors.value.splice(i, 1);
    return;
  }
  majors.value.splice(i, 1, { ...b, editing: false });
}
/** 地域偏好行「保存」：只确认本行，其它未确认的编辑行原样保留（FE-W20-3） */
async function confirmRegion(i: number) {
  const row = regions.value[i];
  if (!row) return;
  const prv = String(row.prv ?? '').trim();
  if (!prv) {
    message.warning('省份为必选项，请先选择省份');
    return;
  }
  const key = `${prv}|${String(row.cty ?? '').trim()}`;
  const dup = regions.value.some(
    (r, j) =>
      j !== i &&
      !r.editing &&
      `${String(r.prv ?? '').trim()}|${String(r.cty ?? '').trim()}` === key,
  );
  if (dup) {
    message.warning(`「${row.cty || prv}」已在地域偏好中，本条已丢弃`);
    regions.value.splice(i, 1);
    return;
  }
  row.editing = false;
  row.isDraft = false;
  delete row._base;
  await persistRows();
}

function cancelRegion(i: number) {
  const b = parseBaseline().regions[i];
  if (!b) {
    regions.value.splice(i, 1);
    return;
  }
  regions.value.splice(i, 1, { ...b, editing: false });
}

// ===== W14-1：树形展开 + 粒度推导 =====
const expandedNames = ref<Set<string>>(new Set());
/** 大类行展开后，小类再展开的键（`大类名|小类名`）——FE-W20-5 多级展开 */
const expandedSubKeys = ref<Set<string>>(new Set());

const fullTree = computed(() => prefOptions.value.major_tree_full ?? []);

/** 小类行展开：直接列其下专业（大类行在模板中走独立分支） */
function childrenOf(m: MajorPreference) {
  if (m.lvl !== 'SC') return [];
  const cat = fullTree.value.find((c) => c.name === m.cat || c.name === m.name);
  const sub = cat?.subs.find((s) => s.name === m.sub || s.name === m.name);
  return (sub?.majors ?? []).map((x) => ({ code: x.code, label: x.name }));
}

/** 大类行展开：先列其下小类（FE-W20-5：小类可再展开看专业） */
function catSubsOf(m: MajorPreference) {
  if (m.lvl !== 'CA') return [];
  return fullTree.value.find((c) => c.name === m.cat || c.name === m.name)?.subs ?? [];
}

/** 小类下的专业（带国标代码） */
function majorsOfSub(cat: string, sub: string) {
  return fullTree.value.find((c) => c.name === cat)?.subs.find((s) => s.name === sub)?.majors ?? [];
}

function isSubExpanded(m: MajorPreference, sub: string) {
  return expandedSubKeys.value.has(`${m.name}|${sub}`);
}

function toggleSubExpand(m: MajorPreference, sub: string) {
  const key = `${m.name}|${sub}`;
  const s = new Set(expandedSubKeys.value);
  if (s.has(key)) s.delete(key);
  else s.add(key);
  expandedSubKeys.value = s;
}

function hasChildren(m: MajorPreference) {
  return m.lvl === 'CA' || m.lvl === 'SC';
}

function isExpanded(m: MajorPreference) {
  return expandedNames.value.has(m.name);
}

function toggleExpand(m: MajorPreference) {
  const s = new Set(expandedNames.value);
  if (s.has(m.name)) s.delete(m.name);
  else s.add(m.name);
  expandedNames.value = s;
}

/** 粒度推导：只选大类 ⇒ CA（name=大类名）；选到小类 ⇒ SC；选到专业 ⇒ EX */
function onPickCat(m: MajorRow) {
  m.sub = '';
  m.name = '';
  m.lvl = 'CA';
  // W15-3：选中大类不再立刻写 name ⇒ 行保持编辑态，可继续选小类/专业
}
function onPickSub(m: MajorRow) {
  m.name = '';
  m.lvl = 'SC';
}
function onPickMajor(m: MajorRow) {
  if (m.name) m.lvl = 'EX';
}
/** W15-3：显式确认粒度并退出编辑态（未选到专业 ⇒ 以所选小类/大类兜底）
 *  FE-W20-3：只确认本行 —— 没选任何层级的行保持编辑态、不进 PUT；同名行拒绝入库 */
function confirmMajor(m: MajorRow) {
  if (!m.name) m.name = m.sub || m.cat || '';
  const name = String(m.name ?? '').trim();
  if (!name) {
    message.warning('请先选择大类 / 小类 / 专业，再点确定');
    m.editing = true;
    return;
  }
  if (majors.value.some((x) => x !== m && String(x.name ?? '').trim() === name)) {
    message.warning(`「${name}」已在专业偏好中，本条已丢弃`);
    const idx = majors.value.indexOf(m);
    if (idx >= 0) majors.value.splice(idx, 1);
    return;
  }
  m.editing = false;
  m.isDraft = false;
  delete m._base;
  majors.value = absorbChildMajors(majors.value);
  void persistRows();
}

function addRegion() {
  const maxPri = regions.value.reduce((m, r) => Math.max(m, r.pri ?? 0), 0);
  // 行级编辑标记：新增即进入编辑态，且不影响其它正在编辑的行（支持多条并行）
  regions.value.push({
    cty: null,
    editing: true,
    isDraft: true,
    lvl: '',
    pri: maxPri + 1,
    prv: '',
    rsn: '',
  });
}

function removeRegion(index: number) {
  regions.value.splice(index, 1);
  void persistRows();
}
/** Q-09：点「改」留一份基线快照，未点确定前本行半成品不得被整份 PUT 提交 */
function beginEditMajor(m: MajorRow) {
  m._base = { ...m };
  delete m._base._base;
  m.editing = true;
}
function beginEditRegion(r: RegionRow) {
  r._base = { ...r };
  delete r._base._base;
  r.editing = true;
}

// ===== W14-1：离开前拦截（路由内切换 + 关闭/刷新）=====
onBeforeRouteLeave(() => {
  if (dirtyCount.value > 0) {
    return window.confirm(`有 ${dirtyCount.value} 处修改尚未保存，确定离开？`);
  }
  return true;
});

function onBeforeUnload(e: BeforeUnloadEvent) {
  if (dirtyCount.value > 0) {
    e.preventDefault();
    e.returnValue = '';
  }
}
onMounted(() => window.addEventListener('beforeunload', onBeforeUnload));
onUnmounted(() => window.removeEventListener('beforeunload', onBeforeUnload));

function moveRegion(index: number, delta: number) {
  const target = index + delta;
  if (target < 0 || target >= regions.value.length) return;
  const list = regions.value;
  [list[index], list[target]] = [list[target]!, list[index]!];
  // 行级编辑标记跟着行对象走，换序不需要再维护全局索引
  regions.value = list.map((r, i) => ({ ...r, pri: i + 1 }));
  void persistRows();
}

/**
 * 手改地域优先级：把该行移到「输入值」所指位置，并按数组顺序整表重编号 1..N
 * —— 与 ↑↓ 同一套语义（移动＋重编号），保证「数字＝行序」，也保证落库。
 * 越界夹紧：>N → N；空值/非正数（清空、0、负数）回退到原位置。
 * 🔴 优先级不是行内容：调序不需要先点「改」，故本框取消 :disabled，任何态可调；
 *    行内容（省份／城市）仍只在编辑态可改。
 */
function applyRegionPri(row: RegionRow, input?: unknown) {
  const len = regions.value.length;
  const index = regions.value.indexOf(row);
  if (index < 0 || len === 0) return;
  const n = Number(input ?? row.pri);
  const to = Number.isFinite(n) && n > 0 ? Math.min(Math.trunc(n), len) : index + 1;
  if (to === index + 1 && regions.value.every((r, k) => r.pri === k + 1)) return;
  const list = regions.value.filter((r) => r !== row);
  list.splice(to - 1, 0, row);
  regions.value = list.map((r, k) => ({ ...r, pri: k + 1 }));
  void persistRows();
}

/** 「AI 地理推荐」标签 → 地域偏好（城市反查省份；查不到省份则不添加并提示） */
function addGeoRegion(city: string) {
  if (regions.value.some((r) => r.prv === city || r.cty === city)) {
    message.info(`「${city}」已在偏好中`);
    return;
  }
  let prv = '';
  for (const [p, list] of Object.entries(prefOptions.value.cities_by_province)) {
    if (list.includes(city)) {
      prv = p;
      break;
    }
  }
  if (!prv) {
    message.warning(`无法从城市「${city}」反查省份，请手工新增`);
    return;
  }
  const maxPri = regions.value.reduce((m, r) => Math.max(m, r.pri ?? 0), 0);
  regions.value.push({ cty: city, lvl: 'CI', pri: maxPri + 1, prv, rsn: '' });
}

</script>

<template>
  <div class="space-y-6">
    <div
      v-if="writeBackFailed"
      class="flex items-center gap-3 rounded border border-border bg-card px-3 py-2 text-sm text-card-foreground"
    >
      <span>分析已完成，但档案回写失败，请重试保存。</span>
      <AButton :loading="dimSaving" danger @click="saveManualEdits">
        重试保存
      </AButton>
    </div>

    <!-- 原始需求（可编辑） -->
    <div class="rounded-lg border border-border bg-card p-6">
      <h2 class="mb-4 flex items-center text-base font-semibold">
        <Search class="mr-2 size-4" />
        原始需求
      </h2>
      <DemandForm />




    </div>

    <!-- AI分析（含可编辑专业/地域偏好） -->
    <!-- 🔴 常驻卡：分析按钮必须在这里，若沿用 v-if="hasResult" 则首次分析前按钮永远不会出现 ⇒ 死锁 -->
    <div class="rounded-lg border border-border bg-card p-6">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 class="flex items-center text-base font-semibold">
          <Sun class="mr-2 size-4" />
          结构化分析
        </h2>
        <div class="flex flex-wrap items-center gap-2">
          <AButton :loading="analyzing" type="primary" @click="startAnalysis">
            执行 AI 分析
          </AButton>
        </div>
      </div>
      <template v-if="hasResult">

      <!-- Q-12：语义矛盾提示（只提示不阻断；无矛盾时不渲染） -->
      <div
        v-if="conflicts.length > 0"
        class="mt-4 space-y-2 rounded-lg border border-border bg-card px-4 py-3"
      >
        <p class="text-sm font-semibold text-card-foreground">
          需求提示
        </p>
        <div
          v-for="(c, i) in conflicts"
          :key="i"
          class="flex items-start gap-2 text-sm"
        >
          <span class="text-card-foreground">{{ c.message }}</span>
        </div>
      </div>

      <!-- ① 候选维度偏好（v3）：以 AI 分析结果为底稿就地修改；本区单独保存 -->
      <div class="mt-4">
        <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 class="flex flex-wrap items-center gap-2 text-sm font-semibold">
            候选维度偏好
            <span class="text-xs font-normal text-muted-foreground">
              {{ dimStatusText }}
            </span>
          </h3>
        </div>
        <div class="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          <div class="flex flex-col gap-1">
            <span class="text-xs text-muted-foreground">办学性质</span>
            <ASelect
              v-model:value="dimPref.school_nature"
              :options="SCHOOL_NATURE_OPTIONS"
              allow-clear
              mode="multiple"
              placeholder="不限"
            />
          </div>
          <div class="flex flex-col gap-1">
            <span class="text-xs text-muted-foreground">办学层次</span>
            <ASelect
              v-model:value="dimPref.school_level"
              :options="SCHOOL_LEVEL_OPTIONS"
              allow-clear
              mode="multiple"
              placeholder="不限"
            />
          </div>
          <div class="flex flex-col gap-1">
            <span class="text-xs text-muted-foreground">院校类别</span>
            <ASelect
              v-model:value="dimPref.school_category"
              :options="SCHOOL_CATEGORY_OPTIONS"
              allow-clear
              mode="multiple"
              placeholder="不限"
            />
          </div>
          <div class="flex flex-col gap-1">
            <span class="text-xs text-muted-foreground">招生类别</span>
            <ASelect
              v-model:value="dimPref.candidate_categories"
              :options="CANDIDATE_CATEGORY_OPTIONS"
              allow-clear
              mode="multiple"
              placeholder="不限"
            />
          </div>
          <div class="flex flex-col gap-1">
            <span class="text-xs text-muted-foreground">收费标准上限（元/年）</span>
            <AInputNumber
              v-model:value="dimPref.tuition_max"
              :max="200000"
              :min="0"
              controls-position="right"
              placeholder="不限则留空"
              style="width: 150px"
            />
          </div>
          <div class="flex flex-col gap-1">
            <span class="text-xs text-muted-foreground">职业目标</span>
            <ASelect
              v-model:value="dimPref.career_goal"
              :options="CAREER_GOAL_OPTIONS"
              allow-clear
              mode="multiple"
              placeholder="不限"
            />
          </div>
          <div class="flex flex-col gap-1">
            <span class="text-xs text-muted-foreground">特殊要求</span>
            <ASelect
              v-model:value="dimPref.special_req"
              :options="specialReqOptions"
              allow-clear
              mode="multiple"
              placeholder="不限"
            />
          </div>
          <div class="flex flex-col gap-1">
            <span class="text-xs text-muted-foreground">其他</span>
            <ASelect
              v-model:value="dimPref.other"
              :not-found-content="null"
              :options="OTHER_OPTIONS"
              allow-clear
              mode="tags"
              placeholder="不属于以上各项的自由偏好"
            />
          </div>
        </div>
        <div class="mt-3 flex justify-end">
          <AButton
            :disabled="formDirty === 0"
            :loading="dimSaving"
            type="primary"
            @click="saveManualEdits"
          >
            保存
          </AButton>
        </div>
      </div>

      <!-- ② 地域偏好（W14-1）：省份必选、城市可空（空＝整省） -->
      <div class="mt-4">
        <h3 class="mb-2 text-sm font-semibold">地域偏好</h3>
        <div class="divide-y divide-border rounded-lg border border-border">
          <div
            v-for="(r, i) in regions"
            :key="i"
            class="flex flex-wrap items-center gap-3 px-3 py-2 text-sm"
          >
            <ASelect
              v-model:value="r.prv"
              :disabled="!r.editing"
              :filter-option="filterOption"
              :options="provinceOptions"
              placeholder="省份"
              show-search
              style="width: 130px"
              @change="() => (r.cty = null)"
            />
            <ASelect
              v-model:value="r.cty"
              :disabled="!r.editing"
              :filter-option="filterOption"
              :options="cityOptions(r.prv ?? '')"
              allow-clear
              placeholder="城市（不限）"
              show-search
              style="width: 150px"
            />
            <ATag :color="r.cty ? 'default' : 'green'">
              {{ r.cty || '整省' }}
            </ATag>
            <AInputNumber
              v-model:value="r.pri"
              :min="1"
              :max="regions.length"
              controls-position="right"
              style="width: 72px"
              @change="(v) => applyRegionPri(r, v)"
              @blur="() => applyRegionPri(r)"
            />
            <span class="ml-auto flex flex-wrap gap-2">
              <template v-if="r.editing">
                <AButton type="primary" :loading="saving" @click="confirmRegion(i)">保存</AButton>
                <AButton @click="cancelRegion(i)">取消</AButton>
              </template>
              <template v-else>
                <AButton @click="beginEditRegion(r)">改</AButton>
                <AButton :disabled="i === 0" @click="moveRegion(i, -1)">↑</AButton>
                <AButton :disabled="i === regions.length - 1" @click="moveRegion(i, 1)">↓</AButton>
                <AButton danger @click="removeRegion(i)">删</AButton>
              </template>
            </span>
          </div>
          <AEmpty
            v-if="regions.length === 0"
            :image="AEmpty.PRESENTED_IMAGE_SIMPLE"
            description="暂无地域偏好"
          />
          <!-- AI 地理推荐并入（只读子区） -->
          <div
            v-if="geoCities.length > 0"
            class="bg-muted/40 px-3 py-2"
          >
            <div class="flex flex-wrap items-center gap-2">
              <ATag color="purple">AI 地理推荐</ATag>
              <span class="text-xs text-muted-foreground">
                来自结构化分析，点标签加为地域偏好
              </span>
              <span class="ml-auto flex flex-wrap gap-1">
                <AButton
                  v-for="c in geoCities"
                  :key="c"
                  size="small"
                  type="link"
                  @click="addGeoRegion(c)"
                >
                  {{ c }} ＋
                </AButton>
              </span>
            </div>
            <p v-if="geoReason" class="mt-1 text-xs text-muted-foreground">
              推荐理由：{{ geoReason }}
            </p>
          </div>
        </div>
        <AButton class="mt-2" @click="addRegion">新增地域偏好</AButton>
      </div>

      <!-- ③ 专业偏好（W14-1）：树形上下级展示；粒度由条目 lvl 决定 -->
      <div class="mt-4">
        <h3 class="mb-2 text-sm font-semibold">专业偏好</h3>
        <div
          v-if="droppedList.length > 0"
          class="mb-2 rounded border border-border bg-muted/40 px-3 py-2 text-xs text-amber-600"
        >
          以下 {{ droppedList.length }} 条专业不在当前专业库（仅专科）内，未导入：{{ droppedText }}
        </div>
        <div class="divide-y divide-border rounded-lg border border-border">
          <div v-for="(m, i) in majors" :key="`${m.name}-${i}`">
            <div class="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
              <!-- 新增行：大类 → 小类 → 专业三级级联 -->
              <template v-if="m.editing">
                <ASelect
                  v-model:value="m.cat"
                  :options="catOptions"
                  placeholder="大类"
                  style="width: 170px"
                  @change="() => onPickCat(m)"
                />
                <ASelect
                  v-model:value="m.sub"
                  :options="subOptions(m.cat)"
                  placeholder="小类"
                  style="width: 160px"
                  @change="() => onPickSub(m)"
                />
                <ASelect
                  v-model:value="m.name"
                  :filter-option="filterOption"
                  :options="majorOptions(m.cat, m.sub)"
                  placeholder="专业"
                  show-search
                  style="width: 220px"
                  @change="() => onPickMajor(m)"
                />
              </template>
              <template v-else>
                <AButton
                  v-if="hasChildren(m)"
                  type="text"
                  class="px-1"
                  @click="toggleExpand(m)"
                >
                  {{ isExpanded(m) ? '▾' : '▸' }}
                </AButton>
                <span v-else class="w-[22px]"></span>
                <ATag :color="m.lvl === 'CA' ? 'blue' : 'default'">
                  {{ majorLvlText(m.lvl) }}
                </ATag>
                <span class="font-medium">{{ m.name || '（未命名）' }}</span>
                <span class="text-xs text-muted-foreground">{{ majorSubText(m) }}</span>
                <span class="text-xs text-muted-foreground">优先级 {{ m.pri }}</span>
              </template>
              <AInputNumber
                v-model:value="m.pri"
                :min="1"
                :max="majors.length"
                controls-position="right"
                style="width: 72px"
                @change="(v) => applyMajorPri(m, v)"
                @blur="() => applyMajorPri(m)"
              />
              <span class="ml-auto flex flex-wrap gap-2">
                <template v-if="m.editing">
                  <AButton type="primary" @click="confirmMajor(m)">确定</AButton>
                  <AButton @click="cancelMajor(i)">取消</AButton>
                </template>
                <template v-else>
                  <AButton @click="beginEditMajor(m)">改</AButton>
                  <AButton :disabled="i === 0" @click="moveMajor(i, -1)">↑</AButton>
                  <AButton :disabled="i === majors.length - 1" @click="moveMajor(i, 1)">
                    ↓
                  </AButton>
                  <AButton danger @click="removeMajor(i)">删</AButton>
                </template>
              </span>
            </div>
            <!-- 展开区：纯展示，不产生新条目；大类→小类→专业 多级展开（FE-W20-5） -->
            <div v-if="isExpanded(m)" class="border-t border-dashed border-border bg-muted/30">
              <!-- 大类：先列小类，点小类再列其下专业 -->
              <template v-if="m.lvl === 'CA'">
                <div class="flex items-center gap-2 py-1 pl-11 pr-3 text-[11px] text-muted-foreground">
                  <span>共 {{ catSubsOf(m).length }} 个小类</span>
                </div>
                <div v-for="s in catSubsOf(m)" :key="s.name">
                  <div
                    class="flex cursor-pointer items-center gap-2 py-1 pl-11 pr-3 text-xs text-muted-foreground hover:bg-muted/60"
                    @click="toggleSubExpand(m, s.name)"
                  >
                    <span class="w-3 shrink-0">{{ isSubExpanded(m, s.name) ? '▾' : '▸' }}</span>
                    <span class="text-card-foreground">{{ s.name }}</span>
                    <span class="ml-auto">{{ s.majors.length }} 个专业</span>
                  </div>
                  <div v-if="isSubExpanded(m, s.name)">
                    <div
                      v-for="x in majorsOfSub(m.cat || m.name, s.name)"
                      :key="x.code"
                      class="flex items-center gap-2 py-0.5 pl-16 pr-3 text-xs text-muted-foreground"
                    >
                      <span class="h-px w-2 shrink-0 bg-border"></span>
                      <span>{{ x.name }}</span>
                      <span class="ml-auto font-mono text-[11px]">{{ x.code }}</span>
                    </div>
                  </div>
                </div>
              </template>
              <!-- 小类：直接列其下专业 -->
              <template v-else>
                <div
                  v-for="kid in childrenOf(m)"
                  :key="kid.label"
                  class="flex items-center gap-2 py-1 pl-11 pr-3 text-xs text-muted-foreground"
                >
                  <span class="h-px w-2 shrink-0 bg-border"></span>
                  <span>{{ kid.label }}</span>
                  <span v-if="kid.code" class="ml-auto font-mono text-[11px]">{{ kid.code }}</span>
                </div>
              </template>
            </div>
          </div>
          <AEmpty
            v-if="majors.length === 0"
            :image="AEmpty.PRESENTED_IMAGE_SIMPLE"
            description="暂无专业偏好"
          />
        </div>
        <AButton class="mt-2" @click="addMajor">
          新增专业偏好
        </AButton>
      </div>
      </template>
      <div v-else class="rounded-lg border-2 border-dashed border-border bg-card px-6 py-10 text-center">
        <CircleHelp class="mx-auto mb-3 size-10 text-muted-foreground" />
        <p class="mb-2 text-card-foreground">尚未进行 AI 智能分析</p>
        <p class="text-sm text-muted-foreground">
          在「原始需求」填写需求后，点击右上角「执行 AI 分析」
        </p>
      </div>
    </div>

    <div
      v-if="resultError"
      class="rounded border border-border bg-card px-3 py-2 text-sm text-card-foreground"
    >
      分析失败（{{ dash(resultError.status) }}）：{{ resultError.message }}
    </div>
  </div>
</template>