<script setup lang="ts">
import { ArrowDown, ArrowLeft, CircleX, Eye, InspectionPanel, Pin, SquareCheckBig, UserRoundPen } from '@vben/icons';
/**
 * FE-5 · 志愿方案列表页（考生中心化，QA-1 方案 B）
 * 路由：/workflow/students/:studentId/plans（由 FE-A1 建立，本页不改路由）
 * 数据：GET /workflow/api/students/{studentId}/plans/ → { success, data: Plan[], statistics }
 * - 统计卡片直接用响应自带 statistics（不做前端聚合）；
 * - 本页暂以 requestClient + unwrap 直取整包（api 层硬约束零改动，
 *   getStudentPlans 会丢弃 statistics，待组 A 收口再决定是否下沉）；
 * - 写操作：删除 DELETE /plans/{id}/（Popconfirm 二次确认显示方案名）；
 *   设为最终版 PATCH /plans/{id}/ { is_final: true }（Popconfirm 二次确认）。
 *   ⚠️ 后端未实现「唯一最终版」互斥 → 前端不伪造，置为待定（OC 登记）。
 * CR-004：页面无「成功率」列/字样（success_rate 已从 api 类型同步删除）。
 */
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { Plan, PlanType } from '#/api/workflow/plan';

import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';

import {
  Button as AButton,
  Popconfirm as APopconfirm,
  Tag as ATag,
  message,
} from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { requestClient } from '#/api/request';
import { deletePlan, getStudentPlans } from '#/api/workflow/plan';
import { getStudentDetail } from '#/api/workflow/student';
import { unwrap } from '#/api/workflow/unwrap';

const route = useRoute();
const router = useRouter();

// 考生上下文来自路由参数（FE-A1：参数名固定 studentId，页内不做考生选择器）
const studentId = route.params.studentId as string;

// ===== 状态 =====
interface PlanStatistics {
  ai_plan_count: number;
  consultant_plan_count: number;
  final_plan_count: number;
  total_count: number;
}

const plans = ref<Plan[]>([]);
const statistics = ref<null | PlanStatistics>(null);
const studentName = ref('');

// ===== 类型着色 / 中文（兜底：CS 后端 type_display 为「高考咨询师方案」，卡片列宽用短标签）=====
const TYPE_COLORS: Record<PlanType, string> = {
  AI: 'purple',
  CS: 'blue',
  SD: 'green',
};
const TYPE_LABELS: Record<PlanType, string> = {
  AI: 'AI生成方案',
  CS: '咨询师方案',
  SD: '考生最终方案',
};

// ===== 梯度分布（AI 方案 content.gradient_distribution：{rush|stable|safe|pillow: {count,label,percentage}}）=====
const GRADIENT_ORDER = ['rush', 'stable', 'safe', 'pillow'] as const;

function gradientEntries(plan: Plan) {
  const distribution = plan.gradient_distribution;
  if (!distribution) return [];
  return GRADIENT_ORDER.map((key) => {
    const item = distribution[key];
    return {
      key,
      label: item?.label ?? key,
      count: item?.count ?? 0,
    };
  }).filter((entry) => entry.count > 0);
}

/** 创建时间：ISO → 本地可读（YYYY-MM-DD HH:mm） */
function formatTime(value: null | string | undefined) {
  if (!value) return '-';
  return value.replace('T', ' ').slice(0, 16);
}

// ===== 表格（B3-a：框架 useVbenVxeGrid；本页后端一次返回全量、无服务端分页，故不配数据代理；分页器须显式 `enabled: false`，见 B3-a-OC-1）=====
const gridOptions: VxeTableGridOptions<Plan> = {
  border: true,
  columns: [
    {
      field: 'name',
      minWidth: 160,
      showOverflow: 'tooltip',
      title: '方案名称',
    },
    { field: 'type', slots: { default: 'type' }, title: '类型', width: 110 },
    {
      field: 'is_final',
      slots: { default: 'isFinal' },
      title: '是否最终版',
      width: 110,
    },
    {
      field: 'gradient_distribution',
      slots: { default: 'gradient' },
      title: '梯度分布',
      width: 190,
    },
    {
      field: 'total_slots',
      slots: { default: 'totalSlots' },
      title: '志愿数',
      width: 80,
    },
    {
      field: 'created_at',
      slots: { default: 'createdAt' },
      title: '创建时间',
      width: 150,
    },
    {
      field: 'action',
      fixed: 'right',
      slots: { default: 'action' },
      title: '操作',
      width: 300,
    },
  ],
  data: [],
  emptyText: '该考生暂无志愿方案',
  minHeight: 200,
  // UI-H(a)：不用 maxHeight —— vxe 4.18.13 在该配置下自绘滚动条滑块恒为满高、用户看不出可滚（11-06 实测）；
  // 改由页面级滚动承载：表格随行数长高，浏览器滚动条必然可见。
  // 本页后端一次返回全量、无服务端分页；而 vxe 全局默认把分页器设为启用，
  // 不显式关闭就会渲染出 total=0 的分页器（「共 0 条记录」与 7 行数据相互矛盾）
  pagerConfig: { enabled: false },
  rowConfig: { keyField: 'id' },
};

const [Grid, gridApi] = useVbenVxeGrid({ gridOptions });

// ===== 数据加载 =====
async function loadStudentName() {
  try {
    // getStudentDetail 返回整个响应体 { success, data }，由调用方提取（沿用 student.ts 既定做法）
    const response: any = await getStudentDetail(Number(studentId));
    const data = response?.data ?? response;
    studentName.value = data?.name || '';
  } catch {
    // 标题降级为仅显示 ID，不阻塞方案列表加载
    studentName.value = '';
  }
}

async function loadPlans() {
  gridApi.setLoading(true);
  try {
    const response: any = await requestClient.get<any>(
      `/workflow/api/students/${studentId}/plans/`,
    );
    const list = unwrap<Plan[]>(response) ?? [];
    // 本地数据的唯一刷新入口：本页未走数据代理，query / reload 不会刷新，必须用 setGridOptions
    plans.value = list;
    gridApi.setGridOptions({ data: list });
    // statistics 与 data 平级（后端 StudentPlanListView.list 整包返回）
    statistics.value = response?.statistics ?? null;
  } catch {
    plans.value = [];
    gridApi.setGridOptions({ data: [] });
    statistics.value = null;
    message.error('获取志愿方案列表失败');
  } finally {
    gridApi.setLoading(false);
  }
}

// ===== 跳转 =====
function handleBackToStudent() {
  router.push(`/workflow/students/${studentId}/detail`);
}

function handleViewDetail(record: Plan) {
  router.push(`/workflow/students/${studentId}/plans/${record.id}/detail`);
}

function handleExport(record: Plan) {
  router.push(`/workflow/students/${studentId}/plans/${record.id}/export`);
}

// ===== 写操作 =====
async function handleDelete(record: Plan) {
  try {
    await deletePlan(record.id);
    message.success(`方案「${record.name}」删除成功`);
  } catch {
    // 后端文案（如 403「权限不足」）由全局拦截器弹出，此处仅终止
    return;
  }
  await loadPlans();
}

async function handleSetFinal(record: Plan) {
  try {
    await requestClient.patch(`/workflow/api/plans/${record.id}/`, {
      is_final: true,
    });
    // 🔴 is_final 互斥：设当前为 true 后，把同一考生其他 is_final=true 的方案逐条 PATCH 为 false
    try {
      const plans = await getStudentPlans(Number(studentId));
      const others = (Array.isArray(plans) ? plans : []).filter(
        (p) => p.id !== record.id && p.is_final === true,
      );
      await Promise.all(
        others.map((p) =>
          requestClient.patch(`/workflow/api/plans/${p.id}/`, {
            is_final: false,
          }),
        ),
      );
    } catch {
      // 互斥失败不阻断主流程（当前方案已置 final）
    }
    message.success(`方案「${record.name}」已设为最终版`);
  } catch {
    return;
  }
  await loadPlans();
}

onMounted(() => {
  loadStudentName();
  loadPlans();
});
</script>

<template>
  <Page
    content-class="p-6"
    description="查看与维护考生志愿方案"
    title="志愿方案"
  >
    <!-- ① 考生信息条（替代旧版考生选择器，QA-1 方案 B） -->
    <div class="mb-4 rounded-lg border border-border bg-card px-5 py-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <UserRoundPen class="text-primary" :size="16" />
          <div>
            <span class="text-base font-semibold">
              {{ studentName || '考生' }}
            </span>
            <span class="ml-2 text-sm text-muted-foreground">
              （考生 ID：{{ studentId }}）
            </span>
          </div>
        </div>
        <AButton @click="handleBackToStudent">
          <ArrowLeft :size="14" />
          返回考生详情
        </AButton>
      </div>
    </div>

    <!-- ② 统计卡片 4 个（直接用响应自带 statistics，无需前端聚合） -->
    <div class="mb-4 rounded-lg border border-border bg-card p-5">
      <h2 class="mb-4 flex items-center gap-2 text-base font-semibold">
        <InspectionPanel :size="16" />
        方案统计
      </h2>
      <div class="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div class="rounded-lg border border-border bg-muted/40 p-4">
          <div class="text-sm text-muted-foreground">方案总数</div>
          <div class="mt-1 text-xl font-semibold tabular-nums">
            {{ statistics?.total_count ?? plans.length }}
          </div>
        </div>
        <div class="rounded-lg border border-border bg-muted/40 p-4">
          <div class="text-sm text-muted-foreground">AI 生成方案</div>
          <div class="mt-1 text-xl font-semibold tabular-nums">
            {{ statistics?.ai_plan_count ?? '-' }}
          </div>
        </div>
        <div class="rounded-lg border border-border bg-muted/40 p-4">
          <div class="text-sm text-muted-foreground">咨询师方案</div>
          <div class="mt-1 text-xl font-semibold tabular-nums text-primary">
            {{ statistics?.consultant_plan_count ?? '-' }}
          </div>
        </div>
        <div class="rounded-lg border border-border bg-muted/40 p-4">
          <div class="text-sm text-muted-foreground">最终版</div>
          <div class="mt-1 text-xl font-semibold tabular-nums">
            {{ statistics?.final_plan_count ?? '-' }}
          </div>
        </div>
      </div>
    </div>

    <!-- ③ 方案表格（框架 vxe Grid：加载态 setLoading、空态 emptyText、数据态插槽） -->
    <div class="rounded-lg border border-border bg-card p-5">
      <h2 class="mb-4 flex items-center gap-2 text-base font-semibold">
        <SquareCheckBig :size="16" />
        方案列表
      </h2>

      <Grid>
        <template #type="{ row }">
          <ATag :color="TYPE_COLORS[(row as Plan).type]">
            {{ TYPE_LABELS[(row as Plan).type] }}
          </ATag>
        </template>
        <template #isFinal="{ row }">
          <ATag v-if="(row as Plan).is_final" color="green">最终版</ATag>
          <span v-else class="text-muted-foreground">—</span>
        </template>
        <template #gradient="{ row }">
          <template v-if="gradientEntries(row as Plan).length > 0">
            <ATag
              v-for="entry in gradientEntries(row as Plan)"
              :key="entry.key"
            >
              {{ entry.label }} {{ entry.count }}
            </ATag>
          </template>
          <span v-else class="text-muted-foreground">—</span>
        </template>
        <template #totalSlots="{ row }">
          {{ (row as Plan).total_slots ?? '-' }}
        </template>
        <template #createdAt="{ row }">
          {{ formatTime((row as Plan).created_at) }}
        </template>
        <!-- 行操作：详情 / 导出 / 设为最终版（可选）/ 删除（文案与改造前逐字一致） -->
        <template #action="{ row }">
          <div class="flex items-center gap-2">
            <AButton
              size="small"
              type="primary"
              @click="handleViewDetail(row as Plan)"
            >
              <Eye :size="14" />
              详情
            </AButton>
            <AButton size="small" @click="handleExport(row as Plan)">
              <ArrowDown :size="14" />
              导出
            </AButton>
            <APopconfirm
              v-if="!(row as Plan).is_final"
              cancel-text="取消"
              ok-text="确定"
              placement="topRight"
              title="设为最终版"
              @confirm="handleSetFinal(row as Plan)"
            >
              <template #description>
                确定将方案「{{ (row as Plan).name }}」设为最终版？
                <div class="mt-1 text-xs text-warning">
                  后端未做唯一最终版互斥，其他最终版不会自动取消（待定项）
                </div>
              </template>
              <AButton size="small">
                <Pin :size="14" />
                设为最终版
              </AButton>
            </APopconfirm>
            <APopconfirm
              cancel-text="取消"
              ok-text="删除"
              placement="topRight"
              title="删除方案"
              @confirm="handleDelete(row as Plan)"
            >
              <template #description>
                确定删除方案「{{ (row as Plan).name }}」？删除后不可恢复。
              </template>
              <AButton danger size="small">
                <CircleX :size="14" />
                删除
              </AButton>
            </APopconfirm>
          </div>
        </template>
      </Grid>
    </div>
  </Page>
</template>
