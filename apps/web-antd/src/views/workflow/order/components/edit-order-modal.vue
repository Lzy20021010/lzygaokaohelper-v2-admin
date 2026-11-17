<script setup lang="ts">
/**
 * 编辑订单弹窗（FE-W21-18B）
 * 打开方：`api.setData({ order, onUpdated }).open()`
 *
 * 🔴 字段：服务产品（必填，可变更）、订单总额、备注。
 *    不放 student；绝不放 paid_amount（只读派生，传了后端 400）。
 * 🔴 产品每次都提交：后端对任何一次修改都按「最终产品」核验省份／类型／年度／
 *    接单窗口／重复开单，少发一个字段并不会跳过校验。
 */
import type { Order } from '#/api/workflow/order';
import type { ServiceProduct } from '#/api/workflow/product';

import { reactive, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import {
  Form as AForm,
  FormItem as AFormItem,
  InputNumber as AInputNumber,
  Select as ASelect,
  Textarea as ATextarea,
  message,
} from 'ant-design-vue';

import { patchOrder } from '#/api/workflow/order';
import { getProducts } from '#/api/workflow/product';
import { getStudentDetail } from '#/api/workflow/student';

defineOptions({ name: 'EditOrderModal' });

const orderId = ref<number>(0);
const onUpdated = ref<null | (() => Promise<void> | void)>(null);
/** 订单原产品 ID：仅用于「当前产品不在可选范围时兜底并入选项」，与提交无关 */
const originalProductId = ref<null | number>(null);
/** 已付金额：仅用于给出核对提示，不参与提交 */
const paidAmount = ref(0);
const productOptions = ref<{ label: string; value: number }[]>([]);
const productMap = ref<Record<number, ServiceProduct>>({});
const form = reactive<{
  notes: string;
  product: null | number;
  total_amount: number;
}>({ notes: '', product: null, total_amount: 0 });

/**
 * 可选产品：与新建订单同口径，按考生省份／考试类型／招生年份／接单时间过滤，
 * 选项文本带出该产品对本考生的实际定价（后端 final_price）。
 * 🔴 当前订单的产品可能因停用或考生条件变化掉出可选范围 —— 必须保留为选项，
 *    否则一打开弹窗就等于逼用户改产品。
 */
async function loadProductOptions(
  studentId: number,
  currentProductId: null | number,
  currentProductName: null | string,
) {
  const fallbackLabel =
    currentProductName ?? (currentProductId ? `产品 #${currentProductId}` : '');
  try {
    const response: any = await getStudentDetail(studentId);
    const student = response?.data ?? response;
    const list =
      (await getProducts({
        admission_year: student?.admission_year ?? undefined,
        exam_type: student?.exam_type || undefined,
        order_date: student?.order_date ?? undefined,
        province: student?.exam_province || undefined,
      })) ?? [];
    const map: Record<number, ServiceProduct> = {};
    for (const p of list) {
      map[p.id] = p;
    }
    productMap.value = map;
    const options = list.map((p) => ({
      label:
        p.final_price === null || p.final_price === undefined
          ? p.name
          : `${p.name}（¥${Number(p.final_price).toFixed(2)}）`,
      value: p.id,
    }));
    if (
      currentProductId &&
      !options.some((o) => o.value === currentProductId)
    ) {
      options.unshift({ label: fallbackLabel, value: currentProductId });
    }
    productOptions.value = options;
  } catch {
    productMap.value = {};
    productOptions.value = currentProductId
      ? [{ label: fallbackLabel, value: currentProductId }]
      : [];
  }
}

/** 选中产品 → 用该考生在该产品下的实际定价填入订单总额（仍可手改） */
function handleProductChange(value?: null | number) {
  const p = value ? productMap.value[value] : null;
  if (!p) {
    return;
  }
  const price = Number(p.final_price ?? 0);
  if (price > 0) {
    form.total_amount = price;
  }
}

const [Modal, modalApi] = useVbenModal({
  cancelText: '取消',
  confirmText: '保存',
  onCancel() {
    modalApi.close();
  },
  async onConfirm() {
    if (!form.product) {
      message.warning('请选择服务产品');
      return;
    }
    if (!form.total_amount || form.total_amount <= 0) {
      message.warning('订单总额必须大于 0');
      return;
    }
    // 始终提交产品：后端按「最终产品」跑全套核验，少发字段不会跳过校验
    const payload: Partial<Order> = {
      notes: form.notes || null,
      product: form.product,
      total_amount: String(form.total_amount),
    };
    try {
      await patchOrder(orderId.value, payload);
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
      order?: {
        id: number;
        notes?: null | string;
        paid_amount?: string;
        product?: null | number;
        product_name?: null | string;
        student?: number;
        student_id?: number;
        total_amount?: string;
      };
    }>();
    const order = data?.order;
    orderId.value = Number(order?.id ?? 0);
    onUpdated.value = data?.onUpdated ?? null;
    originalProductId.value = order?.product ?? null;
    paidAmount.value = Number(order?.paid_amount ?? 0);
    form.product = order?.product ?? null;
    form.total_amount = Number(order?.total_amount ?? 0);
    form.notes = order?.notes ?? '';
    productOptions.value = [];
    void loadProductOptions(
      Number(order?.student_id ?? order?.student ?? 0),
      originalProductId.value,
      order?.product_name ?? null,
    );
  },
  title: '编辑订单',
});
</script>

<template>
  <Modal>
    <AForm layout="vertical">
      <AFormItem label="服务产品" required>
        <ASelect
          v-model:value="form.product"
          :options="productOptions"
          placeholder="请选择服务产品"
          :dropdown-match-select-width="false"
          :dropdown-style="{ minWidth: '320px' }"
          @change="handleProductChange"
        />
      </AFormItem>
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
      <p v-if="paidAmount > 0" class="text-sm text-muted-foreground">
        该订单已有支付记录，变更服务产品后请核对订单总额与已付金额是否一致。
      </p>
    </AForm>
  </Modal>
</template>
