<script setup lang="ts">
/**
 * FE-W3 · 上区筛选区：六条件「每字段单独占一行」（硬要求，禁止挤同行）。
 * 🔴 筛选只影响「打开候选池」的候选集，绝不过滤已填志愿行（区底小字常驻）。
 * W13：筛选表单走 useVbenForm（schema 驱动），chips 保持交互，自造 CSS 归零。
 */
import type { RankRecommendFilters } from '#/api/core_data/rank-recommend';

import { computed, watch } from 'vue';

import { Button as AButton, CheckableTag as ACheckableTag } from 'ant-design-vue';

import { SlidersHorizontal } from '@vben/icons';

import { useVbenForm } from '#/adapter/form';

const props = defineProps<{
  bandCounts?: { pillow?: number; rush?: number; safe?: number; stable?: number };
  loading?: boolean;
  majorSuggestions?: string[];
  modelValue: RankRecommendFilters;
  options?: { levels?: string[]; natures?: string[]; regions?: string[] };
}>();

const emit = defineEmits<{
  (e: 'open-pool'): void;
  (e: 'reset'): void;
  (e: 'update:modelValue', v: RankRecommendFilters): void;
}>();

const [FilterForm, formApi] = useVbenForm({
  layout: 'horizontal',
  // [4<4>] 表单仅作输入容器：关掉自带的重置/提交按钮（与头部「重置」重复）
  showDefaultActions: false,
  commonConfig: {
    componentProps: {
      class: 'w-full',
    },
  },
  schema: [
    {
      component: 'InputNumber',
      componentProps: {
        controlsPosition: 'right',
        max: 200000,
        min: 0,
        placeholder: '不限',
      },
      fieldName: 'tuition_max',
      label: '学费上限',
    },
    {
      component: 'InputNumber',
      componentProps: {
        controlsPosition: 'right',
        min: 0,
        placeholder: '不限',
      },
      fieldName: 'planned_min',
      label: '计划数下限',
    },
    {
      component: 'Input',
      componentProps: {
        allowClear: true,
        placeholder: '如：护理',
      },
      fieldName: 'major_keyword',
      label: '专业关键词',
    },
  ],
  wrapperClass: 'grid-cols-1',
  handleValuesChange: (values: any) => {
    emit('update:modelValue', {
      ...props.modelValue,
      major_keyword: values.major_keyword || undefined,
      planned_min: values.planned_min,
      tuition_max: values.tuition_max,
    });
  },
});

// 外部 modelValue 变化（如重置）时回填表单三个字段
watch(
  () => props.modelValue,
  (m) => {
    formApi.setValues({
      major_keyword: m.major_keyword ?? undefined,
      planned_min: m.planned_min,
      tuition_max: m.tuition_max,
    });
  },
  { immediate: true },
);

function patch<K extends keyof RankRecommendFilters>(
  key: K,
  value: RankRecommendFilters[K],
) {
  emit('update:modelValue', { ...props.modelValue, [key]: value });
}

function toggleMulti(key: 'region' | 'school_nature', value: string) {
  const cur = new Set(props.modelValue[key] ?? []);
  if (cur.has(value)) cur.delete(value);
  else cur.add(value);
  patch(key, [...cur]);
}

function isChecked(key: 'region' | 'school_nature', value: string) {
  return (props.modelValue[key] ?? []).includes(value);
}

// 省份 chips = 档案预填 ∪ 候选集实际出现过的 region（避免值域对不上）
const regionChips = computed(() => {
  const set = new Set([
    ...(props.options?.regions ?? []),
    ...(props.modelValue.region ?? []),
  ]);
  return [...set].filter(Boolean).sort();
});
const levelChips = computed(() => {
  const set = new Set([
    ...(props.options?.levels ?? []),
    ...(props.modelValue.education_level ? [props.modelValue.education_level] : []),
  ]);
  return [...set].filter(Boolean).sort();
});
const natureChips = computed(() => {
  const set = new Set([
    ...(props.options?.natures ?? []),
    ...(props.modelValue.school_nature ?? []),
  ]);
  return [...set].filter(Boolean).sort();
});
</script>

<template>
  <div class="rounded-lg border border-border bg-card p-6">
    <div class="mb-2 flex items-center gap-3">
      <h2 class="flex items-center text-base font-semibold">
      <SlidersHorizontal class="mr-2 size-4" />筛选区</h2>
      <span class="flex-1 text-sm text-muted-foreground">
        冲 {{ props.bandCounts?.rush ?? '—' }} ·
        稳 {{ props.bandCounts?.stable ?? '—' }} ·
        保 {{ props.bandCounts?.safe ?? '—' }} ·
        垫 {{ props.bandCounts?.pillow ?? '—' }}
      </span>
      <span class="flex gap-2">
        <AButton @click="emit('reset')">重置</AButton>
        <AButton :loading="props.loading" type="primary" @click="emit('open-pool')">
          打开候选池
        </AButton>
      </span>
    </div>

    <div class="flex gap-3 py-1">
      <span class="w-[84px] shrink-0 text-right text-sm leading-6 text-muted-foreground">省份</span>
      <span class="flex flex-wrap items-center gap-1">
        <ACheckableTag
          v-for="r in regionChips"
          :key="r"
          :checked="isChecked('region', r)"
          @change="toggleMulti('region', r)"
        >
          {{ r }}
        </ACheckableTag>
        <span v-if="regionChips.length === 0" class="text-sm text-muted-foreground">（暂无，档案与候选集均无省份）</span>
      </span>
    </div>

    <div class="flex gap-3 py-1">
      <span class="w-[84px] shrink-0 text-right text-sm leading-6 text-muted-foreground">院校层次</span>
      <span class="flex flex-wrap items-center gap-1">
        <ACheckableTag
          v-for="lv in levelChips"
          :key="lv"
          :checked="props.modelValue.education_level === lv"
          @change="patch('education_level', props.modelValue.education_level === lv ? undefined : lv)"
        >
          {{ lv }}
        </ACheckableTag>
        <span v-if="levelChips.length === 0" class="text-sm text-muted-foreground">（暂无）</span>
      </span>
    </div>

    <div class="flex gap-3 py-1">
      <span class="w-[84px] shrink-0 text-right text-sm leading-6 text-muted-foreground">办学性质</span>
      <span class="flex flex-wrap items-center gap-1">
        <ACheckableTag
          v-for="n in natureChips"
          :key="n"
          :checked="isChecked('school_nature', n)"
          @change="toggleMulti('school_nature', n)"
        >
          {{ n }}
        </ACheckableTag>
        <span v-if="natureChips.length === 0" class="text-sm text-muted-foreground">（暂无）</span>
      </span>
    </div>

    <FilterForm />

    <div v-if="(props.majorSuggestions ?? []).length > 0" class="flex gap-3 py-1">
      <span class="w-[84px] shrink-0 text-right text-sm leading-6 text-muted-foreground">推荐关键词</span>
      <span class="flex flex-wrap items-center gap-1">
        <ACheckableTag
          v-for="m in props.majorSuggestions ?? []"
          :key="m"
          :checked="props.modelValue.major_keyword === m"
          @change="patch('major_keyword', props.modelValue.major_keyword === m ? undefined : m)"
        >
          {{ m }}
        </ACheckableTag>
      </span>
    </div>

    <div class="mt-2 text-sm text-muted-foreground">
      筛选条件只影响「打开候选池」时的候选集，不会改动已填入志愿表的行。
    </div>
  </div>
</template>