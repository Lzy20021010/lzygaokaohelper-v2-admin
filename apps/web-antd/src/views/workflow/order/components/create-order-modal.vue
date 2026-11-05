<script setup lang="ts">
/**
 * UI-G · 新建订单弹窗
 * 打开方：`api.setData({ studentId, examType, onCreated }).open()`
 *
 * 字段契约（后端 workflow/serializers/OrderSerializers.py 实测）：
 *  - service_type 必填，且必须与考生 exam_type 匹配（GK→VP、VE→GP），否则后端 400
 *  - total_amount 必填且 > 0
 *  - notes 选填
 * 🔴 paid_amount 是只读派生字段，**传了会报错** ⇒ 本表单绝不放该字段、绝不出现在 body 里
 */
import type { ServiceType } from '#/api/workflow/order';

import { ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { message } from 'ant-design-vue';

import { useVbenForm } from '#/adapter/form';
import { createOrder } from '#/api/workflow/order';

defineOptions({
  name: 'CreateOrderModal',
});

const SERVICE_TYPE_OPTIONS = [
  { label: '福建高考志愿填报规划1V1咨询', value: 'VP' },
  { label: '福建高职分类考试志愿填报规划1V1咨询', value: 'GP' },
];

/** 考生考试类型 → 服务类型（与后端 EXAM_TYPE_TO_SERVICE_TYPE 一致） */
const EXAM_TO_SERVICE: Record<string, ServiceType> = {
  GK: 'VP',
  VE: 'GP',
};

const studentId = ref(0);
const presetServiceType = ref<ServiceType>('VP');
const onCreated = ref<(() => Promise<void> | void) | null>(null);

const [Form, formApi] = useVbenForm({
  layout: 'vertical',
  schema: [
    {
      component: 'Select',
      componentProps: {
        options: SERVICE_TYPE_OPTIONS,
      },
      fieldName: 'service_type',
      label: '服务类型',
      rules: 'selectRequired',
    },
    {
      component: 'InputNumber',
      componentProps: {
        class: 'w-full',
        min: 0.01,
        placeholder: '请输入订单总额（>0）',
        precision: 2,
      },
      fieldName: 'total_amount',
      label: '订单总额（元）',
      rules: 'required',
    },
    {
      component: 'Textarea',
      componentProps: {
        maxlength: 200,
        placeholder: '可选',
        rows: 3,
      },
      fieldName: 'notes',
      label: '备注',
    },
  ],
  showDefaultActions: false,
});

const [Modal, modalApi] = useVbenModal({
  cancelText: '取消',
  confirmText: '创建',
  onCancel() {
    modalApi.close();
  },
  async onConfirm() {
    try {
      await formApi.validate();
    } catch {
      // 校验不通过：保持弹窗与已填数据
      return;
    }
    const values = await formApi.getValues();
    modalApi.setState({ confirmLoading: true });
    try {
      await createOrder(studentId.value, {
        notes: values.notes || null,
        service_type: values.service_type,
        total_amount: String(values.total_amount),
      } as any);
      message.success('订单创建成功');
      await onCreated.value?.();
      modalApi.close();
    } catch {
      // 失败提示由 requestClient 拦截器统一弹出；保留弹窗与已填数据
    } finally {
      modalApi.setState({ confirmLoading: false });
    }
  },
  async onOpenChange(isOpen: boolean) {
    if (!isOpen) {
      return;
    }
    const data = modalApi.getData<{
      examType?: string;
      onCreated?: () => Promise<void> | void;
      studentId?: number;
    }>();
    studentId.value = Number(data?.studentId ?? 0);
    onCreated.value = data?.onCreated ?? null;
    presetServiceType.value = EXAM_TO_SERVICE[data?.examType ?? ''] ?? 'VP';
    // 🔴 resetForm 与 setValues 均返回 Promise，必须 await 串行，否则预选值可能被重置覆盖
    await formApi.resetForm();
    await formApi.setValues({ service_type: presetServiceType.value });
  },
  title: '新建订单',
});
</script>

<template>
  <Modal>
    <Form />
  </Modal>
</template>
