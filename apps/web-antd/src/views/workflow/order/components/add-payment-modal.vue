<script setup lang="ts">
/**
 * FE-3 · 新增支付记录弹窗（B2 自 `order/detail.vue` 抽离，校验/文案/接口调用逐字搬运）
 * 打开方：`api.setData({ orderId, onCreated }).open()`
 * 不变项（与 FE-3 验收口径一致）：
 *  - W-1 契约：只走 POST /orders/{id}/payments/，绝不 PUT 订单，body 不含只读 `paid_amount`；
 *  - 金额必须 > 0：校验失败时 `onConfirm` 直接 return ⇒ **弹窗不关闭**；
 *  - HITL 二次确认文案逐字保留（原 antd 命令式确认框）；
 *  - 提交失败：错误提示由全局拦截器弹出，保留弹窗与已填数据；成功后回调父页刷新订单。
 */
import type { Payment, PaymentMethod } from '#/api/workflow/order';

import { reactive, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import {
  Form as AForm,
  FormItem as AFormItem,
  Input as AInput,
  InputNumber as AInputNumber,
  Select as ASelect,
  Textarea as ATextarea,
  message,
} from 'ant-design-vue';

import { createPayment } from '#/api/workflow/order';

import HitlConfirmModal from '../../components/hitl-confirm-modal.vue';

defineOptions({
  name: 'AddPaymentModal',
});

const METHOD_OPTIONS = [
  { label: '微信', value: 'WC' },
  { label: '支付宝', value: 'AL' },
  { label: '银行转账', value: 'BK' },
];

/** 金额展示格式（与订单页同款：¥ + 两位小数） */
function formatAmount(value: null | number | string | undefined) {
  return `¥${Number(value || 0).toFixed(2)}`;
}

const orderId = ref<number>(0);
const onCreated = ref<(() => Promise<void> | void) | null>(null);

const form = reactive({
  amount: undefined as number | undefined,
  payment_method: 'WC' as PaymentMethod,
  transaction_id: '',
  notes: '',
});

const [ConfirmModal, confirmApi] = useVbenModal({
  connectedComponent: HitlConfirmModal,
});

const [Modal, modalApi] = useVbenModal({
  cancelText: '取消',
  confirmText: '提交（需二次确认）',
  onCancel() {
    modalApi.close();
  },
  onConfirm() {
    // 基础校验：金额必须 > 0（失败即返回，弹窗不关闭）
    if (!form.amount || form.amount <= 0) {
      message.warning('请输入大于 0 的支付金额');
      return;
    }
    // 二次确认（HITL 铁律）
    confirmApi
      .setData({
        content: `确认为该订单补录 ${formatAmount(form.amount)}（${
          METHOD_OPTIONS.find((m) => m.value === form.payment_method)?.label
        }）的支付记录吗？确认后订单已付金额与状态将自动更新。`,
        okText: '确认补录',
        onOk: doCreatePayment,
        title: '确认补录支付记录',
      })
      .open();
  },
  onOpenChange(isOpen: boolean) {
    if (!isOpen) {
      return;
    }
    const data = modalApi.getData<{
      onCreated?: () => Promise<void> | void;
      orderId?: number;
    }>();
    orderId.value = Number(data?.orderId ?? 0);
    onCreated.value = data?.onCreated ?? null;
    // 每次打开重置（等价改造前 openAddModal 的初始化）
    form.amount = undefined;
    form.payment_method = 'WC';
    form.transaction_id = '';
    form.notes = '';
  },
  title: '新增支付记录',
});

async function doCreatePayment() {
  modalApi.setState({ confirmLoading: true });
  try {
    // W-1：只走新增支付通道，绝不 PUT 订单；body 不含 paid_amount（该字段不可写）
    await createPayment(orderId.value, {
      amount: String(form.amount),
      payment_method: form.payment_method,
      transaction_id: form.transaction_id || null,
      notes: form.notes || null,
    } as Partial<Payment>);
    message.success('支付记录新增成功');
    await onCreated.value?.(); // 父页面 loadOrder()：后端已重算 paid_amount 与 payment_status
    modalApi.close();
  } catch {
    // 失败提示由拦截器统一弹出；保持弹窗与已填数据
  } finally {
    modalApi.setState({ confirmLoading: false });
  }
}
</script>

<template>
  <Modal>
    <AForm class="mt-4" layout="vertical">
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
    <ConfirmModal />
  </Modal>
</template>
