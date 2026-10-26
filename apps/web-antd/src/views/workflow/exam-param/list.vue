<script setup lang="ts">
/**
 * M4-3-OC-9c 前端半 · 考情参数审定列表
 * 路由：/workflow/exam-params（由 router/routes/modules/workflow.ts 本地生成，frontend 权限模式）
 * 数据：GET /workflow/api/exam-params/（后端 c092cf4 验收；响应固定三键 {count, combos, results}，无 success 包装）
 * 角色：CS 只读（可看依据，录入区禁用）；IA/SA 可审（POST /exam-params/{id}/review/）
 */
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { ComboStat, ExamYearParam, ParamStatus } from '#/api/workflow/exam-param';

import { computed, ref } from 'vue';

import { Page, useVbenModal } from '@vben/common-ui';
import { useUserStore } from '@vben/stores';

import { Button as AButton, Tag as ATag } from 'ant-design-vue';

import { useVbenForm } from '#/adapter/form';
import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getExamParamList } from '#/api/workflow/exam-param';

import ReviewModalChild from './components/review-modal.vue';

defineOptions({ name: 'ExamYearParamReviewPage' });

const userStore = useUserStore();

// ===== 常量（必须齐 15 键，缺键回退原文） =====
const PARAM_LABELS: Record<string, string> = {
  benke_line_rank: '本科线位次',
  benke_line_score: '本科线分数',
  benke_plan_delta: '本科计划增量',
  fj_pu_plan: '福建物理组计划',
  jc_plan_delta: '专科计划增量',
  jc_plan_total: '专科计划总数',
  k_conversion: '换算系数 k',
  k_pop: '人口系数 k',
  pub_regular_rank: '公办常规位次',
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

// ===== 角色判定（CS 只读；IA/SA/超管可审） =====
function getUserRoles(): string[] {
  const info: any = (userStore.userInfo as any)?.data ?? userStore.userInfo;
  if (Array.isArray(info?.groups) && info.groups.length > 0) {
    return info.groups;
  }
  return info?.role ? [info.role] : [];
}
const canReview = computed(() => {
  const roles = getUserRoles();
  return (
    roles.includes('IA') ||
    roles.includes('SA') ||
    !!((userStore.userInfo as any)?.data ?? userStore.userInfo)?.is_superuser
  );
});

// ===== 组合选择器：由后端 combos 驱动（恒全表统计，不受筛选影响） =====
const combosOptions = ref<{ label: string; value: string }[]>([]);
const combosStats = ref<ComboStat[]>([]);
const filter = ref<{ combo?: string }>({}); // combo 形如 "GK|WL|2026"

function parseCombo(v?: string) {
  if (!v) return {};
  const [exam_type, candidate_type, admission_year] = v.split('|');
  return {
    exam_type,
    candidate_type,
    admission_year: Number(admission_year),
  };
}

// ===== 表格（无服务端分页，后端一次返全量） =====
const gridOptions: VxeTableGridOptions<ExamYearParam> = {
  border: true,
  columns: [
    {
      field: 'param_key',
      minWidth: 180,
      title: '参数',
      slots: { default: 'paramKey' },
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
      field: 'reviewed_value',
      width: 130,
      title: '审定值',
      slots: { default: 'reviewed' },
    },
    {
      field: 'effective_value',
      width: 130,
      title: '生效值',
      slots: { default: 'effective' },
    },
    {
      field: 'fallback',
      width: 90,
      title: '顶替',
      slots: { default: 'fallback' },
    },
    {
      field: 'reviewed_by_name',
      width: 110,
      title: '审定人',
      formatter: ({ cellValue }) => cellValue ?? '—',
    },
    { field: 'note', minWidth: 160, title: '理由', showOverflow: 'tooltip' },
    {
      field: 'action',
      fixed: 'right',
      width: 130,
      title: '操作',
      slots: { default: 'action' },
    },
  ],
  emptyText: '暂无考情参数',
  // 🔴 后端一次返全量（15 行），无分页参数
  pagerConfig: { enabled: false },
  proxyConfig: {
    ajax: {
      query: async () => {
        try {
          const res = await getExamParamList(parseCombo(filter.value.combo));
          // combos 恒全表 ⇒ 选择器只在这里建一次
          if (res.combos?.length) {
            combosStats.value = res.combos;
            combosOptions.value = [
              { label: '全部组合', value: '' },
              ...res.combos.map((c) => ({
                label: `${EXAM_LABEL[c.exam_type] ?? c.exam_type} / ${CAND_LABEL[c.candidate_type] ?? c.candidate_type} / ${c.admission_year}（${c.total}）`,
                value: `${c.exam_type}|${c.candidate_type}|${c.admission_year}`,
              })),
            ];
          }
          return { items: res.results ?? [], total: res.count ?? 0 };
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

// ===== 组合筛选表单（options 随 combos 响应动态刷新） =====
const [QueryForm] = useVbenForm({
  collapsed: false,
  handleSubmit: onSubmit,
  layout: 'horizontal',
  schema: [
    {
      component: 'Select',
      componentProps: () => ({
        allowClear: true,
        options: combosOptions.value,
        placeholder: '全部组合',
      }),
      fieldName: 'combo',
      label: '组合',
    },
  ],
  wrapperClass: 'grid-cols-1 md:grid-cols-4',
});

async function onSubmit(values: Record<string, any>) {
  filter.value.combo = values.combo ?? '';
  await gridApi.reload();
}

// ===== 审定弹窗（connectedComponent 范式） =====
const [ReviewModal, reviewModalApi] = useVbenModal({
  connectedComponent: ReviewModalChild,
});
function openReview(row: ExamYearParam) {
  reviewModalApi
    .setData({
      canReview: canReview.value,
      onReviewed: () => gridApi.reload(),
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
    description="依据算式逐条审定考情参数；CS 只读可看依据，IA / SA 可审定"
    title="考情参数审定"
  >
    <!-- 组合筛选 -->
    <div class="mb-6 rounded-lg bg-white shadow">
      <div class="border-b px-6 py-4">
        <h2 class="flex items-center text-lg font-semibold">
          <i class="lucide-sliders-horizontal mr-2"></i>
          组合筛选
        </h2>
      </div>
      <div class="p-6">
        <QueryForm />
      </div>
    </div>

    <!-- 参数列表 -->
    <div class="rounded-lg bg-white shadow">
      <div class="p-6">
        <Grid>
          <template #paramKey="{ row }">
            <div class="font-medium">
              {{ PARAM_LABELS[(row as ExamYearParam).param_key] ?? (row as ExamYearParam).param_key }}
            </div>
            <div class="text-xs text-gray-400">
              {{ (row as ExamYearParam).param_key }}
            </div>
          </template>
          <template #status="{ row }">
            <ATag :color="STATUS_META[(row as ExamYearParam).status].color">
              {{ STATUS_META[(row as ExamYearParam).status].text }}
            </ATag>
          </template>
          <template #suggested="{ row }">
            <span
              :class="
                (row as ExamYearParam).suggested_value == null
                  ? 'text-gray-400'
                  : ''
              "
            >
              {{ formatValue((row as ExamYearParam).suggested_value) }}
            </span>
          </template>
          <template #reviewed="{ row }">
            <span
              :class="
                (row as ExamYearParam).reviewed_value == null
                  ? 'text-gray-400'
                  : ''
              "
            >
              {{ formatValue((row as ExamYearParam).reviewed_value) }}
            </span>
          </template>
          <template #effective="{ row }">
            <span class="font-medium">
              {{ formatValue((row as ExamYearParam).effective_value) }}
            </span>
          </template>
          <template #fallback="{ row }">
            <ATag v-if="(row as ExamYearParam).fallback" color="red">沿用</ATag>
            <span v-else class="text-gray-400">—</span>
          </template>
          <template #action="{ row }">
            <AButton
              size="small"
              type="link"
              @click="openReview(row as ExamYearParam)"
            >
              {{
                canReview
                  ? (row as ExamYearParam).status === 'reviewed'
                    ? '重审'
                    : '审定'
                  : '查看依据'
              }}
            </AButton>
          </template>
        </Grid>
      </div>
    </div>
    <ReviewModal />
  </Page>
</template>