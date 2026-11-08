<script setup lang="ts">
/**
 * M4-3-OC-9c 前端半 · 考情参数审定列表
 * FE-W6 收敛（设计文档 §4.1/§4.2）：
 *   - CS：结论态——只见组合级就绪卡（总数/自动/已审定/待人工/就绪度），无参数明细、无参数值、无操作按钮；
 *   - IA/SA：待办看板——默认筛「待人工」（N 项待处理），可切全部；列表收敛 5 列
 *     （参数中文 / 状态 / 建议值 / 生效值 / 操作）。顶替/审定值/审定人/理由列移除。
 * 数据：GET /workflow/api/exam-params/（响应固定三键 {count, combos, results}，无 success 包装）
 */
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { ComboStat, ExamYearParam, ParamStatus } from '#/api/workflow/exam-param';

import { computed, onMounted, ref, watch } from 'vue';

import { Page, useVbenModal } from '@vben/common-ui';
import { SlidersHorizontal } from '@vben/icons';
import { useUserStore } from '@vben/stores';

import { Button as AButton, Select as ASelect, TabPane as ATabPane, Tabs as ATabs, Tag as ATag, message } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getExamParamList, recalculateExamParams } from '#/api/workflow/exam-param';

import ReviewModalChild from './components/review-modal.vue';

defineOptions({ name: 'ExamYearParamReviewPage' });

/** 行 = 接口结构 + 前端派生中文名列（列渲染不再触碰英文键名） */
interface ExamRow extends ExamYearParam {
  param_label?: string;
}

const userStore = useUserStore();

// ===== 常量（必须齐 17 键，缺键回退原文；与 review-modal.vue 同步维护） =====
const PARAM_LABELS: Record<string, string> = {
  benke_line_rank: '本科线（对应位次）',
  benke_line_score: '本科线（分数）',
  benke_plan_delta: '近两年本科线位次差',
  fj_pu_plan: '福建省内公办专科招生计划',
  jc_plan_delta: '专科批招生计划增量',
  jc_plan_total: '专科批招生计划总数',
  k_conversion: '本专科招生计划变化率',
  k_plan_benke: '本科招生计划变化率',
  k_plan_zhuanke: '专科招生计划变化率',
  k_pop: '一分一段表人数变化率',
  pub_regular_rank: '福建省内公办专科常规专业参考位次',
  pub_low_rank: '福建省内公办专科专业最低参考位次',
  second_round_plan_delta: '本科批第二次征求志愿计划',
  pub_actual_low_rank: '福建省内公办专科专业实际录取最低位次',
  total_candidates: '一分一段表人数',
  ve_pub_avg_score: '福建省内公办专科各专业实际平均投档分',
  ve_pub_low_score: '福建省内公办专科各专业实际最低投档分',
};
/**
 * UAT-P[2]（Lzy 2026-11-08）：列表业务顺序。
 * 后端按 param_key 字母序返回，这里按「普通高考 15 项 → 高职分类 4 项」重排；
 * 缺键回退 99（排末尾，保证稳定）。
 */
const PARAM_ORDER: Record<string, number> = {
  // —— 普通高考（15）——
  benke_line_score: 1,
  benke_line_rank: 2,
  benke_plan_delta: 3,
  jc_plan_total: 4,
  fj_pu_plan: 5,
  jc_plan_delta: 6,
  k_plan_benke: 7,
  k_plan_zhuanke: 8,
  k_conversion: 9,
  total_candidates: 10,
  k_pop: 11,
  second_round_plan_delta: 12,
  pub_regular_rank: 13,
  pub_low_rank: 14,
  pub_actual_low_rank: 15,
  // —— 高职分类考试（4；沿用同一序号空间，保证组内顺序）——
  ve_pub_avg_score: 16,
  ve_pub_low_score: 17,
};

const EXAM_LABEL: Record<string, string> = {
  GK: '普通高考',
  VE: '高职分类考试',
};
const CAND_LABEL: Record<string, string> = {
  WL: '物理组',
  LS: '历史组',
  GS: '面向高中生类',
};
const STATUS_META: Record<ParamStatus, { color: string; text: string }> = {
  auto: { color: 'blue', text: '自动' },
  needs_mark: { color: 'orange', text: '待人工' },
  reviewed: { color: 'green', text: '已审定' },
};

function labelOf(r: ExamYearParam) {
  return PARAM_LABELS[r.param_key] ?? r.param_key;
}

function comboName(c: { admission_year: number; candidate_type: string; exam_type: string }) {
  return `${EXAM_LABEL[c.exam_type] ?? c.exam_type} / ${CAND_LABEL[c.candidate_type] ?? c.candidate_type} / ${c.admission_year}`;
}

// ===== 角色判定（CS 只读结论态；IA/SA/超管可审） =====
function getUserRoles(): string[] {
  const info: any = (userStore.userInfo as any)?.data ?? userStore.userInfo;
  if (Array.isArray(info?.groups) && info.groups.length > 0) {
    return info.groups;
  }
  return info?.role ? [info.role] : [];
}
const isSuperuser = computed(
  () => !!((userStore.userInfo as any)?.data ?? userStore.userInfo)?.is_superuser,
);
const canReview = computed(() => {
  const roles = getUserRoles();
  return (
    roles.includes('IA') || roles.includes('SA') || isSuperuser.value
  );
});

// ===== 组合统计（CS 结论卡 + IA/SA「待处理 N 项」；恒全表口径） =====
const combosStats = ref<ComboStat[]>([]);

async function loadCombos() {
  try {
    const res = await getExamParamList({});
    combosStats.value = res.combos ?? [];
  } catch {
    // 全局拦截器已提示；结论卡保持空态
  }
}
onMounted(() => {
  void loadCombos();
});

// ===== IA/SA 看板 =====
const combosOptions = ref<{ label: string; value: string }[]>([]);
const filter = ref<{ combo?: string; year: null | number }>({ year: null }); // UAT-R5[(二)]：首次载入后默认最新年

// UAT-R5[(二)]：「全部年份」选项删除；年份恒有值，下方组合 Tab 随年份收敛
const sortedYears = computed(() => [
  ...new Set(combosOptions.value.map((o) => Number(o.value.split('|')[2]))),
].sort((a, b) => b - a));

watch(sortedYears, (ys) => {
  if (filter.value.year == null && ys.length > 0) filter.value.year = ys[0]!;
});

const yearOptions = computed(() =>
  sortedYears.value.map((y) => ({ label: `${y}年`, value: y })),
);

function parseCombo(v?: string) {
  if (!v) return {};
  const [exam_type, candidate_type, admission_year] = v.split('|');
  return {
    exam_type,
    candidate_type,
    admission_year: Number(admission_year),
  };
}

// ===== 表格（无服务端分页，后端一次返全量；FE-W6 收敛为 5 列） =====
/**
 * UAT-N[8]：CS 只读 ⇒ 不渲染「操作」列（无审定、无重算入口）。
 * 返回 any[] 规避 VxeGrid 列类型泛型差异，避免 typecheck 新增错误。
 */
function buildColumns(withAction: boolean): any[] {
  const cols: any[] = [
    { field: 'param_label', minWidth: 200, title: '参数' },
    { field: 'status', slots: { default: 'status' }, title: '状态', width: 110 },
    { field: 'suggested_value', slots: { default: 'suggested' }, title: '建议值', width: 130 },
    { field: 'effective_value', slots: { default: 'effective' }, title: '生效值', width: 130 },
  ];
  if (withAction) {
    cols.push({
      align: 'center',
      field: 'action',
      fixed: 'right',
      slots: { default: 'action' },
      title: '操作',
      width: 200,
    });
  }
  return cols;
}
const gridOptions: VxeTableGridOptions<ExamRow> = {
  border: true,
  columns: buildColumns(canReview.value),
  emptyText: '暂无待处理参数',
  // 🔴 后端一次返全量（15 行），无分页参数
  pagerConfig: { enabled: false },
  proxyConfig: {
    ajax: {
      query: async () => {
        try {
          // 🔴 自举：vxe 首查早于 combos 返回（实测竞态），必须在 query 内先定组合
          if (!filter.value.combo) {
            const boot = await getExamParamList({});
            if (boot.combos?.length) {
              combosStats.value = boot.combos;
              combosOptions.value = boot.combos.map((c) => ({
                label: `${comboName(c)}（${c.total}）`,
                value: `${c.exam_type}|${c.candidate_type}|${c.admission_year}`,
              }));
              const firstKey = combosOptions.value[0]?.value ?? '';
              if (firstKey) {
                filter.value.combo = firstKey;
                activeCombo.value = firstKey;
              }
            }
          }
          const res = await getExamParamList({
            ...parseCombo(filter.value.combo),

          });
          if (res.combos?.length) {
            combosStats.value = res.combos;
            combosOptions.value = res.combos.map((c) => ({
              label: `${comboName(c)}（${c.total}）`,
              value: `${c.exam_type}|${c.candidate_type}|${c.admission_year}`,
            }));
          }
          // 🔴 UAT-P[2]：按业务顺序排列（后端 Meta.ordering 是 param_key 字母序，不能直接用）
          const ordered = [...(res.results ?? [])].sort(
            (a, b) => (PARAM_ORDER[a.param_key] ?? 99) - (PARAM_ORDER[b.param_key] ?? 99),
          );
          return {
            items: ordered.map((r) => ({ ...r, param_label: labelOf(r) })),
            total: res.count ?? 0,
          };
        } catch {
          // 错误由全局拦截器弹，grid 不能卡 loading
          return { items: [], total: 0 };
        }
      },
    },
  },
  rowConfig: { keyField: 'id' },
};
const [Grid, gridApi] = useVbenVxeGrid({ gridOptions });

// UAT-N[8]：角色信息异步就绪时重建列（CS ⇒ 收起操作列）
watch(canReview, (v) => {
  gridApi.setGridOptions({ columns: buildColumns(v) });
});

// ===== UAT-N[6]：重算下沉到行（人工录入键无算法，不给重算入口） =====
const MANUAL_KEYS = new Set(['second_round_plan_delta']);
const recalcId = ref<null | number>(null);
async function doRecalcRow(row: ExamRow) {
  if (recalcId.value != null) return;
  recalcId.value = row.id;
  try {
    const res = await recalculateExamParams({
      candidate_type: row.candidate_type,
      exam_type: row.exam_type,
      param_key: row.param_key,
      year: row.admission_year,
    });
    message.success(`已重算：${res.updated} 项`);
    await gridApi.reload();
    await loadCombos();
  } catch {
    // 失败提示由全局拦截器弹
  } finally {
    recalcId.value = null;
  }
}

// ===== 组合分组（IA/SA：顶部 Tab 分治；无跨组合视图，恒落具体组合） =====
const comboTabs = computed(() =>
  combosOptions.value
    .filter(
      (o) =>
        filter.value.year == null ||
        Number(o.value.split('|')[2]) === filter.value.year,
    )
    .map((o) => ({ key: o.value, label: o.label })),
);
const activeCombo = ref<string>('');
function onComboChange(key: string) {
  activeCombo.value = key ?? '';
  filter.value.combo = activeCombo.value;
  void gridApi.reload();
}

/**
 * 🔴 删「全部组合」后必补：组合列表就绪即落第一个组合。
 * 否则首屏 filter.combo 为空 ⇒ 后端返回全量 21 行待人工，与「已删跨组合视图」自相矛盾。
 * 本 watch 在 gridApi 之后定义，immediate 时列表为空会直接 return，等 query 回填后再设值并 reload。
 */
watch(
  comboTabs,
  (tabs) => {
    if (tabs.length === 0) return;
    if (tabs.some((t) => t.key === activeCombo.value)) return;
    const first = tabs[0];
    if (!first) return;
    activeCombo.value = first.key;
    filter.value.combo = first.key;
    void gridApi.reload();
  },
  { immediate: true },
);



// ===== 审定弹窗（connectedComponent 范式） =====
const [ReviewModal, reviewModalApi] = useVbenModal({
  connectedComponent: ReviewModalChild,
});
function openReview(row: ExamRow) {
  reviewModalApi
    .setData({
      canReview: canReview.value,
      isSuperuser: isSuperuser.value,
      onReviewed: async () => {
        await gridApi.reload();
        await loadCombos();
      },
      row,
    })
    .open();
}

// ===== 三值渲染：null 一律「—」，禁显示 undefined/NaN/0 =====
function formatValue(v: null | number | undefined) {
  return v == null ? '—' : String(v);
}
</script>

<template>
  <Page
    content-class="p-6"
    title="考情参数审定"
  >
    <div class="rounded-lg border border-border bg-card">
      <!-- 卡头：左标题 + 右状态 Segmented -->
      <div
        class="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3"
      >
        <h2 class="flex items-center gap-2 text-base font-semibold">
          <SlidersHorizontal :size="16" />
          组合筛选
        </h2>
        <div class="flex items-center gap-2">
          <ASelect v-model:value="filter.year" :options="yearOptions" style="width: 140px" />
        </div>
      </div>

      <!-- 组合 Tab（卡片式） -->
      <div class="px-5 pt-3">
        <ATabs
          v-model:active-key="activeCombo"
          type="card"
          @change="onComboChange"
        >
          <ATabPane v-for="t in comboTabs" :key="t.key" :tab="t.label" />
        </ATabs>
      </div>

      <!-- 表格（与筛选同卡，融为一体） -->
      <div class="p-5">
        <Grid>
          <template #status="{ row }">
            <ATag :color="STATUS_META[(row as ExamRow).status].color">
              {{ STATUS_META[(row as ExamRow).status].text }}
            </ATag>
          </template>
          <template #suggested="{ row }">
            <span
              :class="
                (row as ExamRow).suggested_value == null
                  ? 'text-muted-foreground'
                  : ''
              "
            >
              {{ formatValue((row as ExamRow).suggested_value) }}
            </span>
          </template>
          <template #effective="{ row }">
            <span class="font-medium">
              {{ formatValue((row as ExamRow).effective_value) }}
            </span>
          </template>
          <template #action="{ row }">
            <div class="flex items-center justify-center gap-2">
              <AButton
                v-if="!MANUAL_KEYS.has((row as ExamRow).param_key)"
                danger
                ghost
                size="small"
                :loading="recalcId === (row as ExamRow).id"
                @click="doRecalcRow(row as ExamRow)"
              >
                重算
              </AButton>
              <AButton
                size="small"
                :type="(row as ExamRow).status === 'reviewed' ? 'default' : 'primary'"
                @click="openReview(row as ExamRow)"
              >
                {{ (row as ExamRow).status === 'reviewed' ? '重审' : '审定' }}
              </AButton>
            </div>
          </template>
        </Grid>
      </div>
    </div>
    <ReviewModal />
  </Page>
</template>