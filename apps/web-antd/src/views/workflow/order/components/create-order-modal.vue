<script setup lang="ts">
/**
 * UI-G · 新建订单弹窗
 * 打开方：`api.setData({ studentId, examType, onCreated }).open()`
 *
 * 字段契约（后端 workflow/serializers/OrderSerializers.py 实测）：
 *  - 服务产品必填；后端按考生省份／考试类型／招生年份／接单时间校验，不匹配直接 400
 *  - total_amount 必填且 > 0
 *  - notes 选填
 * 🔴 paid_amount 是只读派生字段，**传了会报错** ⇒ 本表单绝不放该字段、绝不出现在 body 里
 */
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

const studentId = ref(0);
/** 考生招生年份与接单时间：用于只回该考生可用的产品（后端按这两个参数过滤） */
const admissionYear = ref<number | undefined>(undefined);
const orderDate = ref<string | undefined>(undefined);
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
async function loadProductOptions(
  province?: string,
  examType?: string,
  year?: number,
  date?: string,
) {
  try {
    const list =
      (await getProducts({
        admission_year: year,
        exam_type: examType || undefined,
        order_date: date,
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
        // 下拉宽度不跟随触发框：选项带价格后文本较长，跟随会被省略号截断
        // 注：本项目 ant-design-vue 4.x 用下拉宽度属性（5.x 的写法在此版本静默失效）
        dropdownMatchSelectWidth: false,
        dropdownStyle: { minWidth: '320px' },
      },
      fieldName: 'product',
      label: '服务产品',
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
      admissionYear?: number;
      examProvince?: string;
      examType?: string;
      existingProductIds?: number[];
      onCreated?: () => Promise<void> | void;
      orderDate?: string;
      studentId?: number;
    }>();
    studentId.value = Number(data?.studentId ?? 0);
    onCreated.value = data?.onCreated ?? null;
    admissionYear.value = data?.admissionYear;
    orderDate.value = data?.orderDate;
    existingProductIds.value = data?.existingProductIds ?? [];
    await formApi.resetForm();
    await loadProductOptions(
      data?.examProvince,
      data?.examType,
      data?.admissionYear,
      data?.orderDate,
    );
  },
  title: '新建订单',
});
</script>

<template>
  <Modal>
    <Form />
  </Modal>
</template>
