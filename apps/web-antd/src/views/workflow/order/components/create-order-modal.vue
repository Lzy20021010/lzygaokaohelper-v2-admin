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

import type { ServiceProduct } from '#/api/workflow/product';

import { getProducts } from '#/api/workflow/product';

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
const productOptions = ref<{ label: string; value: number }[]>([]);
const productMap = ref<Record<number, ServiceProduct>>({});
const existingProductIds = ref<number[]>([]);

/**
 * 服务产品（产品管理立项 2026-11-16 §五.5）
 * - 选项按「考生省份 ＋ 考生考试类型」过滤；
 *   考生省份已是代码（FJ/JS），与产品省份同口径，**直接透传，不要转中文**；
 * - 选项文本用 `final_price`（后端按省份×考试类型解析后的价），选中即带出为订单总额
 *   默认值，**字段仍可手改**（立项 §三 ④）；
 * - 不支持重复开单的产品若该考生已开通，只提示不阻断（拦截落点在后端）。
 */
async function loadProductOptions(province?: string, examType?: string) {
  try {
    const list =
      (await getProducts({
        exam_type: examType || undefined,
        province: province || undefined,
      })) ?? [];
    const map: Record<number, ServiceProduct> = {};
    for (const p of list) {
      map[p.id] = p;
    }
    productMap.value = map;
    productOptions.value = list.map((p) => ({
      label:
        p.final_price === null || p.final_price === undefined
          ? p.name
          : `${p.name}（¥${Number(p.final_price).toFixed(2)}）`,
      value: p.id,
    }));
    // 🔴 updateSchema 是同步方法（packages/@core/ui-kit/form-ui/src/form-api.ts:374），
    //    加 await 会触发 @typescript-eslint/await-thenable，**不要**加
    formApi.updateSchema([
      {
        componentProps: { options: productOptions.value },
        fieldName: 'product',
      },
    ]);
  } catch {
    productMap.value = {};
    productOptions.value = [];
  }
}

function handleProductChange(value?: number) {
  const p = value ? productMap.value[value] : null;
  if (!p) {
    return;
  }
  // 🔴 用 final_price：后端已按「考生省份 × 考生考试类型」解析好该产品的实际定价，
  //    前端不要再自己实现「精确档 → 同省不限类型 → 不限省限类型 → 基础价」的优先级。
  void formApi.setValues({
    total_amount: Number(p.final_price ?? 0),
  });
  if (!p.allow_repeat && existingProductIds.value.includes(p.id)) {
    message.warning(`该考生已开通过「${p.name}」，该产品不支持重复开单`);
  }
}

const [Form, formApi] = useVbenForm({
  layout: 'vertical',
  schema: [
    {
      component: 'Select',
      componentProps: {
        onChange: handleProductChange,
        options: [],
        placeholder: '请选择服务产品',
      },
      fieldName: 'product',
      label: '服务产品',
      rules: 'selectRequired',
    },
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
    // 🔴 formApi.validate() 返回 { valid, errors }，**不会抛异常**；必须读 valid，
    //    否则产品/总额未填也会继续发请求（FE-W21-29 R2 实测发现）。
    const { valid } = await formApi.validate();
    if (!valid) {
      // 校验不通过：保持弹窗与已填数据
      return;
    }
    const values = await formApi.getValues();
    modalApi.setState({ confirmLoading: true });
    try {
      await createOrder(studentId.value, {
        notes: values.notes || null,
        product: values.product,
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
      examProvince?: string;
      examType?: string;
      existingProductIds?: number[];
      onCreated?: () => Promise<void> | void;
      studentId?: number;
    }>();
    studentId.value = Number(data?.studentId ?? 0);
    onCreated.value = data?.onCreated ?? null;
    presetServiceType.value = EXAM_TO_SERVICE[data?.examType ?? ''] ?? 'VP';
    // 🔴 resetForm 与 setValues 均返回 Promise，必须 await 串行，否则预选值可能被重置覆盖
    existingProductIds.value = data?.existingProductIds ?? [];
    await formApi.resetForm();
    await formApi.setValues({ service_type: presetServiceType.value });
    await loadProductOptions(data?.examProvince, data?.examType);
  },
  title: '新建订单',
});
</script>

<template>
  <Modal>
    <Form />
  </Modal>
</template>
