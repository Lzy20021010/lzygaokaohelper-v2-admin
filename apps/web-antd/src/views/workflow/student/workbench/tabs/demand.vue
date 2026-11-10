<script setup lang="ts">
/**
 * FE-W2 + FE-W12 · 需求 Tab：按档案页版式重做
 * - 保留需求分析、自动回写、inline 重试、专业/地域偏好编辑、分数/特殊/约束条件
 * - 补 profile 独有的「咨询备注」与「AI地理推荐」
 * - 版式：useVbenForm 表单 + ADescriptions + ATag 只读区 + @vben/icons 图标 + getEnumLabel 转中文
 * - 壳已并发加载 profile，走 props.profile，不重复调 getStudentProfile
 * - demandAnalysis 内部已显式传 { timeout }（LLM 接口必须显式超时），禁止改 api 层与全局默认
 */
import type {
  DemandAnalysisResult,
  MajorPreference,
  RegionPreference,
} from '#/api/ai_analysis/demand';
import type { StudentProfile } from '#/api/workflow/student';
import type { PreferenceOptions } from '#/api/core_data/preference';
import { getPreferenceOptions } from '#/api/core_data/preference';

import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';

import { onBeforeRouteLeave } from 'vue-router';

import {
  Button as AButton,
  Descriptions as ADescriptions,
  DescriptionsItem as ADescriptionsItem,
  Empty as AEmpty,
  Input as AInput,
  InputNumber as AInputNumber,
  Select as ASelect,
  Tag as ATag,
  message,
} from 'ant-design-vue';

import { CircleHelp, Info, Pin, Search, Sun } from '@vben/icons';

import { useVbenForm } from '#/adapter/form';
import { demandAnalysis } from '#/api/ai_analysis/demand';
import {
  CAREER_GOAL_OPTIONS,
  getEnumLabel,
  RISK_TOLERANCE_OPTIONS,
  saveStudentProfile,
  SCHOOL_TYPE_OPTIONS,
} from '#/api/workflow/student';

const props = defineProps<{ profile: null | StudentProfile; studentId: number }>();

const emit = defineEmits<{
  (e: 'update:profile', p: StudentProfile): void;
  (e: 'update:dirty', n: number): void;
}>();

const year = ref<number | undefined>();
const analyzing = ref(false);
const saving = ref(false);
const result = ref<null | DemandAnalysisResult>(null);
const resultError = ref<null | { message: string; status?: number }>(null);
// 回写失败必须可见：分析成功 ≠ 整体成功（inline 持久提示 + 可重试保存）
const writeBackFailed = ref(false);
const savedHint = ref('');

// 人工修正的可编辑副本（专业优先级 / 地域增删）
const majors = ref<MajorPreference[]>([]);
const regions = ref<RegionPreference[]>([]);
// ===== W14-1：候选维度偏好 + 脏标记 =====
interface DimPref {
  candidate_categories: string[];
  education_level: string;
  other: string[];
  planned_min: null | number;
  school_nature: string[];
  tuition_max: null | number;
}

const dimPref = ref<DimPref>({
  candidate_categories: [],
  education_level: '',
  other: [],
  planned_min: null,
  school_nature: [],
  tuition_max: null,
});
const baseline = ref('');
const formTick = ref(0); // 表单值非响应式，靠它触发 dirtyCount 重算
/** W14-7：表单值同步镜像。formApi.getValues() 是 async，snapshot() 取到的是 Promise，必须靠这里兜住 */
const lastForm = ref<Record<string, any>>({});

// 办学性质码值来自 University.SCHOOL_NATURE_CHOICES，禁自造码
const SCHOOL_NATURE_OPTIONS = [
  { label: '公办', value: 'PU' },
  { label: '民办', value: 'PR' },
  { label: '中外合作', value: 'SF' },
  { label: '港澳合作', value: 'HM' },
  { label: '境外分校', value: 'OB' },
];
const EDU_LEVEL_OPTIONS = [
  { label: '本科', value: 'UG' },
  { label: '专科', value: 'JC' },
];
// 招生类别：由 project_name 括号后缀派生，6 类与后端 BE-W14-3 口径一致（禁增删）
const CANDIDATE_CATEGORY_OPTIONS = [
  { label: '高本贯通', value: '高本贯通' },
  { label: '定向专业', value: '定向专业' },
  { label: '闽台合作', value: '闽台合作' },
  { label: '中外合作', value: '中外合作' },
  { label: '公费师范', value: '公费师范' },
  { label: '面向招生', value: '面向招生' },
];

function blankDim(): DimPref {
  return {
    candidate_categories: [],
    education_level: '',
    other: [],
    planned_min: null,
    school_nature: [],
    tuition_max: null,
  };
}

function snapshot(): string {
  const v = lastForm.value;
  return JSON.stringify({
    dim: dimPref.value,
    majors: majors.value,
    notes: v.notes ?? '',
    raw: v.raw_demand ?? '',
    regions: regions.value,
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

// W14-7：把未保存改动数上报给壳，供 Tab 切换拦截
watch(
  () => dirtyCount.value,
  (n) => emit('update:dirty', n),
  { immediate: true },
);

function discardEdits() {
  if (!baseline.value) return;
  const a = JSON.parse(baseline.value);
  void formApi.setValues({ notes: a.notes, raw_demand: a.raw }, false);
  lastForm.value = { ...lastForm.value, notes: a.notes, raw_demand: a.raw };
  dimPref.value = JSON.parse(JSON.stringify(a.dim ?? blankDim()));
  majors.value = JSON.parse(JSON.stringify(a.majors ?? []));
  regions.value = JSON.parse(JSON.stringify(a.regions ?? []));
  formTick.value += 1;
  message.info('已撤销未保存的修改');
}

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
// 缩略词→中文（后端 AI 写入的 lvl 码：EX 精确命中目录 / CA 大类展开 / KY 关键词规则）
const MAJOR_LVL_TEXT: Record<string, string> = { CA: '大类展开', EX: '精确匹配', KY: '关键词匹配' };
function majorLvlText(lvl?: string) {
  return lvl ? (MAJOR_LVL_TEXT[lvl] ?? lvl) : '手动录入';
}
function regionLvlText(r: RegionPreference) {
  return r.cty ? '市级' : '省级';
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
async function applyProfile(p: null | StudentProfile) {
  if (!p || historyInitialized) return;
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
  majors.value = (p.preferences?.major_preference ?? []).map((x) => ({ ...x }));
  regions.value = (p.preferences?.region_preference ?? []).map((x) => ({
    cty: x.cty ?? null,
    lvl: x.lvl ?? '',
    pri: x.pri ?? 0,
    prv: x.prv ?? '',
    rsn: x.rsn ?? '',
  }));
  const d = p.preferences?.dim_pref;
  dimPref.value = d
    ? {
        candidate_categories: [...(d.candidate_categories ?? [])],
        education_level: d.education_level ?? '',
        other: [...(d.other ?? [])],
        planned_min: d.planned_min ?? null,
        school_nature: [...(d.school_nature ?? [])],
        tuition_max: d.tuition_max ?? null,
      }
    : blankDim();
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

const STRATEGY_TEXT: Record<string, string> = {
  BT: '批量',
  QW: '需求量化',
  RULE: '规则',
};

function dash(v: unknown): string {
  return v == null || v === '' ? '—' : String(v);
}

const strategyLabel = computed(() => {
  const r = result.value;
  if (!r) return '—';
  const s = String(r.strategy ?? r.metadata?.src ?? '');
  return STRATEGY_TEXT[s] ?? s ?? '—';
});

const prefs = computed<any>(() => result.value ?? props.profile?.preferences ?? {});

const schType = computed(() =>
  getEnumLabel(SCHOOL_TYPE_OPTIONS, String(prefs.value.sch_type ?? '')),
);
const careerGoal = computed(() =>
  getEnumLabel(CAREER_GOAL_OPTIONS, String(prefs.value.career_goal ?? '')),
);
const riskTol = computed(() =>
  getEnumLabel(RISK_TOLERANCE_OPTIONS, String(prefs.value.risk_tol ?? '')),
);

const scoreReq = computed<any>(
  () => result.value?.score_req ?? props.profile?.preferences?.score_req ?? null,
);
const specialReq = computed<string[]>(
  () => result.value?.special_req ?? props.profile?.preferences?.special_req ?? [],
);
const constraintReq = computed<any>(
  () => result.value?.constraint_req ?? props.profile?.preferences?.constraint_req ?? null,
);
// UAT-R6[(一)]：AI 分析结果缩略名规范化——特殊要求十码（源＝AI prompt 码表 v1/v2）
const SPECIAL_REQ_TEXT: Record<string, string> = {
  PA: '包分配', HE: '好就业', HS: '工资高', ST: '稳定', PR: '体面',
  MI: '当兵', LI: '考编', PU: '公办', LF: '学费低', NH: '离家近',
};
// UAT-R6[(一)]：学费偏好三码
const TUITION_PREF_TEXT: Record<string, string> = {
  NA: '无要求', LF: '学费低', HT: '高学费',
};
const specialReqText = computed(() =>
  specialReq.value.map((c) => SPECIAL_REQ_TEXT[c] ?? c).join('、'),
);

/** 「其他」候选：结构化分析输出中不属于其余五项的枚举文本（有真实来源，不臆造） */
const otherCandidates = computed(() => {
  const out: string[] = [];
  const prefs: any = result.value ?? props.profile?.preferences ?? {};
  const known = new Set(['target_region_only', 'tuition_max', 'tuition_pref']);
  const cr = prefs.constraint_req;
  if (cr && typeof cr === 'object') {
    for (const [k, v] of Object.entries(cr)) {
      if (!known.has(k) && v != null && v !== '') out.push(String(v));
    }
  }
  for (const c of (prefs.special_req ?? []) as string[]) {
    if (!(c in SPECIAL_REQ_TEXT)) out.push(c);
  }
  return [...new Set(out)].map((t) => ({ label: t, value: t }));
});

const tuitionPrefText = computed(() => {
  const code = constraintReq.value?.tuition_pref;
  return code ? (TUITION_PREF_TEXT[code] ?? code) : '';
});
const geoCities = computed<string[]>(() => props.profile?.geo_recommendations?.cities ?? []);
const geoReason = computed<string>(() => props.profile?.geo_recommendations?.reason ?? '');

const hasResult = computed(
  () => result.value !== null || majors.value.length > 0 || regions.value.length > 0,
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
}

function buildPreferences(): StudentProfile['preferences'] {
  const base: any = result.value
    ? { ...result.value }
    : { ...(props.profile?.preferences ?? {}) };
  return {
    ...base,
    major_preference: majors.value.map((m) => ({
      name: m.name,
      cat: m.cat ?? '',
      lvl: m.lvl ?? '',
      pri: m.pri,
      conf: m.conf,
      sub: m.sub ?? '',
    })),
    region_preference: regions.value.map((r) => ({ ...r, lvl: r.cty ? 'CI' : 'PR' })),
    dim_pref: { ...dimPref.value },
  };
}

async function startAnalysis() {
  resultError.value = null;
  writeBackFailed.value = false;
  savedHint.value = '';
  await formApi.validate();
  const values = await formApi.getValues();
  const t = String(values.raw_demand ?? '').trim();
  if (t.length < 5) {
    message.warning('需求文本至少 5 个字符');
    return;
  }
  analyzing.value = true;
  try {
    const r = await demandAnalysis({
      admission_year: year.value,
      student_id: props.studentId,
      text: t,
    });
    result.value = r;
    majors.value = (r.major_preference ?? []).map((x) => ({ ...x }));
    regions.value = (r.region_preference ?? []).map((x) => ({
      ...x,
      cty: x.cty ?? null,
      prv: x.prv ?? '',
    }));
    // 🔴 分析成功后自动回写（打通「分析结果不进档案」断链）
    await persistProfile(buildPreferences());
    savedHint.value = '分析完成，结果已回写考生档案';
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
  saving.value = true;
  writeBackFailed.value = false;
  savedHint.value = '';
  try {
    await formApi.validate();
    // UAT-R5[(一)<2>]：存在未选完专业的新增行 ⇒ 阻止保存
    if (majors.value.some((m) => !m.name.trim())) {
      message.warning('存在未选择专业的新增行，请完成选择或删除该行');
      return;
    }
    // W14-7：raw_demand 后端 allow_blank=False，空值必 400；前端先拦，避免落到「档案回写失败」
    if (!String(lastForm.value.raw_demand ?? '').trim()) {
      message.warning('原始需求不能为空');
      return;
    }
    await persistProfile(buildPreferences());
    savedHint.value = '偏好修正已保存并回写档案';
    captureBaseline();
    message.success('偏好修正已保存');
  } catch {
    // 全局 message.error 已由 request.ts 弹出，此处只做 inline 状态
    writeBackFailed.value = true;
  } finally {
    saving.value = false;
  }
}

function moveMajor(index: number, delta: number) {
  const target = index + delta;
  if (target < 0 || target >= majors.value.length) return;
  const list = majors.value;
  [list[index], list[target]] = [list[target]!, list[index]!];
  // W14-2：交换后按数组顺序重算全表 pri（原来只换位置不动 pri ⇒ 保存后顺序回弹）
  majors.value = list.map((m, i) => ({ ...m, pri: i + 1 }));
}

// ===== 专业偏好（UAT-R5[(一)<2>]：新增嵌入列表，与地域偏好一致；行内大类→小类→专业三级级联）=====
function addMajor() {
  const maxPri = majors.value.reduce((mx, m) => Math.max(mx, m.pri ?? 0), 0);
  majors.value.push({ cat: '', conf: null as any, lvl: '', name: '', pri: maxPri + 1, sub: '' });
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
const SUB_BY_NAME = computed(() => {
  const map: Record<string, string> = {};
  for (const c of prefOptions.value.major_tree)
    for (const s of c.subs) for (const n of s.majors) map[n] = s.name;
  return map;
});
function majorSubText(m: MajorPreference) {
  return SUB_BY_NAME.value[m.name] ?? (m.cat ? dash(m.cat) : '—');
}

function removeMajor(index: number) {
  majors.value.splice(index, 1);
}

// ===== W14-1：树形展开 + 粒度推导 =====
const expandedNames = ref<Set<string>>(new Set());

const fullTree = computed(() => prefOptions.value.major_tree_full ?? []);

function childrenOf(m: MajorPreference) {
  const cat = fullTree.value.find((c) => c.name === m.cat || c.name === m.name);
  if (m.lvl === 'CA' && cat) {
    return cat.subs.map((s) => ({ label: s.name, count: `${s.majors.length} 个专业` }));
  }
  const sub = cat?.subs.find((s) => s.name === m.sub || s.name === m.name);
  if (m.lvl === 'SC' && sub) {
    return sub.majors.map((x) => ({ code: x.code, label: x.name }));
  }
  return [];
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
function onPickCat(m: MajorPreference) {
  m.sub = '';
  m.lvl = 'CA';
  m.name = m.cat;
}
function onPickSub(m: MajorPreference) {
  m.lvl = 'SC';
  m.name = m.sub;
}
function onPickMajor(m: MajorPreference) {
  if (m.name) m.lvl = 'EX';
}

function addRegion() {
  const maxPri = regions.value.reduce((m, r) => Math.max(m, r.pri ?? 0), 0);
  regions.value.push({ cty: null, lvl: '', pri: maxPri + 1, prv: '', rsn: '' });
}

function removeRegion(index: number) {
  regions.value.splice(index, 1);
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
  regions.value = list.map((r, i) => ({ ...r, pri: i + 1 }));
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
    <!-- W14-1：常驻保存栏（替换原来只在回写失败时出现的重试入口） -->
    <div
      v-if="dirtyCount > 0"
      class="sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-4 py-2.5 text-sm shadow-sm"
    >
      <span class="inline-block size-1.5 rounded-full bg-amber-500"></span>
      <span class="text-muted-foreground">
        有 <b class="text-amber-600">{{ dirtyCount }}</b> 处修改尚未保存
      </span>
      <span class="ml-auto flex items-center gap-2">
        <AButton :disabled="saving" @click="discardEdits">撤销修改</AButton>
        <AButton :loading="saving" type="primary" @click="saveManualEdits">
          保存偏好
        </AButton>
      </span>
    </div>
    <div
      v-if="savedHint"
      class="rounded border border-border bg-card px-3 py-2 text-sm text-muted-foreground"
    >
      {{ savedHint }}
    </div>
    <div
      v-if="writeBackFailed"
      class="flex items-center gap-3 rounded border border-border bg-card px-3 py-2 text-sm text-card-foreground"
    >
      <span>分析已完成，但档案回写失败，请重试保存。</span>
      <AButton :loading="saving" danger @click="saveManualEdits">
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
        <AButton :loading="analyzing" type="primary" @click="startAnalysis">
          执行 AI 分析
        </AButton>
      </div>
      <template v-if="hasResult">
      <div class="mb-2 text-sm text-muted-foreground">
        策略：{{ strategyLabel }}
        <template v-if="result">
          · 模型：{{ dash(result.metadata?.model) }}
          · 耗时：{{ typeof result.duration === 'number' ? `${result.duration.toFixed(2)} 秒` : '—' }}
        </template>
      </div>

      <ADescriptions :column="1" bordered size="middle">
        <ADescriptionsItem label="学校类型">
          <ATag v-if="prefs.sch_type" color="purple">{{ schType }}</ATag>
          <span v-else>—</span>
        </ADescriptionsItem>
        <ADescriptionsItem label="职业目标">
          <ATag v-if="prefs.career_goal" color="orange">{{ careerGoal }}</ATag>
          <span v-else>—</span>
        </ADescriptionsItem>
        <ADescriptionsItem label="风险承受">
          <ATag v-if="prefs.risk_tol" color="red">{{ riskTol }}</ATag>
          <span v-else>—</span>
        </ADescriptionsItem>
        <ADescriptionsItem label="分数要求">
          <template v-if="scoreReq">
            期望 {{ dash(scoreReq.exp_score) }} / 位次 {{ dash(scoreReq.exp_rank) }}
          </template>
          <template v-else>—</template>
        </ADescriptionsItem>
        <ADescriptionsItem label="特殊要求">
          <template v-if="specialReq.length > 0">{{ specialReqText }}</template>
          <template v-else>无</template>
        </ADescriptionsItem>
        <ADescriptionsItem label="约束条件">
          <template v-if="constraintReq">
            {{ constraintReq.target_region_only ? '仅限目标地区 ' : '' }}
            学费上限 {{ dash(constraintReq.tuition_max) }} {{ tuitionPrefText }}
          </template>
          <template v-else>—</template>
        </ADescriptionsItem>
      </ADescriptions>

      <!-- ① 候选维度偏好（W14-1）：供候选池自动预选，不参与方案正文 -->
      <div class="mt-4">
        <h3 class="mb-2 text-sm font-semibold">
          候选维度偏好
          <span class="ml-1 text-xs font-normal text-muted-foreground">
            供候选池「按条件筛选」自动预选
          </span>
        </h3>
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
              v-model:value="dimPref.education_level"
              :options="EDU_LEVEL_OPTIONS"
              allow-clear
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
            <span class="text-xs text-muted-foreground">收费标准（元/年）</span>
            <AInputNumber
              v-model:value="dimPref.tuition_max"
              :max="200000"
              :min="0"
              controls-position="right"
              placeholder="上限，不限则留空"
            />
          </div>
          <div class="flex flex-col gap-1">
            <span class="text-xs text-muted-foreground">招生计划下限（人）</span>
            <AInputNumber
              v-model:value="dimPref.planned_min"
              :min="0"
              controls-position="right"
              placeholder="不限则留空"
            />
          </div>
          <div class="flex flex-col gap-1">
            <span class="text-xs text-muted-foreground">
              其他
              <span class="ml-1 text-[10px] text-purple-600">AI 兜底</span>
            </span>
            <ASelect
              v-model:value="dimPref.other"
              :options="otherCandidates"
              allow-clear
              mode="tags"
              placeholder="不属于以上五项的自由偏好"
            />
          </div>
        </div>
        <p class="mt-2 text-xs text-muted-foreground">
          「其他」不参与候选池自动预选，仅作为全局指令的软约束上下文。
        </p>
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
              :filter-option="filterOption"
              :options="provinceOptions"
              placeholder="省份"
              show-search
              style="width: 130px"
              @change="() => (r.cty = null)"
            />
            <ASelect
              v-model:value="r.cty"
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
              controls-position="right"
              style="width: 72px"
            />
            <span class="ml-auto flex gap-2">
              <AButton :disabled="i === 0" @click="moveRegion(i, -1)">↑</AButton>
              <AButton :disabled="i === regions.length - 1" @click="moveRegion(i, 1)">
                ↓
              </AButton>
              <AButton danger @click="removeRegion(i)">删</AButton>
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
        <div class="divide-y divide-border rounded-lg border border-border">
          <div v-for="(m, i) in majors" :key="`${m.name}-${i}`">
            <div class="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
              <!-- 新增行：大类 → 小类 → 专业三级级联 -->
              <template v-if="!m.name">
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
                  size="small"
                  class="px-1"
                  @click="toggleExpand(m)"
                >
                  {{ isExpanded(m) ? '▾' : '▸' }}
                </AButton>
                <span v-else class="w-[22px]"></span>
                <ATag :color="m.lvl === 'CA' ? 'blue' : 'default'">
                  {{ m.lvl === 'CA' ? '大类' : m.lvl === 'SC' ? '小类' : '专业' }}
                </ATag>
                <span class="font-medium">{{ m.name }}</span>
                <span class="text-xs text-muted-foreground">{{ majorSubText(m) }}</span>
                <span class="text-xs text-muted-foreground">优先级 {{ m.pri }}</span>
              </template>
              <AInputNumber
                v-model:value="m.pri"
                :min="1"
                controls-position="right"
                style="width: 72px"
              />
              <span class="ml-auto flex gap-2">
                <AButton :disabled="i === 0" @click="moveMajor(i, -1)">↑</AButton>
                <AButton :disabled="i === majors.length - 1" @click="moveMajor(i, 1)">
                  ↓
                </AButton>
                <AButton danger @click="removeMajor(i)">删</AButton>
              </span>
            </div>
            <!-- 展开区：纯展示，不产生新条目 -->
            <div v-if="isExpanded(m)" class="border-t border-dashed border-border bg-muted/30">
              <div
                v-for="kid in childrenOf(m)"
                :key="kid.label"
                class="flex items-center gap-2 py-1 pl-11 pr-3 text-xs text-muted-foreground"
              >
                <span class="h-px w-2 shrink-0 bg-border"></span>
                <span>{{ kid.label }}</span>
                <span v-if="kid.code" class="ml-auto font-mono text-[11px]">{{ kid.code }}</span>
                <span v-else-if="kid.count" class="ml-auto">{{ kid.count }}</span>
              </div>
            </div>
          </div>
          <AEmpty
            v-if="majors.length === 0"
            :image="AEmpty.PRESENTED_IMAGE_SIMPLE"
            description="暂无专业偏好"
          />
        </div>
        <AButton class="mt-2" @click="addMajor">
          新增专业偏好（选到大类＝大类粒度，选到专业＝专业粒度）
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