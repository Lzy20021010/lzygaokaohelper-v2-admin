<script setup lang="ts">
/**
 * 编辑支付记录弹窗（FE-W21-18B）
 * 打开方：`api.setData({ payment, onUpdated }).open()`
 * 后端 PUT /api/payments/{id}/ 保存后会自动重算订单已付金额与支付状态。
 */
import type { Payment } from '#/api/workflow/order';

import { computed, reactive, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import {
  DatePicker as ADatePicker,
  Form as AForm,
  FormItem as AFormItem,
  Input as AInput,
  InputNumber as AInputNumber,
  Select as ASelect,
  message,
} from 'ant-design-vue';

import { updatePayment } from '#/api/workflow/order';

defineOptions({ name: 'EditPaymentModal' });

const METHOD_OPTIONS = [
  { label: '微信', value: 'WC' },
  { label: '支付宝', value: 'AL' },
  { label: '银行转账', value: 'BK' },
];

function methodLabel(value?: string) {
  return METHOD_OPTIONS.find((m) => m.value === value)?.label ?? '-';
}

const paymentId = ref<number>(0);
const onUpdated = ref<null | (() => Promise<void> | void)>(null);
// 退款行才有值：记录本次记录冲抵的是哪一笔收款
const refundOf = ref<null | number>(null);
const isRefundRow = computed(() => refundOf.value !== null);
// 🔴 pay_time 用 any：DatePicker 配 value-format 时值是字符串，而组件声明的
//    v-model 类型是 Dayjs；用 any 避免 typecheck 新增报错，运行时行为由 value-format 保证
const form = reactive<{
  amount: number;
  notes: string;
  pay_time: any;
  payment_method: string;
  transaction_id: string;
}>({
  amount: 0,
  notes: '',
  pay_time: null,
  payment_method: 'WC',
  transaction_id: '',
});

const [Modal, modalApi] = useVbenModal({
  cancelText: '取消',
  confirmText: '保存',
  onCancel() {
    modalApi.close();
  },
  async onConfirm() {
    if (!form.amount || form.amount <= 0) {
      message.warning('支付金额必须大于 0');
      return;
    }
    try {
      await updatePayment(paymentId.value, {
        amount: String(refundOf.value ? -Math.abs(form.amount) : form.amount),
        notes: form.notes || null,
        pay_time: form.pay_time,
        payment_method: form.payment_method as Payment['payment_method'],
        transaction_id: form.transaction_id || null,
      });
      message.success('支付记录已更新');
      await onUpdated.value?.();
      modalApi.close();
    } catch {
      // 统一提示
    }
  },
  onOpenChange(isOpen: boolean) {
    if (!isOpen) {
      return;
    }
    const data = modalApi.getData<{
      onUpdated?: () => Promise<void> | void;
      payment?: Payment;
    }>();
    const p = data?.payment;
    paymentId.value = Number(p?.id ?? 0);
    onUpdated.value = data?.onUpdated ?? null;
    refundOf.value = p?.refund_of ?? null;
    // 退款行金额为负数，取绝对值展示，提交时再按类型还原符号
    form.amount = Math.abs(Number(p?.amount ?? 0));
    form.payment_method = p?.payment_method ?? 'WC';
    form.transaction_id = p?.transaction_id ?? '';
    form.pay_time = p?.pay_time ?? null;
    form.notes = p?.notes ?? '';
  },
  title: '编辑支付记录',
});
</script>

<template>
  <Modal>
    <AForm layout="vertical">
      <AFormItem v-if="isRefundRow" label="对应收款">
        <span class="text-sm">#{{ refundOf }}</span>
      </AFormItem>
      <AFormItem :label="isRefundRow ? '退款金额（元）' : '支付金额（元）'" required>
        <AInputNumber
          v-model:value="form.amount"
          class="w-full"
          :min="0.01"
          :precision="2"
        />
      </AFormItem>
      <AFormItem label="支付方式" required>
        <span v-if="isRefundRow" class="text-sm">
          {{ methodLabel(form.payment_method) }}
        </span>
        <ASelect v-else v-model:value="form.payment_method" :options="METHOD_OPTIONS" />
      </AFormItem>
      <AFormItem label="交易流水号">
        <AInput v-model:value="form.transaction_id" :maxlength="32" placeholder="可选" />
      </AFormItem>
      <AFormItem label="支付时间">
        <ADatePicker
          v-model:value="form.pay_time"
          class="w-full"
          show-time
          value-format="YYYY-MM-DDTHH:mm:ssZ"
        />
      </AFormItem>
      <AFormItem label="备注">
        <AInput v-model:value="form.notes" :maxlength="200" placeholder="可选" />
      </AFormItem>
    </AForm>
  </Modal>
</template>
