<script setup lang="ts">
/**
 * 编辑订单弹窗（FE-W21-18B）
 * 打开方：`api.setData({ order, onUpdated }).open()`
 *
 * 🔴 字段只有两个：订单总额、备注。
 *    不放 service_type（改了会触发「服务类型与考试类型不匹配」）、不放 student、
 *    不放 product（改产品要过重复开单校验，语义上不属于「改单」）、
 *    绝不放 paid_amount（只读派生，传了后端 400）。
 */
import { reactive, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import {
  Form as AForm,
  FormItem as AFormItem,
  InputNumber as AInputNumber,
  Textarea as ATextarea,
  message,
} from 'ant-design-vue';

import { patchOrder } from '#/api/workflow/order';

defineOptions({ name: 'EditOrderModal' });

const orderId = ref<number>(0);
const onUpdated = ref<null | (() => Promise<void> | void)>(null);
const form = reactive({ notes: '', total_amount: 0 });

const [Modal, modalApi] = useVbenModal({
  cancelText: '取消',
  confirmText: '保存',
  onCancel() {
    modalApi.close();
  },
  async onConfirm() {
    if (!form.total_amount || form.total_amount <= 0) {
      message.warning('订单总额必须大于 0');
      return;
    }
    try {
      await patchOrder(orderId.value, {
        notes: form.notes || null,
        total_amount: String(form.total_amount),
      });
      message.success('订单已更新');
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
      order?: { id: number; notes?: null | string; total_amount?: string };
    }>();
    orderId.value = Number(data?.order?.id ?? 0);
    onUpdated.value = data?.onUpdated ?? null;
    form.total_amount = Number(data?.order?.total_amount ?? 0);
    form.notes = data?.order?.notes ?? '';
  },
  title: '编辑订单',
});
</script>

<template>
  <Modal>
    <AForm layout="vertical">
      <AFormItem label="订单总额（元）" required>
        <AInputNumber
          v-model:value="form.total_amount"
          class="w-full"
          :min="0.01"
          :precision="2"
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
      <p class="text-sm text-muted-foreground">
        已付金额由支付记录汇总，这里不能直接修改。
      </p>
    </AForm>
  </Modal>
</template>
