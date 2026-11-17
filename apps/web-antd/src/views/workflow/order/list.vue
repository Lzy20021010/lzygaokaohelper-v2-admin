<script setup lang="ts">
import { ArrowLeft, Eye, Inbox, InspectionPanel, Plus, UserRoundPen } from '@vben/icons';
/**
 * FE-2 · 订单列表页（考生中心化，QA-1 方案 B）
 * 路由：/workflow/students/:studentId/orders（由 FE-A1 建立，本页不改路由）
 * 数据：GET /workflow/api/students/{studentId}/orders/（FE-A0 已解包，裸 Order[]）
 * 只读页：无写操作；统计条前端聚合（不调 /api/orders/statistics/，该接口未注册）
 */
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { Order, PaymentStatus } from '#/api/workflow/order';

import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Page, useVbenModal } from '@vben/common-ui';
import { useUserStore } from '@vben/stores';

import { Button as AButton, Empty as AEmpty, Tag as ATag, message } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getStudentOrders } from '#/api/workflow/order';
import { getStudentDetail } from '#/api/workflow/student';
import { getUserRoles, isSuperUser } from '#/utils/user-profile';
import CreateOrderModal from './components/create-order-modal.vue';

const route = useRoute();
const router = useRouter();
const userStore = useUserStore();

// 考生上下文来自路由参数（FE-A1：参数名固定 studentId，页内不做考生选择器）
const studentId = route.params.studentId as string;

// ===== 状态 =====
const orders = ref<Order[]>([]);
const studentName = ref<string>('');
const examType = ref<string>('GK'); // 新建订单弹窗按考生考试类型过滤可选产品
const examProvince = ref<string>('');
const admissionYear = ref<number | undefined>(undefined);
const orderDate = ref<string | undefined>(undefined);
const loaded = ref(false); // 首次加载完成标记：空态文案判据（未完成时不渲染任何空态文字，禁止闪“暂无订单”）
const loadFailed = ref(false); // 后端异常标记：空态区给一句可解释的文案

// 订单功能仅对管理员开放：非 SA/IA 直接给空态，不发请求（后端亦 403）
const canManage = computed(
  () =>
    getUserRoles(userStore).some((r) => ['IA', 'SA'].includes(r)) ||
    isSuperUser(userStore),
);

// ===== 统计条：前端按列表聚合 =====
const stats = computed(() => {
  const total = orders.value.reduce(
    (sum, o) => sum + Number(o.total_amount || 0),
    0,
  );
  const paid = orders.value.reduce(
    (sum, o) => sum + Number(o.paid_amount || 0),
    0,
  );
  return {
    count: orders.value.length,
    total: total.toFixed(2),
    paid: paid.toFixed(2),
    unpaid: (total - paid).toFixed(2),
  };
});

// ===== 格式化 =====
/** 金额：后端字符串 → ¥ + 两位小数 */
function formatAmount(value: null | number | string | undefined) {
  return `¥${Number(value || 0).toFixed(2)}`;
}

/** 支付状态着色：未支付(UP)红、部分支付(PL)橙、已付清(PD)绿、已退款(RF)灰 */
const STATUS_COLORS: Record<PaymentStatus, string> = {
  PD: 'green',
  PL: 'orange',
  RF: 'default',
  UP: 'red',
};

/** 创建时间：ISO → 本地可读（YYYY-MM-DD HH:mm） */
function formatTime(value: null | string | undefined) {
  if (!value) return '-';
  return value.replace('T', ' ').slice(0, 16);
}

// ===== 表格（B3-c：本页后端一次返回该考生全部订单，无服务端分页 ⇒ 本地 data 模式，与 B3-a plan/list 同构）=====
const gridOptions: VxeTableGridOptions<Order> = {
  border: true,
  columns: [
    { field: 'id', title: '订单号', width: 90 },
    {
      field: 'product_name',
      minWidth: 140,
      slots: { default: 'productName' },
      showOverflow: 'tooltip',
      title: '服务产品',
    },
    {
      field: 'total_amount',
      slots: { default: 'totalAmount' },
      title: '订单总额',
      width: 130,
    },
    {
      field: 'paid_amount',
      slots: { default: 'paidAmount' },
      title: '已付金额',
      width: 130,
    },
    {
      field: 'payment_status',
      slots: { default: 'paymentStatus' },
      title: '支付状态',
      width: 110,
    },
    {
      field: 'consultant_name',
      slots: { default: 'consultantName' },
      title: '咨询师',
      width: 120,
    },
    {
      field: 'created_at',
      slots: { default: 'createdAt' },
      title: '创建时间',
      width: 160,
    },
    {
      field: 'action',
      fixed: 'right',
      slots: { default: 'action' },
      title: '操作',
      width: 120,
    },
  ],
  data: [],
  minHeight: 200,
  // 🔴 必须显式关闭：vxe 全局默认 enabled=true，写 {} 或不写都会冒出「共 0 条记录」的分页器
  pagerConfig: { enabled: false },
  rowConfig: { keyField: 'id' },
};

const [Grid, gridApi] = useVbenVxeGrid({ gridOptions });

// ===== 新建订单弹窗（UI-G：补全全站唯一缺失的写入入口）=====
const [OrderCreateModal, createOrderModalApi] = useVbenModal({
  connectedComponent: CreateOrderModal,
});

function openCreateOrder() {
  createOrderModalApi
    .setData({
      admissionYear: admissionYear.value,
      examProvince: examProvince.value,
      examType: examType.value,
      existingProductIds: orders.value
        .map((o) => o.product)
        .filter((v): v is number => typeof v === 'number'),
      onCreated: loadOrders,
      orderDate: orderDate.value,
      studentId: Number(studentId),
    })
    .open();
}

// ===== 数据加载 =====
async function loadStudentName() {
  try {
    // getStudentDetail 返回整个响应体 { success, data }，由调用方提取（沿用 student.ts 既定做法）
    const response: any = await getStudentDetail(Number(studentId));
    const data = response?.data ?? response;
    studentName.value = data?.name || '';
    examType.value = data?.exam_type || 'GK';
    examProvince.value = data?.exam_province || '';
    admissionYear.value = data?.admission_year ?? undefined;
    orderDate.value = data?.order_date ?? undefined;
  } catch {
    // 标题降级为仅显示 ID，不阻塞订单列表加载
    studentName.value = '';
    examType.value = 'GK';
    examProvince.value = '';
    admissionYear.value = undefined;
    orderDate.value = undefined;
  }
}

async function loadOrders() {
  if (!canManage.value) {
    loaded.value = true;
    return;
  }
  gridApi.setLoading(true);
  try {
    const list = (await getStudentOrders(Number(studentId))) ?? [];
    orders.value = list;
    loadFailed.value = false;
    // 本地 data 模式没有 proxy，query/reload 不会刷新数据，必须走 setGridOptions
    gridApi.setGridOptions({ data: list });
  } catch {
    orders.value = [];
    loadFailed.value = true;
    gridApi.setGridOptions({ data: [] });
    message.error('获取订单列表失败');
  } finally {
    loaded.value = true;
    gridApi.setLoading(false);
  }
}

// ===== 跳转 =====
function handleBackToStudent() {
  router.push(`/workflow/students/${studentId}/detail`);
}

function handleViewDetail(record: Order) {
  router.push(`/workflow/students/${studentId}/orders/${record.id}/detail`);
}

onMounted(() => {
  loadStudentName();
  loadOrders();
});
</script>

<template>
  <Page content-class="p-6" title="订单管理">
    <template #extra>
      <AButton @click="handleBackToStudent">
        <ArrowLeft :size="14" />
        返回考生详情
      </AButton>
    </template>
    <div v-if="!canManage" class="rounded-lg border border-border bg-card p-5">
      <AEmpty description="订单功能仅对管理员开放" />
    </div>
    <template v-else>
    <!-- ① 考生信息条（替代旧版考生选择器，QA-1 方案 B） -->
    <div class="mb-4 rounded-lg border border-border bg-card px-5 py-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <UserRoundPen :size="16" class="text-primary" />
          <div>
            <span class="text-base font-semibold">
              {{ studentName || '考生' }}
            </span>
            <span class="ml-2 text-sm text-muted-foreground">
              （考生 ID：{{ studentId }}）
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- ② 统计条（前端按列表聚合，不调后端 statistics 接口） -->
    <div class="mb-4 rounded-lg border border-border bg-card p-5">
      <h2 class="mb-4 flex items-center text-base font-semibold">
        <InspectionPanel :size="16" class="mr-2" />
        订单统计
      </h2>
      <div class="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div class="rounded-lg border p-4">
          <div class="text-sm text-muted-foreground">订单数</div>
          <div class="mt-1 text-xl font-semibold tabular-nums">{{ stats.count }}</div>
        </div>
        <div class="rounded-lg border p-4">
          <div class="text-sm text-muted-foreground">总额</div>
          <div class="mt-1 text-xl font-semibold tabular-nums">¥{{ stats.total }}</div>
        </div>
        <div class="rounded-lg border p-4">
          <div class="text-sm text-muted-foreground">已付</div>
          <div class="mt-1 text-xl font-semibold tabular-nums text-primary">
            ¥{{ stats.paid }}
          </div>
        </div>
        <div class="rounded-lg border p-4">
          <div class="text-sm text-muted-foreground">未付</div>
          <div class="mt-1 text-xl font-semibold tabular-nums text-destructive">
            ¥{{ stats.unpaid }}
          </div>
        </div>
      </div>
    </div>

    <!-- ③ 订单表格（框架 vxe Grid：加载态 setLoading、空态 #empty 插槽、数据态插槽） -->
    <div class="rounded-lg border border-border bg-card p-5">
      <div class="mb-4 flex items-center justify-between">
        <h2 class="flex items-center text-base font-semibold">
          <Inbox :size="16" class="mr-2" />
          订单列表
        </h2>
        <AButton v-if="canManage" type="primary" @click="openCreateOrder">
          <Plus :size="14" />
          新建订单
        </AButton>
      </div>

      <Grid>
        <!-- 🔴 空态：本插槽与 gridOptions 的空态文案项互斥（Vben showDefaultEmpty 只判真值），故上方已彻底移除该配置项 -->
        <template #empty>
          <template v-if="loaded">
            {{ loadFailed ? '获取订单列表失败' : '该考生暂无订单' }}
          </template>
        </template>
        <template #totalAmount="{ row }">
          {{ formatAmount((row as Order).total_amount) }}
        </template>
        <template #paidAmount="{ row }">
          {{ formatAmount((row as Order).paid_amount) }}
        </template>
        <template #paymentStatus="{ row }">
          <ATag :color="STATUS_COLORS[(row as Order).payment_status]">
            {{ (row as Order).payment_status_display }}
          </ATag>
        </template>
        <template #productName="{ row }">
          {{ (row as Order).product_name || '—' }}
        </template>
        <template #consultantName="{ row }">
          {{ (row as Order).consultant_name || '-' }}
        </template>
        <template #createdAt="{ row }">
          {{ formatTime((row as Order).created_at) }}
        </template>
        <template #action="{ row }">
          <AButton
            size="small"
            type="primary"
            @click="handleViewDetail(row as Order)"
          >
            <Eye :size="14" />
            查看详情
          </AButton>
        </template>
      </Grid>
    </div>

    <OrderCreateModal />
    </template>
  </Page>
</template>
