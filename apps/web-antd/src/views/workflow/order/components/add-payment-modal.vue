<script setup lang="ts">
/**
 * 订单支付记录新增弹窗（收款／退款）
 * 打开方：`api.setData({ orderId, payments, onCreated }).open()`
 * 不变项：
 *  - W-1 契约：只走 POST /orders/{id}/payments/，绝不 PUT 订单，body 不含只读 `paid_amount`；
 *  - 校验失败时 `onConfirm` 直接 return ⇒ 弹窗不关闭；
 *  - HITL 二次确认；提交失败保留弹窗与已填数据；成功后回调父页刷新订单。
 * 退款：必须选定一笔收款，金额前端填正数、提交取负；支付方式由后端沿用原笔。
 */
import type { Payment, PaymentMethod } from '#/api/workflow/order';

import { computed, reactive, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import {
  Form as AForm,
  FormItem as AFormItem,
  Input as AInput,
  InputNumber as AInputNumber,
  RadioButton as ARadioButton,
  RadioGroup as ARadioGroup,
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

function methodLabel(value?: string) {
  return METHOD_OPTIONS.find((m) => m.value === value)?.label ?? '-';
}

/** 金额展示格式（与订单页同款：¥ + 两位小数） */
function formatAmount(value: null | number | string | undefined) {
  return `¥${Number(value || 0).toFixed(2)}`;
}

const orderId = ref<number>(0);
const onCreated = ref<(() => Promise<void> | void) | null>(null);
const payments = ref<Payment[]>([]);
/** 订单是否已付清（由父页传入；已付清时只能登记退款） */
const settled = ref(false);
/** 订单总额（由父页传入；<= 0 或缺省时不设收款上限，避免误锁） */
const totalAmount = ref(0);
/** 订单已付金额（由父页传入） */
const paidAmount = ref(0);

const form = reactive({
  amount: undefined as number | undefined,
  payment_method: 'WC' as PaymentMethod,
  recordType: 'pay' as 'pay' | 'refund',
  refund_of: undefined as number | undefined,
  transaction_id: '',
  notes: '',
});

const isRefund = computed(() => form.recordType === 'refund');

/** 某笔收款已被退掉的合计（退款行为负数，求和即负值） */
function refundedOf(paymentId: number) {
  return payments.value
    .filter((p) => p.refund_of === paymentId)
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);
}

/** 某笔收款还能退多少 */
function availableOf(payment: Payment) {
  return Number(payment.amount || 0) + refundedOf(payment.id);
}

/** 可选原笔：只列还有可退余额的收款 */
const refundableOptions = computed(() =>
  payments.value
    .filter((p) => !p.refund_of && availableOf(p) > 0)
    .map((p) => ({
      label: `#${p.id}　${formatAmount(p.amount)}　${p.payment_method_display}${
        p.pay_time ? `　${String(p.pay_time).replace('T', ' ').slice(0, 16)}` : ''
      }`,
      value: p.id,
    })),
);

const selectedParent = computed(() => {
  if (!form.refund_of) return null;
  return payments.value.find((p) => p.id === form.refund_of) ?? null;
});

const availableAmount = computed(() =>
  selectedParent.value ? availableOf(selectedParent.value) : 0,
);

/** 剩余应收：收款金额上限，与退款模式的「可退余额」同构 */
const remainingAmount = computed(() => {
  if (!totalAmount.value) return;
  return Math.max(0, totalAmount.value - paidAmount.value);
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
    if (!form.amount || form.amount <= 0) {
      message.warning(
        isRefund.value ? '请输入大于 0 的退款金额' : '请输入大于 0 的支付金额',
      );
      return;
    }
    // 收款上限与退款同构：输入框已用 max 卡住，这里兜住粘贴／精度边界
    if (
      !isRefund.value &&
      remainingAmount.value !== undefined &&
      form.amount > remainingAmount.value
    ) {
      message.warning(
        `收款金额不能超过剩余应收 ${formatAmount(remainingAmount.value)}`,
      );
      return;
    }
    if (isRefund.value) {
      if (!selectedParent.value) {
        message.warning('请选择要退款的原支付记录');
        return;
      }
      if (form.amount > availableAmount.value) {
        message.warning(
          `退款金额不能超过该笔支付的可退余额 ${formatAmount(availableAmount.value)}`,
        );
        return;
      }
      confirmApi
        .setData({
          content: `确认对第 #${selectedParent.value.id} 笔支付（${formatAmount(
            selectedParent.value.amount,
          )}）退款 ${formatAmount(form.amount)}吗？确认后订单已付金额与状态将自动更新。`,
          okText: '确认退款',
          onOk: doCreatePayment,
          title: '确认登记退款',
        })
        .open();
      return;
    }
    confirmApi
      .setData({
        content: `确认为该订单补录 ${formatAmount(form.amount)}（${methodLabel(
          form.payment_method,
        )}）的支付记录吗？确认后订单已付金额与状态将自动更新。`,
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
      paidAmount?: number;
      payments?: Payment[];
      settled?: boolean;
      totalAmount?: number;
    }>();
    orderId.value = Number(data?.orderId ?? 0);
    onCreated.value = data?.onCreated ?? null;
    payments.value = data?.payments ?? [];
    settled.value = data?.settled ?? false;
    totalAmount.value = Number(data?.totalAmount ?? 0);
    paidAmount.value = Number(data?.paidAmount ?? 0);
    // 已付清订单只能登记退款，直接落到退款模式，避免用户白填一遍收款
    form.recordType = settled.value ? 'refund' : 'pay';
    form.amount = undefined;
    form.payment_method = 'WC';
    form.refund_of = undefined;
    form.transaction_id = '';
    form.notes = '';
  },
  title: '新增支付记录',
});

async function doCreatePayment() {
  modalApi.setState({ confirmLoading: true });
  try {
    // W-1：只走新增支付通道，绝不 PUT 订单；body 不含 paid_amount（该字段不可写）
    const payload: Partial<Payment> = {
      amount: String(isRefund.value ? -Math.abs(form.amount!) : form.amount),
      payment_method: isRefund.value
        ? (selectedParent.value?.payment_method ?? 'WC')
        : form.payment_method,
      refund_of: isRefund.value ? form.refund_of : null,
      transaction_id: form.transaction_id || null,
      notes: form.notes || null,
    };
    await createPayment(orderId.value, payload);
    message.success(isRefund.value ? '退款记录登记成功' : '支付记录新增成功');
    await onCreated.value?.();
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
      <AFormItem label="记录类型" required>
        <ARadioGroup v-model:value="form.recordType">
          <ARadioButton value="pay" :disabled="settled">收款</ARadioButton>
          <ARadioButton value="refund">退款</ARadioButton>
        </ARadioGroup>
        <div v-if="settled" class="mt-1 text-xs text-muted-foreground">
          订单已付清，不能再记录收款。
        </div>
      </AFormItem>

      <AFormItem v-if="isRefund" label="对应原支付记录" required>
        <ASelect
          v-model:value="form.refund_of"
          :options="refundableOptions"
          :placeholder="
            refundableOptions.length
              ? '请选择要退款的那笔收款'
              : '该订单没有可退款的收款记录'
          "
        />
      </AFormItem>

      <AFormItem
        v-if="isRefund && selectedParent"
        label="可退余额"
      >
        <span class="text-base font-semibold">
          {{ formatAmount(availableAmount) }}
        </span>
      </AFormItem>

      <AFormItem :label="isRefund ? '退款金额（元）' : '支付金额（元）'" required>
        <AInputNumber
          v-model:value="form.amount"
          :max="isRefund ? availableAmount : remainingAmount"
          :min="0.01"
          :precision="2"
          addon-before="¥"
          :placeholder="isRefund ? '请输入退款金额（> 0）' : '请输入支付金额（> 0）'"
          style="width: 100%"
        />
      </AFormItem>

      <AFormItem label="支付方式" required>
        <span v-if="isRefund" class="text-sm">
          {{ methodLabel(selectedParent?.payment_method) }}
        </span>
        <ASelect
          v-else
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
