<script setup lang="ts">
/**
 * 产品新建／编辑弹窗
 * 打开方：`api.setData({ product?, onSaved }).open()`；`product` 缺省＝新建。
 *
 * 字段：名称（必填、≤60）、服务省份（多选必填，代码 FJ／JS）、适用考试类型（可空＝不限）、
 *       基础定价（必填 ≥0）、分档定价（省份 × 考试类型，可选）、支持多次开单、服务内容。
 *
 * 🔴 省份用代码，中文只作 label；含江苏时考试类型固定为 GK（江苏无高职分类考试，后端同校验）。
 * 🔴 分档定价两个维度都留空的行提交前剔除（等价于基础定价，后端会拒）。
 */
import type {
  ProductExamType,
  ProductProvinceCode,
  ServiceProduct,
} from '#/api/workflow/product';

import { computed, reactive, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import {
  Button as AButton,
  Form as AForm,
  FormItem as AFormItem,
  Input as AInput,
  InputNumber as AInputNumber,
  Select as ASelect,
  Switch as ASwitch,
  message,
} from 'ant-design-vue';

import { createProduct, updateProduct } from '#/api/workflow/product';

import RichTextEditor from './rich-text-editor.vue';

defineOptions({ name: 'ProductEditModal' });

const PROVINCE_OPTIONS = [
  { label: '福建', value: 'FJ' as ProductProvinceCode },
  { label: '江苏', value: 'JS' as ProductProvinceCode },
];

const EXAM_TYPE_OPTIONS = [
  { label: '不限', value: '' as ProductExamType },
  { label: '普通高考', value: 'GK' as ProductExamType },
  { label: '高职分类考试', value: 'VE' as ProductExamType },
];

const ANY_OPTION = { label: '不限', value: '' };

interface RuleRow {
  exam_type: ProductExamType;
  price: number;
  province: '' | ProductProvinceCode;
  uid: number;
}

const product = ref<null | ServiceProduct>(null);
const onSaved = ref<(() => Promise<void> | void) | null>(null);
const submitting = ref(false);
let ruleUid = 0;

const form = reactive({
  name: '',
  provinces: [] as ProductProvinceCode[],
  exam_type: '' as ProductExamType,
  price: 0 as number,
  price_rules: [] as RuleRow[],
  allow_repeat: false,
  service_content: '',
});

const errors = reactive({ name: '', price: '', provinces: '' });

const editing = computed(() => product.value !== null);

/** 含江苏 ⇒ 只能普通高考（江苏没有高职分类考试） */
const jsOnlyGk = computed(() => form.provinces.includes('JS'));

/** 顶层考试类型选项：含江苏时只剩「不限／普通高考」 */
const examTypeOptions = computed(() => {
  if (!jsOnlyGk.value) {
    return EXAM_TYPE_OPTIONS;
  }
  return EXAM_TYPE_OPTIONS.filter((o) => o.value === '' || o.value === 'GK');
});

/** 分档行的考试类型选项：产品本身限了类型时，不能再出现其它类型的档位 */
const ruleExamOptions = computed(() => {
  if (form.exam_type === '') {
    return EXAM_TYPE_OPTIONS;
  }
  return EXAM_TYPE_OPTIONS.filter(
    (o) => o.value === '' || o.value === form.exam_type,
  );
});

/** 分档行的省份选项：只能在本产品服务省份内（外加「不限」） */
const ruleProvinceOptions = computed(() => [
  ANY_OPTION,
  ...PROVINCE_OPTIONS.filter((o) => form.provinces.includes(o.value)),
]);

function addRule() {
  form.price_rules.push({
    exam_type: '',
    price: form.price,
    province: '',
    uid: ++ruleUid,
  });
}

function removeRule(index: number) {
  form.price_rules.splice(index, 1);
}

function resetForm() {
  form.name = '';
  form.provinces = [];
  form.exam_type = '';
  form.price = 0;
  form.price_rules = [];
  form.allow_repeat = false;
  form.service_content = '';
  errors.name = '';
  errors.provinces = '';
  errors.price = '';
}

function fillForm(row: ServiceProduct) {
  form.name = row.name ?? '';
  form.provinces = [...(row.provinces ?? [])];
  form.exam_type = (row.exam_type ?? '') as ProductExamType;
  form.price = Number(row.price ?? 0);
  form.price_rules = (row.price_rules ?? []).map((rule) => ({
    exam_type: (rule.exam_type ?? '') as ProductExamType,
    price: Number(rule.price ?? 0),
    province: (rule.province ?? '') as '' | ProductProvinceCode,
    uid: ++ruleUid,
  }));
  form.allow_repeat = Boolean(row.allow_repeat);
  form.service_content = row.service_content ?? '';
  errors.name = '';
  errors.provinces = '';
  errors.price = '';
}

/** 省份变化：一旦含江苏，顶层类型强制 GK，并把不合法的档位类型一并纠正 */
function handleProvincesChange(value: ProductProvinceCode[]) {
  form.provinces = value;
  if (!jsOnlyGk.value) {
    return;
  }
  form.exam_type = 'GK';
  for (const rule of form.price_rules) {
    if (rule.exam_type !== '' && rule.exam_type !== 'GK') {
      rule.exam_type = 'GK';
    }
  }
}

/** 顶层类型变化：超出新范围的档位类型一律清回「不限」，避免提交时才被后端拦 */
function handleExamTypeChange(value: ProductExamType) {
  form.exam_type = value;
  if (!value) {
    return;
  }
  for (const rule of form.price_rules) {
    if (rule.exam_type !== '' && rule.exam_type !== value) {
      rule.exam_type = '';
    }
  }
}

function validate(): boolean {
  errors.name = form.name.trim() ? '' : '请输入产品名称';
  errors.provinces = form.provinces.length > 0 ? '' : '请至少选择一个服务省份';
  errors.price = form.price >= 0 ? '' : '定价不能为负数';
  if (errors.name || errors.provinces || errors.price) {
    return false;
  }
  for (const rule of form.price_rules) {
    if (!rule.province && !rule.exam_type) {
      message.warning(
        '分档定价需要至少指定省份或考试类型；统一定价直接填基础定价即可',
      );
      return false;
    }
  }
  return true;
}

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
  if (!validate()) {
    return;
  }
  submitting.value = true;
  try {
    const payload: Partial<ServiceProduct> = {
      allow_repeat: form.allow_repeat,
      exam_type: form.exam_type,
      name: form.name.trim(),
      price: String(form.price),
      price_rules: form.price_rules.map((rule) => ({
        exam_type: rule.exam_type,
        price: String(rule.price),
        province: rule.province,
      })),
      provinces: form.provinces,
      service_content: form.service_content,
    };
    if (product.value) {
      await updateProduct(product.value.id, payload);
      message.success('产品已更新');
    } else {
      await createProduct(payload);
      message.success('产品已创建');
    }
    await onSaved.value?.();
    modalApi.close();
  } catch (e) {
    // 拦截器已对 /products/ 的 400 静默，这里展示具体业务原因（如「已存在同名产品」）
    message.error(extract400Message(e) || '产品保存失败');
  } finally {
    submitting.value = false;
  }
}

const [Modal, modalApi] = useVbenModal({
  cancelText: '取消',
  confirmText: '保存',
  onCancel() {
    modalApi.close();
  },
  onConfirm: handleConfirm,
  onOpenChange(isOpen: boolean) {
    if (!isOpen) {
      return;
    }
    const data = modalApi.getData<{
      onSaved?: () => Promise<void> | void;
      product?: ServiceProduct;
    }>();
    product.value = data?.product ?? null;
    onSaved.value = data?.onSaved ?? null;
    if (product.value) {
      fillForm(product.value);
    } else {
      resetForm();
    }
    modalApi.setState({ title: editing.value ? '编辑产品' : '新建产品' });
  },
  title: '新建产品',
});
</script>

<template>
  <Modal>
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

      <AFormItem label="适用考试类型">
        <ASelect
          v-model:value="form.exam_type"
          :options="examTypeOptions"
          @change="handleExamTypeChange"
        />
        <div v-if="jsOnlyGk" class="mt-1 text-xs text-muted-foreground">
          服务省份包含江苏，考试类型固定为普通高考。
        </div>
      </AFormItem>

      <AFormItem
        label="基础定价（元）"
        required
        :help="errors.price"
        :validate-status="errors.price ? 'error' : undefined"
      >
        <AInputNumber
          v-model:value="form.price"
          class="w-full"
          :min="0"
          :precision="2"
          :step="100"
        />
        <div class="mt-1 text-xs text-muted-foreground">
          没有命中下面任何一档时使用；所有省份与考试类型统一定价时只填这一项即可。
        </div>
      </AFormItem>

      <AFormItem label="分档定价">
        <div class="w-full space-y-2">
          <div
            v-for="(rule, index) in form.price_rules"
            :key="rule.uid"
            class="flex items-center gap-2"
          >
            <ASelect
              v-model:value="rule.province"
              class="shrink-0"
              :style="{ width: '7rem' }"
              :options="ruleProvinceOptions"
            />
            <ASelect
              v-model:value="rule.exam_type"
              class="shrink-0"
              :style="{ width: '8rem' }"
              :options="ruleExamOptions"
            />
            <div class="min-w-0 flex-1">
              <AInputNumber
                v-model:value="rule.price"
                class="w-full"
                :min="0"
                :precision="2"
                :step="100"
              />
            </div>
            <AButton
              danger
              size="small"
              type="link"
              class="shrink-0"
              @click="removeRule(index)"
            >
              删除
            </AButton>
          </div>
          <AButton size="small" type="dashed" @click="addRule">
            添加一档
          </AButton>
          <div class="text-xs text-muted-foreground">
            留空表示该维度不限；同一「省份＋考试类型」组合只能有一条。按省份或考试类型区分价格时在此添加。
            例：福建按普通高考与高职分类考试分别定价，就选同一省份、两个类型各加一档。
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
                : '同一考生只能开通一次，已开通时新建订单会被拦下'
            }}
          </span>
        </div>
      </AFormItem>

      <AFormItem label="服务内容">
        <RichTextEditor v-model="form.service_content" />
      </AFormItem>
    </AForm>
  </Modal>
</template>
