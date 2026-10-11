<script setup lang="ts">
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
import type { Order, Payment, PaymentMethod } from '#/api/workflow/order';

import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { useUserStore } from '@vben/stores';

import {
  Button as AButton,
  Descriptions as ADescriptions,
  DescriptionsItem as ADescriptionsItem,
  Empty as AEmpty,
  Form as AForm,
  FormItem as AFormItem,
  Input as AInput,
  InputNumber as AInputNumber,
  Modal as AModal,
  Select as ASelect,
  Spin as ASpin,
  Table as ATable,
  Tag as ATag,
  Textarea as ATextarea,
  message,
} from 'ant-design-vue';

import { createPayment, getOrderDetail } from '#/api/workflow/order';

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
function getUserRoles() {
  return (userStore.userInfo as any)?.groups || userStore.userInfo?.roles || [];
}
const canManage = computed(() => {
  const roles = getUserRoles();
  return (
    roles.includes('IA') ||
    roles.includes('SA') ||
    !!userStore.userInfo?.isSuper
  );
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
const paymentColumns = [
  { dataIndex: 'amount', title: '金额', width: 130 },
  { dataIndex: 'payment_method_display', title: '支付方式', width: 120 },
  { dataIndex: 'transaction_id', title: '流水号', width: 200 },
  { dataIndex: 'pay_time', title: '支付时间', width: 160 },
  { dataIndex: 'notes', ellipsis: true, title: '备注' },
];

// ===== 数据加载 =====
async function loadOrder() {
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

// ===== 新增支付记录（仅 SA/IA；写后刷新订单，后端自动重算 paid_amount/状态） =====
const modalVisible = ref(false);
const submitting = ref(false);
const form = reactive({
  amount: undefined as number | undefined,
  payment_method: 'WC' as PaymentMethod,
  transaction_id: '',
  notes: '',
});
const METHOD_OPTIONS = [
  { label: '微信', value: 'WC' },
  { label: '支付宝', value: 'AL' },
  { label: '银行转账', value: 'BK' },
];

function openAddModal() {
  form.amount = undefined;
  form.payment_method = 'WC';
  form.transaction_id = '';
  form.notes = '';
  modalVisible.value = true;
}

async function doCreatePayment() {
  submitting.value = true;
  try {
    // W-1：只走新增支付通道，绝不 PUT 订单；body 不含 paid_amount（该字段不可写）
    await createPayment(Number(orderId), {
      amount: String(form.amount),
      payment_method: form.payment_method,
      transaction_id: form.transaction_id || null,
      notes: form.notes || null,
    } as Partial<Payment>);
    message.success('支付记录新增成功');
    modalVisible.value = false;
    await loadOrder(); // 后端已重算 paid_amount 与 payment_status
  } catch {
    // 失败提示由拦截器统一弹出；保持弹窗与已填数据
  } finally {
    submitting.value = false;
  }
}

function handleModalOk() {
  // 基础校验：金额必须 > 0
  if (!form.amount || form.amount <= 0) {
    message.warning('请输入大于 0 的支付金额');
    return;
  }
  // 二次确认（HITL 铁律）
  AModal.confirm({
    title: '确认补录支付记录',
    content: `确认为该订单补录 ${formatAmount(form.amount)}（${
      METHOD_OPTIONS.find((m) => m.value === form.payment_method)?.label
    }）的支付记录吗？确认后订单已付金额与状态将自动更新。`,
    okText: '确认补录',
    cancelText: '取消',
    onOk: doCreatePayment,
  });
}

onMounted(loadOrder);
</script>

<template>
  <div class="p-6">
    <!-- 页面标题 + 返回列表 -->
    <div class="mb-6 flex items-center justify-between">
      <h1 class="text-2xl font-bold">订单详情</h1>
      <AButton @click="handleBackToList">
        <i class="lucide-arrow-left"></i>
        返回订单列表
      </AButton>
    </div>

    <ASpin :spinning="loading">
      <!-- 友好失败/空态：订单不存在或无权访问 -->
      <div v-if="notFound && !loading" class="rounded-lg bg-white p-6 shadow">
        <AEmpty description="订单不存在或无权访问" />
      </div>

      <template v-else-if="order">
        <!-- ① 订单信息 -->
        <div class="mb-6 rounded-lg bg-white p-6 shadow">
          <h2 class="mb-4 flex items-center text-lg font-semibold">
            <i class="lucide-receipt mr-2"></i>
            订单 #{{ order.id }}
          </h2>
          <ADescriptions bordered :column="{ md: 2, xl: 3 }" size="middle">
            <ADescriptionsItem label="考生">
              {{ order.student_name || '未命名考生' }}（ID：{{
                order.student_id
              }}）
            </ADescriptionsItem>
            <ADescriptionsItem label="咨询师">
              {{ order.consultant_name || '-' }}
            </ADescriptionsItem>
            <ADescriptionsItem label="服务类型">
              {{ order.service_type_display }}
            </ADescriptionsItem>
            <ADescriptionsItem label="订单总额">
              {{ formatAmount(order.total_amount) }}
            </ADescriptionsItem>
            <!-- 🔴 W-1：已付金额为只读派生字段，仅展示，无编辑入口 -->
            <ADescriptionsItem label="已付金额（只读派生）">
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
        <div class="rounded-lg bg-white p-6 shadow">
          <div class="mb-4 flex items-center justify-between">
            <h2 class="flex items-center text-lg font-semibold">
              <i class="lucide-credit-card mr-2"></i>
              支付记录
            </h2>
            <!-- 仅 SA/IA 可见（CS 隐藏，后端对 CS 返回 403） -->
            <AButton v-if="canManage" type="primary" @click="openAddModal">
              <i class="lucide-plus"></i>
              新增支付记录
            </AButton>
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
            :scroll="{ x: 800 }"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.dataIndex === 'amount'">
                {{ formatAmount((record as Payment).amount) }}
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
            </template>
          </ATable>
        </div>
      </template>
    </ASpin>

    <!-- ③ 新增支付记录弹窗（管理员） -->
    <AModal
      v-model:open="modalVisible"
      :confirm-loading="submitting"
      ok-text="提交（需二次确认）"
      cancel-text="取消"
      title="新增支付记录"
      @ok="handleModalOk"
    >
      <AForm layout="vertical" class="mt-4">
        <AFormItem label="支付金额（元）" required>
          <AInputNumber
            v-model:value="form.amount"
            :min="0.01"
            :precision="2"
            addon-before="¥"
            placeholder="请输入支付金额（> 0）"
            style="width: 100%"
          />
        </AFormItem>
        <AFormItem label="支付方式" required>
          <ASelect
            v-model:value="form.payment_method"
            :options="METHOD_OPTIONS"
          />
        </AFormItem>
        <AFormItem label="第三方流水号">
          <AInput
            v-model:value="form.transaction_id"
            :maxlength="32"
            placeholder="可选，第三方支付平台订单号"
          />
        </AFormItem>
        <AFormItem label="备注">
          <ATextarea
            v-model:value="form.notes"
            :maxlength="200"
            :rows="3"
            placeholder="可选"
          />
        </AFormItem>
      </AForm>
    </AModal>
  </div>
</template>
