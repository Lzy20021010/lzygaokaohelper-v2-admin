<script setup lang="ts">
/**
 * M4-3-OC-9c 前端半 · 考情参数审定列表
 * FE-W6 收敛（设计文档 §4.1/§4.2）：
 *   - CS：结论态——只见组合级就绪卡（总数/自动/已审定/待人工/就绪度），无参数明细、无参数值、无操作按钮；
 *   - IA/SA：待办看板——默认筛「待人工」（N 项待处理），可切全部；列表收敛 5 列
 *     （参数中文 / 状态 / 建议值 / 生效值 / 操作）。顶替/审定值/审定人/理由列移除，
 *     技术细节全部收进弹窗「技术详情」折叠面板（能力不删）。
 * 数据：GET /workflow/api/exam-params/（响应固定三键 {count, combos, results}，无 success 包装）
 */
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { ComboStat, ExamYearParam, ParamStatus } from '#/api/workflow/exam-param';

import { computed, onMounted, ref, watch } from 'vue';

import { Page, useVbenModal } from '@vben/common-ui';
import { ClipboardCheck, SlidersHorizontal } from '@vben/icons';
import { useUserStore } from '@vben/stores';

import { Button as AButton, Segmented as ASegmented, TabPane as ATabPane, Tabs as ATabs, Tag as ATag } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getExamParamList } from '#/api/workflow/exam-param';

import ReviewModalChild from './components/review-modal.vue';

defineOptions({ name: 'ExamYearParamReviewPage' });

/** 行 = 接口结构 + 前端派生中文名列（列渲染不再触碰英文键名） */
interface ExamRow extends ExamYearParam {
  param_label?: string;
}

const userStore = useUserStore();

// ===== 常量（必须齐 15 键，缺键回退原文；与 review-modal.vue 同步维护） =====
const PARAM_LABELS: Record<string, string> = {
  benke_line_rank: '本科线位次',
  benke_line_score: '本科线分数',
  benke_plan_delta: '本科计划增量',
  fj_pu_plan: '福建物理组计划',
  jc_plan_delta: '专科计划增量',
  jc_plan_total: '专科计划总数',
  k_conversion: '换算系数 k',
  k_pop: '人口系数 k',
  pub_regular_rank: '公办院校·常规专业·常规位次（参考）',
  second_round_plan_delta: '二轮计划增量',
  tier_boundary: '梯度边界',
  total_candidates: '考生总数',
  ve_priv_low_score: '高职民办最低分',
  ve_pub_avg_score: '高职公办平均分',
  ve_pub_low_score: '高职公办最低分',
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
const totalNeedsMark = computed(() =>
  combosStats.value.reduce((s, c) => s + (c.n_needs_mark ?? 0), 0),
);

async function loadCombos() {
  try {
    const res = await getExamParamList({});
    combosStats.value = res.combos ?? [];
  } catch {
    // 全局拦截器已提示；结论卡保持空态
  }
}

// ===== CS 只读明细：已审定参数（D1，只读，无任何操作按钮） =====
const csReviewedRows = ref<ExamRow[]>([]);
async function loadReviewedRows() {
  try {
    const res = await getExamParamList({});
    csReviewedRows.value = (res.results ?? [])
      .filter((r) => r.status === 'reviewed')
      .map((r) => ({ ...r, param_label: labelOf(r) }));
  } catch {
    // 全局拦截器已提示；明细保持空态
  }
}
onMounted(() => {
  void loadCombos();
  void loadReviewedRows();
});

// ===== IA/SA 看板 =====
const combosOptions = ref<{ label: string; value: string }[]>([]);
const filter = ref<{ combo?: string; status: 'all' | 'needs_mark' }>({ status: 'needs_mark' }); // 默认待办看板

// 状态筛选（Segmented）：待处理项数取全表口径 totalNeedsMark
const statusOptions = computed(() => [
  { label: `待处理 ${totalNeedsMark.value} 项`, value: 'needs_mark' as const },
  { label: '全部', value: 'all' as const },
]);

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
const gridOptions: VxeTableGridOptions<ExamRow> = {
  border: true,
  columns: [
    {
      field: 'param_label',
      minWidth: 200,
      title: '参数',
    },
    {
      field: 'status',
      width: 110,
      title: '状态',
      slots: { default: 'status' },
    },
    {
      field: 'suggested_value',
      width: 130,
      title: '建议值',
      slots: { default: 'suggested' },
    },
    {
      field: 'effective_value',
      width: 130,
      title: '生效值',
      slots: { default: 'effective' },
    },
    {
      field: 'action',
      fixed: 'right',
      width: 130,
      title: '操作',
      slots: { default: 'action' },
    },
  ],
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
            ...(filter.value.status === 'needs_mark' ? { status: 'needs_mark' as const } : {}),
          });
          if (res.combos?.length) {
            combosStats.value = res.combos;
            combosOptions.value = res.combos.map((c) => ({
              label: `${comboName(c)}（${c.total}）`,
              value: `${c.exam_type}|${c.candidate_type}|${c.admission_year}`,
            }));
          }
          return {
            items: (res.results ?? []).map((r) => ({ ...r, param_label: labelOf(r) })),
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

// ===== 组合分组（IA/SA：顶部 Tab 分治；无跨组合视图，恒落具体组合） =====
const comboTabs = computed(() =>
  combosOptions.value.map((o) => ({ key: o.value, label: o.label })),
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

async function onStatusChange(v: 'all' | 'needs_mark') {
  filter.value.status = v;
  await gridApi.reload();
}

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
    :description="
      canReview
        ? 'IA / SA 待办看板：默认展示待人工参数，逐条审定；技术细节见弹窗底部「技术详情」'
        : 'CS 结论态：仅展示各组合数据就绪度；参数审定由 IA / SA 完成'
    "
    title="考情参数审定"
  >
    <!-- ===== CS：组合级结论卡（无明细、无数值、无操作） ===== -->
    <template v-if="!canReview">
      <div class="rounded-lg border border-border bg-card p-5">
        <h2 class="mb-4 flex items-center gap-2 text-base font-semibold">
          <ClipboardCheck :size="16" />
          数据就绪总览
        </h2>
        <table class="w-full border-collapse text-sm">
          <thead>
            <tr class="border-b border-border bg-muted text-left">
              <th class="p-2">组合</th>
              <th class="p-2">参数总数</th>
              <th class="p-2">自动</th>
              <th class="p-2">已审定</th>
              <th class="p-2">待人工</th>
              <th class="p-2">就绪度</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="c in combosStats"
              :key="`${c.exam_type}-${c.candidate_type}-${c.admission_year}`"
              class="border-b border-border"
            >
              <td class="p-2">{{ comboName(c) }}</td>
              <td class="p-2">{{ c.total }}</td>
              <td class="p-2">{{ c.n_auto }}</td>
              <td class="p-2">{{ c.n_reviewed }}</td>
              <td class="p-2">{{ c.n_needs_mark }}</td>
              <td class="p-2">
                <ATag v-if="c.n_needs_mark === 0" color="green">数据就绪</ATag>
                <ATag v-else color="orange">{{ c.n_needs_mark }} 项待审定</ATag>
              </td>
            </tr>
            <tr v-if="combosStats.length === 0">
              <td class="p-4 text-center text-muted-foreground" colspan="6">暂无组合数据</td>
            </tr>
          </tbody>
        </table>
        <div
          v-if="totalNeedsMark > 0"
          class="mt-4 rounded border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning"
        >
          {{ totalNeedsMark }} 项参数待审定，可能影响梯度测算准确性，已通知 IA。
        </div>
      </div>

      <!-- D1：CS 已审定参数只读明细（无任何操作按钮） -->
      <div class="mt-4 rounded-lg border border-border bg-card p-5">
        <h2 class="mb-4 flex items-center gap-2 text-base font-semibold">
          <ClipboardCheck :size="16" />
          已审定参数明细
        </h2>
        <table class="w-full border-collapse text-sm">
          <thead>
            <tr class="border-b border-border bg-muted text-left">
              <th class="p-2">组合</th>
              <th class="p-2">参数</th>
              <th class="p-2">建议值</th>
              <th class="p-2">生效值</th>
              <th class="p-2">审定人</th>
              <th class="p-2">审定时间</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in csReviewedRows" :key="r.id" class="border-b border-border">
              <td class="p-2">{{ comboName(r) }}</td>
              <td class="p-2">{{ r.param_label }}</td>
              <td class="p-2">{{ formatValue(r.suggested_value) }}</td>
              <td class="p-2">{{ formatValue(r.effective_value) }}</td>
              <td class="p-2">{{ formatValue(r.reviewed_by_name) }}</td>
              <td class="p-2">{{ formatValue(r.reviewed_at) }}</td>
            </tr>
            <tr v-if="csReviewedRows.length === 0">
              <td class="p-4 text-center text-muted-foreground" colspan="6">暂无已审定参数</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <!-- ===== IA/SA：待办看板（组合筛选 / 状态 / 表格 同一卡片） ===== -->
    <template v-else>
      <div class="rounded-lg border border-border bg-card">
        <!-- 卡头：左标题 + 右状态 Segmented -->
        <div
          class="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3"
        >
          <h2 class="flex items-center gap-2 text-base font-semibold">
            <SlidersHorizontal :size="16" />
            组合筛选
          </h2>
          <ASegmented
            v-model:value="filter.status"
            :options="statusOptions"
            size="small"
            @change="(v) => onStatusChange(v as 'all' | 'needs_mark')"
          />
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
              <AButton
                size="small"
                type="link"
                @click="openReview(row as ExamRow)"
              >
                {{
                  (row as ExamRow).status === 'reviewed' ? '重审' : '审定'
                }}
              </AButton>
            </template>
          </Grid>
        </div>
      </div>
    </template>
    <ReviewModal />
  </Page>
</template>