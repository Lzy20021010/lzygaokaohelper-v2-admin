<script setup lang="ts">
/**
 * 产品新建／编辑抽屉
 * 打开方：`productDrawerApi.setData({ product?, onSaved }).open()`；`product` 缺省＝新建。
 *
 * 字段：名称（必填、≤60）、有效招生年份（必填、**新增与编辑均只读**：新建取列表顶部年份筛选，
 *       编辑取产品原年度）、有效接单起止时间（必填，日期区间，限招生年度及其前一年）、
 *       服务省份（多选必填，代码 FJ／JS）、适用考试类型（多选必填，必须落到具体类型）、
 *       定价（省份 × 考试类型矩阵，逐格填金额）、支持多次开单、服务内容。
 *
 * 🔴 省份用代码，中文只作 label；含江苏时考试类型固定为 GK（江苏无高职分类考试，后端同校验）。
 * 🔴 定价矩阵＝服务省份 × 适用考试类型 的笛卡尔积，一档不能缺（后端强制全覆盖，无基础定价兜底）。
 * 🔴 矩阵单元格顺序按「先省份后类型」展开，不提供增删行，行数完全由上面两个多选决定。
 */
import type {
  ProductExamType,
  ProductProvinceCode,
  ServiceProduct,
} from '#/api/workflow/product';

import { computed, reactive, ref, watch } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import {
  Form as AForm,
  FormItem as AFormItem,
  Input as AInput,
  InputNumber as AInputNumber,
  RangePicker as ARangePicker,
  Select as ASelect,
  Switch as ASwitch,
  message,
} from 'ant-design-vue';

import { createProduct, updateProduct } from '#/api/workflow/product';

import RichTextEditor from './rich-text-editor.vue';

defineOptions({ name: 'ProductEditDrawer' });

const PROVINCE_OPTIONS = [
  { label: '福建', value: 'FJ' as ProductProvinceCode },
  { label: '江苏', value: 'JS' as ProductProvinceCode },
];

const EXAM_TYPE_OPTIONS = [
  { label: '普通高考', value: 'GK' as ProductExamType },
  { label: '高职分类考试', value: 'VE' as ProductExamType },
];

function provinceLabel(code: ProductProvinceCode) {
  return PROVINCE_OPTIONS.find((o) => o.value === code)?.label ?? code;
}

function examTypeLabel(code: ProductExamType) {
  return EXAM_TYPE_OPTIONS.find((o) => o.value === code)?.label ?? code;
}

/** 新建时若列表未带年度（理论上不会），退到当前自然年 */
const CURRENT_YEAR = new Date().getFullYear();

const product = ref<null | ServiceProduct>(null);
const onSaved = ref<(() => Promise<void> | void) | null>(null);
const submitting = ref(false);

const form = reactive({
  name: '',
  // 招生年份不在本抽屉里选：新建＝列表顶部年份筛选的当前值，编辑＝该产品原年度
  valid_year: null as null | number,
  order_range: null as null | string[],
  provinces: [] as ProductProvinceCode[],
  exam_types: [] as ProductExamType[],
  allow_repeat: false,
  service_content: '',
});

/** 定价矩阵取值：键 `省份|类型`，值即金额；取消勾选不清值，切回来不丢已填数 */
const priceCells = reactive<Record<string, null | number>>({});

const cellKey = (p: ProductProvinceCode, e: ProductExamType) => `${p}|${e}`;

/** 渲染用的笛卡尔积：服务省份 × 适用考试类型 */
const cells = computed(() =>
  form.provinces.flatMap((province) =>
    form.exam_types.map((examType) => ({
      examTypeLabel: examTypeLabel(examType),
      key: cellKey(province, examType),
      provinceLabel: provinceLabel(province),
    })),
  ),
);

const errors = reactive({
  exam_types: '',
  name: '',
  order_range: '',
  provinces: '',
  valid_year: '',
});
const cellErrors = reactive<Record<string, string>>({});

const editing = computed(() => product.value !== null);

/** 含江苏 ⇒ 只能普通高考（江苏没有高职分类考试） */
const jsOnlyGk = computed(() => form.provinces.includes('JS'));

/** 含江苏时「高职分类考试」置灰 */
const examTypeOptions = computed(() =>
  EXAM_TYPE_OPTIONS.map((o) => ({
    ...o,
    disabled: jsOnlyGk.value && o.value !== 'GK',
  })),
);

function clearCellErrors() {
  for (const key of Object.keys(cellErrors)) {
    delete cellErrors[key];
  }
}

function clearCellValues() {
  for (const key of Object.keys(priceCells)) {
    delete priceCells[key];
  }
}

/**
 * 招生年度的接单窗口：前一年 1 月 1 日 ~ 当年 12 月 31 日。
 * 例：2027 年度 ⇒ 2026-01-01 ~ 2027-12-31。
 */
function orderWindowBounds(year: null | number): [string, string] | null {
  if (!year) {
    return null;
  }
  return [`${year - 1}-01-01`, `${year}-12-31`];
}

/** 日期选择器禁用：超出接单窗口的日期不可选 */
function disabledOrderDate(current: any) {
  const bounds = orderWindowBounds(form.valid_year);
  if (!bounds) {
    return false;
  }
  const day = current.format('YYYY-MM-DD');
  return day < bounds[0] || day > bounds[1];
}

function resetForm() {
  form.name = '';
  form.valid_year = null;
  form.order_range = null;
  form.provinces = [];
  form.exam_types = [];
  form.allow_repeat = false;
  form.service_content = '';
  errors.name = '';
  errors.provinces = '';
  errors.exam_types = '';
  errors.valid_year = '';
  errors.order_range = '';
  clearCellValues();
  clearCellErrors();
}

function fillForm(row: ServiceProduct) {
  form.name = row.name ?? '';
  form.valid_year = row.valid_year ?? null;
  form.order_range =
    row.order_start_date && row.order_end_date
      ? [row.order_start_date, row.order_end_date]
      : null;
  form.provinces = [...(row.provinces ?? [])];
  form.exam_types = [...(row.exam_types ?? [])];
  form.allow_repeat = Boolean(row.allow_repeat);
  form.service_content = row.service_content ?? '';
  errors.name = '';
  errors.provinces = '';
  errors.exam_types = '';
  errors.valid_year = '';
  errors.order_range = '';
  clearCellValues();
  clearCellErrors();
  for (const rule of row.price_rules ?? []) {
    if (rule.province && rule.exam_type) {
      priceCells[cellKey(rule.province, rule.exam_type)] = Number(rule.price ?? 0);
    }
  }
}

/** 省份变化：一旦含江苏，考试类型强制为普通高考 */
function handleProvincesChange(value: ProductProvinceCode[]) {
  form.provinces = value;
  clearCellErrors();
  if (jsOnlyGk.value) {
    form.exam_types = ['GK'];
  }
}

function handleExamTypesChange(value: ProductExamType[]) {
  form.exam_types = value;
  clearCellErrors();
}

function validate(): boolean {
  errors.name = form.name.trim() ? '' : '请输入产品名称';
  errors.valid_year = form.valid_year ? '' : '未取到招生年份，请关闭后重新打开';
  errors.order_range =
    form.order_range?.[0] && form.order_range?.[1]
      ? ''
      : '请选择有效接单起止时间';
  // 接单时间必须落在「招生年度及其前一年」之内（后端同校验，这里先拦一次）
  const bounds = orderWindowBounds(form.valid_year);
  if (bounds && form.order_range?.[0] && form.order_range?.[1]) {
    if (form.order_range[0] < bounds[0] || form.order_range[1] > bounds[1]) {
      errors.order_range = `有效接单时间须在 ${bounds[0]} 至 ${bounds[1]} 之间`;
    }
  }
  errors.provinces = form.provinces.length > 0 ? '' : '请至少选择一个服务省份';
  errors.exam_types = form.exam_types.length > 0 ? '' : '请至少选择一个适用考试类型';
  clearCellErrors();
  if (
    errors.name ||
    errors.valid_year ||
    errors.order_range ||
    errors.provinces ||
    errors.exam_types
  ) {
    return false;
  }
  const missing: string[] = [];
  for (const cell of cells.value) {
    const value = priceCells[cell.key];
    if (value === null || value === undefined || Number(value) < 0) {
      cellErrors[cell.key] = '请填写该档定价';
      missing.push(`${cell.provinceLabel} · ${cell.examTypeLabel}`);
    }
  }
  if (missing.length > 0) {
    message.warning(`还有未定价的组合：${missing.join('、')}`);
    return false;
  }
  return true;
}

/**
 * 值变化后清掉已不成立的错误提示。
 * 只清不加：输入过程中不主动报错，避免用户刚聚焦就一片红。
 */
watch(
  () => [
    form.name,
    form.valid_year,
    form.order_range,
    form.provinces,
    form.exam_types,
  ],
  () => {
    if (errors.name && form.name.trim()) {
      errors.name = '';
    }
    if (errors.valid_year && form.valid_year) {
      errors.valid_year = '';
    }
    if (errors.order_range && form.order_range?.[0] && form.order_range?.[1]) {
      // 选全了还要落在接单窗口内才算「已不成立」，否则越界红字会被当场抹掉
      const bounds = orderWindowBounds(form.valid_year);
      if (
        !bounds ||
        (form.order_range[0] >= bounds[0] && form.order_range[1] <= bounds[1])
      ) {
        errors.order_range = '';
      }
    }
    if (errors.provinces && form.provinces.length > 0) {
      errors.provinces = '';
    }
    if (errors.exam_types && form.exam_types.length > 0) {
      errors.exam_types = '';
    }
  },
  { deep: true },
);

/**
 * 取后端 400 的业务文案（`errors` 内第一条）。
 * 拦截器只弹 `message`（如「产品创建失败」），具体原因在 `errors` 里，需要页面自展。
 */
function extract400Message(e: any): string {
  if (e?.errors && typeof e.errors === 'object') {
    const first = Object.values(e.errors)[0];
    if (Array.isArray(first) && first.length > 0) return String(first[0]);
  }
  return String(e?.message ?? '');
}

async function handleConfirm() {
  if (submitting.value || !validate()) {
    return;
  }
  submitting.value = true;
  try {
    const payload: Partial<ServiceProduct> = {
      allow_repeat: form.allow_repeat,
      exam_types: [...form.exam_types],
      name: form.name.trim(),
      order_end_date: form.order_range![1]!,
      order_start_date: form.order_range![0]!,
      price_rules: cells.value.map((cell) => ({
        exam_type: cell.key.split('|')[1] as ProductExamType,
        price: String(Number(priceCells[cell.key] ?? 0)),
        province: cell.key.split('|')[0] as ProductProvinceCode,
      })),
      provinces: [...form.provinces],
      service_content: form.service_content,
      valid_year: Number(form.valid_year),
    };
    if (product.value) {
      await updateProduct(product.value.id, payload);
      message.success('产品已更新');
    } else {
      await createProduct(payload);
      message.success('产品已创建');
    }
    await onSaved.value?.();
    drawerApi.close();
  } catch (e) {
    // 拦截器已对 /products/ 的 400 静默，这里展示具体业务原因（如「已存在同名产品」）
    message.error(extract400Message(e) || '产品保存失败');
  } finally {
    submitting.value = false;
  }
}

const [Drawer, drawerApi] = useVbenDrawer({
  cancelText: '取消',
  confirmText: '保存',
  onCancel() {
    drawerApi.close();
  },
  onConfirm: handleConfirm,
  onOpenChange(isOpen: boolean) {
    if (!isOpen) {
      return;
    }
    const data = drawerApi.getData<{
      onSaved?: () => Promise<void> | void;
      product?: ServiceProduct;
      /** 新建时由列表顶部的年份筛选带入；编辑时忽略（用产品自身的年度） */
      year?: number;
    }>();
    product.value = data?.product ?? null;
    onSaved.value = data?.onSaved ?? null;
    if (product.value) {
      fillForm(product.value);
    } else {
      resetForm();
      form.valid_year = data?.year ?? CURRENT_YEAR;
    }
    drawerApi.setState({ title: editing.value ? '编辑产品' : '新建产品' });
  },
  placement: 'right',
  title: '新建产品',
  // 抽屉默认宽 w-[520px]（popup-ui/src/drawer/drawer.vue:188），矩阵要放两列标签＋金额，
  // 用 class 覆盖到 640（cn() 会做 tailwind 合并）。**不要**写 width 属性，DrawerProps 没有这个字段。
  class: 'w-[640px]',
});
</script>

<template>
  <Drawer>
    <AForm layout="vertical">
      <AFormItem
        label="产品名称"
        required
        :help="errors.name"
        :validate-status="errors.name ? 'error' : undefined"
      >
        <AInput
          v-model:value="form.name"
          :maxlength="60"
          placeholder="如：福建高考志愿填报 1V1 咨询服务"
          show-count
        />
      </AFormItem>

      <AFormItem
        label="有效招生年份"
        required
        extra="该年度不可修改；如需维护其他年度的产品，请先在列表顶部切换年份"
        :help="errors.valid_year"
        :validate-status="errors.valid_year ? 'error' : undefined"
      >
        <AInput :value="form.valid_year ? `${form.valid_year}年` : ''" disabled />
      </AFormItem>

      <AFormItem
        label="有效接单起止时间"
        required
        extra="可选范围：招生年度及其前一年"
        :help="errors.order_range"
        :validate-status="errors.order_range ? 'error' : undefined"
      >
        <ARangePicker
          v-model:value="form.order_range"
          class="w-full"
          :disabled-date="disabledOrderDate"
          :placeholder="['开始日期', '结束日期']"
          value-format="YYYY-MM-DD"
        />
      </AFormItem>

      <AFormItem
        label="服务省份"
        required
        :help="errors.provinces"
        :validate-status="errors.provinces ? 'error' : undefined"
      >
        <ASelect
          v-model:value="form.provinces"
          mode="multiple"
          :options="PROVINCE_OPTIONS"
          placeholder="可多选"
          @change="handleProvincesChange"
        />
      </AFormItem>

      <AFormItem
        label="适用考试类型"
        required
        :help="errors.exam_types"
        :validate-status="errors.exam_types ? 'error' : undefined"
      >
        <ASelect
          v-model:value="form.exam_types"
          mode="multiple"
          :options="examTypeOptions"
          placeholder="可多选"
          @change="handleExamTypesChange"
        />
        <div v-if="jsOnlyGk" class="mt-1 text-xs text-muted-foreground">
          产品若面向江苏考生提供服务，则考试类型需固定为普通高考。
        </div>
      </AFormItem>

      <AFormItem label="定价（元）" required>
        <div class="w-full space-y-2">
          <div
            v-if="cells.length === 0"
            class="text-sm text-muted-foreground"
          >
            请先选择服务省份和适用考试类型
          </div>
          <div
            v-for="cell in cells"
            :key="cell.key"
            class="flex items-center gap-2"
          >
            <span
              class="shrink-0 text-sm text-muted-foreground"
              :style="{ width: '10rem' }"
            >
              {{ cell.provinceLabel }} · {{ cell.examTypeLabel }}
            </span>
            <div class="min-w-0 flex-1">
              <AInputNumber
                v-model:value="priceCells[cell.key]"
                class="w-full"
                :min="0"
                :precision="2"
                :step="100"
                :status="cellErrors[cell.key] ? 'error' : undefined"
                placeholder="请输入金额"
              />
            </div>
          </div>
          <div v-if="cells.length > 0" class="text-xs text-destructive">
            <span v-for="cell in cells" :key="`err-${cell.key}`">
              {{ cellErrors[cell.key] ? `${cell.provinceLabel} · ${cell.examTypeLabel} 未填写；` : '' }}
            </span>
          </div>
        </div>
      </AFormItem>

      <AFormItem label="支持多次开单">
        <div class="flex items-center gap-2">
          <ASwitch v-model:checked="form.allow_repeat" />
          <span class="text-sm text-muted-foreground">
            {{
              form.allow_repeat
                ? '同一考生可重复购买该产品'
                : '同一考生只能开通一次该产品'
            }}
          </span>
        </div>
      </AFormItem>

      <AFormItem label="服务内容">
        <RichTextEditor v-model="form.service_content" />
      </AFormItem>
    </AForm>
  </Drawer>
</template>
