<script setup lang="ts">
import { ArrowLeft, BookOpenText, Pencil, Plus, Square, Trash2 } from '@vben/icons';
/**
 * FE-3 · 订单详情页（考生中心化，QA-1 方案 B）
 * 路由：/workflow/students/:studentId/orders/:orderId/detail（由 FE-A1 建立，本页不改路由）
 * 数据：GET /workflow/api/orders/{orderId}/（FE-A0 已解包，裸 Order，含嵌套 payments[]）
 *
 * 🔴 R12 规避：支付记录一律读订单详情的嵌套 payments[]，
 *    不调用 GET /orders/{id}/payments/（后端缺陷恒返回空数组）。
 * 🔴 W-1 契约：paid_amount 为只读派生字段——本页仅展示、绝不编辑，
 *    且不调用 updateOrder（PUT）；已付金额只能通过「新增支付记录」（POST payments）变更。
 */
import type { Order, Payment } from '#/api/workflow/order';

import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Page, useVbenModal } from '@vben/common-ui';
import { useUserStore } from '@vben/stores';

import {
  Button as AButton,
  Descriptions as ADescriptions,
  DescriptionsItem as ADescriptionsItem,
  Empty as AEmpty,
  Popconfirm as APopconfirm,
  Spin as ASpin,
  Table as ATable,
  Tag as ATag,
  Tooltip as ATooltip,
  message,
} from 'ant-design-vue';

import { deletePayment, getOrderDetail } from '#/api/workflow/order';
import { getUserRoles as readUserRoles, isSuperUser } from '#/utils/user-profile';

import AddPaymentModal from './components/add-payment-modal.vue';
import EditOrderModal from './components/edit-order-modal.vue';
import EditPaymentModal from './components/edit-payment-modal.vue';

const route = useRoute();
const router = useRouter();
const userStore = useUserStore();

// 路由参数：orderId 取数据；studentId 仅供返回列表（缺失时退化 router.back()）
const { orderId, studentId } = route.params as {
  orderId: string;
  studentId?: string;
};

// ===== 状态 =====
const order = ref<null | Order>(null);
const loading = ref(false);
const notFound = ref(false);

// ===== 角色：仅 SA/IA 可见「新增支付记录」（CS 调 POST 会 403） =====
function getUserRoles(): string[] {
  return readUserRoles(userStore);
}
const canManage = computed(() => {
  const roles = getUserRoles();
  return roles.includes('IA') || roles.includes('SA') || isSuperUser(userStore);
});

// 已付清（已付 ≥ 总额，含超付）仍可登记退款：按钮不禁用，仅在悬停时提示
// 判据用金额比较而非派生状态：与后端 PD 规则等价，但不依赖派生字段是否已刷新
const isPaid = computed(() => {
  const paid = Number(order.value?.paid_amount ?? 0);
  const total = Number(order.value?.total_amount ?? 0);
  return total > 0 && paid >= total;
});

// ===== 支付记录（R12 规避：取订单详情嵌套 payments） =====
const payments = computed<Payment[]>(() => order.value?.payments ?? []);

// ===== 格式化（与 FE-2 订单列表同款） =====
function formatAmount(value: null | number | string | undefined) {
  return `¥${Number(value || 0).toFixed(2)}`;
}
const STATUS_COLORS: Record<string, string> = {
  PD: 'green',
  PL: 'orange',
  RF: 'default',
  UP: 'red',
};
function formatTime(value: null | string | undefined) {
  if (!value) return '-';
  return value.replace('T', ' ').slice(0, 16);
}

// ===== 支付记录表格列 =====
const isRefundRow = (record: Payment) => !!record.refund_of;

const paymentColumns = [
  { align: 'center' as const, dataIndex: 'amount', title: '金额', width: 150 },
  { align: 'center' as const, dataIndex: 'refund_of', title: '对应收款', width: 130 },
  {
    align: 'center' as const,
    dataIndex: 'payment_method_display',
    title: '支付方式',
    width: 110,
  },
  {
    align: 'center' as const,
    dataIndex: 'transaction_id',
    title: '流水号',
    width: 170,
  },
  {
    align: 'center' as const,
    dataIndex: 'pay_time',
    title: '支付时间',
    width: 160,
  },
  {
    align: 'center' as const,
    dataIndex: 'notes',
    ellipsis: true,
    title: '备注',
  },
  {
    align: 'center' as const,
    fixed: 'right' as const,
    key: 'action',
    title: '操作',
    width: 180,
  },
];

// ===== 数据加载 =====
async function loadOrder() {
  if (!canManage.value) {
    loading.value = false;
    return;
  }
  loading.value = true;
  try {
    order.value = await getOrderDetail(Number(orderId));
    notFound.value = !order.value;
  } catch {
    // 404/5xx：错误提示由 requestClient 拦截器统一弹出；此处仅置友好态
    order.value = null;
    notFound.value = true;
  } finally {
    loading.value = false;
  }
}

// ===== 跳转 =====
function handleBackToList() {
  if (studentId) {
    router.push(`/workflow/students/${studentId}/orders`);
  } else {
    router.back();
  }
}

// ===== 新增支付记录（B2：弹窗抽离为子组件，改 api 驱动；写后刷新订单） =====
const [PaymentModal, paymentModalApi] = useVbenModal({
  connectedComponent: AddPaymentModal,
});

/** 是否还存在可退款的收款（收款 = refund_of 为空；可退余额 = 本笔 + 其退款合计 > 0） */
function canRefundAny() {
  return payments.value.some((p) => {
    if (p.refund_of) return false;
    const refunded = payments.value
      .filter((r) => r.refund_of === p.id)
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);
    return Number(p.amount || 0) + refunded > 0;
  });
}

function openAddModal() {
  // 已付清且无可退原笔：不打开弹窗，直接说明原因
  if (isPaid.value && !canRefundAny()) {
    message.warning('订单已付清，且没有可退款的支付记录。');
    return;
  }
  paymentModalApi
    .setData({
      onCreated: loadOrder,
      orderId: Number(orderId),
      paidAmount: Number(order.value?.paid_amount ?? 0),
      payments: payments.value,
      settled: isPaid.value,
      totalAmount: Number(order.value?.total_amount ?? 0),
    })
    .open();
}

const [EditOrderModalCmp, editOrderModalApi] = useVbenModal({
  connectedComponent: EditOrderModal,
});
const [EditPaymentModalCmp, editPaymentModalApi] = useVbenModal({
  connectedComponent: EditPaymentModal,
});

function openEditOrder() {
  editOrderModalApi
    .setData({ onUpdated: loadOrder, order: order.value })
    .open();
}

function openEditPayment(payment: Payment) {
  editPaymentModalApi
    .setData({ onUpdated: loadOrder, payment })
    .open();
}

async function handleDeletePayment(payment: Payment) {
  try {
    await deletePayment(payment.id);
    message.success('支付记录已删除');
    await loadOrder();
  } catch {
    // 统一提示
  }
}

onMounted(loadOrder);
</script>

<template>
  <Page content-class="p-6" title="订单详情">
    <template #extra>
      <AButton v-if="canManage && order" class="mr-2" @click="openEditOrder">
        编辑订单
      </AButton>
      <AButton @click="handleBackToList">
        <ArrowLeft :size="14" />
        返回订单列表
      </AButton>
    </template>

    <div v-if="!canManage" class="rounded-lg border border-border bg-card p-5">
      <AEmpty description="订单功能仅对管理员开放" />
    </div>
    <template v-else>
    <ASpin :spinning="loading">
      <!-- 友好失败/空态：订单不存在或无权访问 -->
      <div v-if="notFound && !loading" class="rounded-lg border border-border bg-card p-5">
        <AEmpty description="订单不存在或无权访问" />
      </div>

      <template v-else-if="order">
        <!-- ① 订单信息 -->
        <div class="mb-4 rounded-lg border border-border bg-card p-5">
          <h2 class="mb-4 flex items-center text-base font-semibold">
            <BookOpenText :size="16" class="mr-2" />
            订单 #{{ order.id }}
          </h2>
          <ADescriptions bordered :column="{ md: 2, xl: 3 }" size="middle">
            <ADescriptionsItem label="考生">
              {{ order.student_name || '考生' }}（ID：{{
                order.student_id
              }}）
            </ADescriptionsItem>
            <ADescriptionsItem label="咨询师">
              {{ order.consultant_name || '-' }}
            </ADescriptionsItem>
            <ADescriptionsItem label="服务产品">
              {{ order.product_name || '—' }}
            </ADescriptionsItem>
            <ADescriptionsItem label="订单总额">
              {{ formatAmount(order.total_amount) }}
            </ADescriptionsItem>
            <!-- 🔴 W-1：已付金额为只读派生字段，仅展示，无编辑入口 -->
            <ADescriptionsItem label="已付金额">
              {{ formatAmount(order.paid_amount) }}
            </ADescriptionsItem>
            <ADescriptionsItem label="支付状态">
              <ATag :color="STATUS_COLORS[order.payment_status]">
                {{ order.payment_status_display }}
              </ATag>
            </ADescriptionsItem>
            <ADescriptionsItem :span="3" label="备注">
              {{ order.notes || '-' }}
            </ADescriptionsItem>
            <ADescriptionsItem label="创建时间">
              {{ formatTime(order.created_at) }}
            </ADescriptionsItem>
            <ADescriptionsItem label="更新时间">
              {{ formatTime(order.updated_at) }}
            </ADescriptionsItem>
          </ADescriptions>
        </div>

        <!-- ② 支付记录（R12 规避：读订单详情嵌套 payments） -->
        <div class="rounded-lg border border-border bg-card p-5">
          <div class="mb-4 flex items-center justify-between">
            <h2 class="flex items-center text-base font-semibold">
              <Square :size="16" class="mr-2" />
              支付记录
            </h2>
            <!-- 仅 SA/IA 可见（CS 隐藏，后端对 CS 返回 403）；已付清仍可登记退款 -->
            <ATooltip v-if="canManage" :title="isPaid ? '订单已付清，只能登记退款' : ''">
              <AButton type="primary" @click="openAddModal">
                <Plus :size="14" />
                新增支付记录
              </AButton>
            </ATooltip>
          </div>

          <AEmpty
            v-if="payments.length === 0"
            description="暂无支付记录（未支付或支付记录待补录）"
          />
          <ATable
            v-else
            :columns="paymentColumns"
            :data-source="payments"
            :pagination="false"
            bordered
            row-key="id"
            :scroll="{ x: 1100 }"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.dataIndex === 'amount'">
                <span :class="isRefundRow(record as Payment) ? 'text-destructive' : ''">
                  {{ formatAmount((record as Payment).amount) }}
                </span>
                <ATag v-if="isRefundRow(record as Payment)" class="ml-1">退款</ATag>
              </template>
              <template v-else-if="column.dataIndex === 'refund_of'">
                {{
                  (record as Payment).refund_of
                    ? `#${(record as Payment).refund_of}`
                    : '-'
                }}
              </template>
              <template v-else-if="column.dataIndex === 'transaction_id'">
                {{ (record as Payment).transaction_id || '-' }}
              </template>
              <template v-else-if="column.dataIndex === 'pay_time'">
                {{ formatTime((record as Payment).pay_time) }}
              </template>
              <template v-else-if="column.dataIndex === 'notes'">
                {{ (record as Payment).notes || '-' }}
              </template>
              <template v-else-if="column.key === 'action'">
                <template v-if="canManage">
                  <div class="flex items-center justify-center gap-2">
                    <ATooltip
                      :title="
                        (record as Payment).refund_count
                          ? '该笔已有退款记录，不能修改'
                          : ''
                      "
                    >
                      <span>
                        <AButton
                          size="small"
                          type="primary"
                          :disabled="!!(record as Payment).refund_count"
                          @click="openEditPayment(record as Payment)"
                        >
                          <Pencil :size="14" />
                          编辑
                        </AButton>
                      </span>
                    </ATooltip>
                    <ATooltip
                      :title="
                        (record as Payment).refund_count
                          ? '该笔已有退款记录，不能删除'
                          : ''
                      "
                    >
                      <span>
                        <APopconfirm
                          :disabled="!!(record as Payment).refund_count"
                          description="删除后订单已付金额与支付状态将自动重算。"
                          title="删除该支付记录？"
                          @confirm="handleDeletePayment(record as Payment)"
                        >
                          <AButton
                            danger
                            ghost
                            size="small"
                            :disabled="!!(record as Payment).refund_count"
                          >
                            <Trash2 :size="14" />
                            删除
                          </AButton>
                        </APopconfirm>
                      </span>
                    </ATooltip>
                  </div>
                </template>
              </template>
            </template>
          </ATable>
        </div>
      </template>
    </ASpin>

    <!-- ③ 新增支付记录弹窗（管理员；B2 抽离为子组件，api 驱动） -->
    <PaymentModal />
    <EditOrderModalCmp />
    <EditPaymentModalCmp />
    </template>
  </Page>
</template>
