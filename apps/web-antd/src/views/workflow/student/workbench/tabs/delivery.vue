<script setup lang="ts">
/**
 * FE-W5 · 交付 Tab：方案导出（跳 StudentPlanExport，参数名 export_format）+ 服务时间线（只读）
 * 🔴 导出参数名一律 export_format（FE-16 统一口径，禁裸 format）。
 * 🔴 时间线数据用壳已加载的 progress（不重复请求）；本 Tab 无任何写进度动作（W1 红线）。
 */
import type { Plan } from '#/api/workflow/plan';

import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';

import {
  Button as AButton,
  Select as ASelect,
  message,
} from 'ant-design-vue';

import { Download } from '@vben/icons';

const props = defineProps<{
  plans: Plan[];
  studentId: number;
}>();

const router = useRouter();

const selectedPlan = ref<number | undefined>();
const exportFormat = ref<'excel' | 'pdf' | 'word'>('excel');

const planOptions = computed(() =>
  props.plans.map((p) => ({
    label: `#${p.id} ${p.name}${p.type_display ? `（${p.type_display}）` : ''}${p.is_final ? ' · 终稿' : ''}`,
    value: p.id,
  })),
);

const formatOptions = [
  { label: 'Excel', value: 'excel' },
  { label: 'PDF', value: 'pdf' },
  { label: 'Word', value: 'word' },
];

function requirePlan(): null | number {
  if (selectedPlan.value == null) {
    message.warning('请先选择方案');
    return null;
  }
  return selectedPlan.value;
}

/** 跳导出页并带上 export_format（导出页内亦可重选，参数名统一由 FE-16 收口） */
function goExport() {
  const pid = requirePlan();
  if (pid == null) return;
  router.push({
    name: 'StudentPlanExport',
    params: { planId: pid, studentId: props.studentId },
    query: { export_format: exportFormat.value },
  });
}




</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="rounded-lg border border-border bg-card p-6">
      <h2 class="mb-4 flex items-center gap-2 text-base font-semibold">
        <Download class="size-4" />交付动作</h2>
      <div class="flex flex-wrap items-center gap-3">
        <ASelect
          v-model:value="selectedPlan"
          :options="planOptions"
          placeholder="选择方案"
          style="width: 320px"
        />
        <ASelect v-model:value="exportFormat" :options="formatOptions" style="width: 110px" />
        <AButton type="primary" @click="goExport">导出方案</AButton>

      </div>

    </div>


  </div>
</template>
