<script setup lang="ts">
import type { Student } from '#/api/workflow/student';

import { computed } from 'vue';

import { Tag as ATag } from 'ant-design-vue';

import { EXAM_TYPE_OPTIONS, getEnumLabel } from '#/api/workflow/student';

// 候选类别枚举映射（本文件内补充，不新建文件）
const CANDIDATE_TYPE_OPTIONS = [
  { label: '物理组', value: 'WL' },
  { label: '历史组', value: 'LS' },
  { label: '面向高中生类', value: 'GS' },
];

const props = defineProps<{ student: null | Student }>();

const examTypeLabel = computed(() =>
  props.student ? getEnumLabel(EXAM_TYPE_OPTIONS, props.student.exam_type) : '-',
);

// M4-3-OC-4：VE-GS 判定用原始代码（detail 接口返回的 candidate_type 即原始码）
const isVeGs = computed(
  () => props.student?.exam_type === 'VE' && props.student?.candidate_type === 'GS',
);

const DASH = '—';
const fmt = (v: unknown) =>
  v === null || v === undefined || v === '' ? DASH : String(v);

/** 横排 key-value 项：顺序固定，空值显示「—」不隐藏（避免条宽跳动） */
const items = computed(() => {
  const s = props.student;
  if (!s) return [];
  const list = [
    { k: '届次', v: fmt(s.admission_year) },
    { k: '科类', v: getEnumLabel(CANDIDATE_TYPE_OPTIONS, s.candidate_type) },
    { k: '分数', v: fmt(s.score) },
    { k: '位次', v: fmt(s.rank) },
  ];
  if (isVeGs.value) list.push({ k: '等位分', v: fmt(s.manual_eq_score) });
  if (s.optional_subjects) list.push({ k: '选科', v: String(s.optional_subjects) });
  // consultant 是咨询师**用户 ID**（number），后端未返回姓名 ⇒ 显示 #ID，避免显示成光秃秃的数字
  list.push({ k: '咨询师', v: s.consultant ? `#${s.consultant}` : DASH });
  return list;
});
</script>

<template>
  <div class="flex flex-wrap items-center gap-x-6 gap-y-2">
    <div class="flex items-center gap-2 whitespace-nowrap">
      <span class="text-base font-semibold">
        {{ props.student?.name || '未命名考生' }}
      </span>
      <ATag v-if="props.student" color="blue">{{ examTypeLabel }}</ATag>
    </div>
    <div
      v-for="it in items"
      :key="it.k"
      class="flex flex-col whitespace-nowrap leading-tight"
    >
      <span class="text-xs text-muted-foreground">{{ it.k }}</span>
      <span class="text-sm font-semibold tabular-nums">{{ it.v }}</span>
    </div>
  </div>
</template>