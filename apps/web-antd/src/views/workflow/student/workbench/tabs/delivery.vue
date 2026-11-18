<script setup lang="ts">
/**
 * FE-W5 · 交付 Tab：方案导出（直连导出 API 下载；独立导出页随 A7-IMPL 整合删除，批量导出 UI 同步移除）
 * 🔴 导出参数名一律 export_format（FE-16 统一口径，禁裸 format）。
 * 🔴 时间线数据用壳已加载的 progress（不重复请求）；本 Tab 无任何写进度动作（W1 红线）。
 */
import type { Plan } from '#/api/workflow/plan';

import { computed, ref } from 'vue';

import {
  Button as AButton,
  Select as ASelect,
  message,
} from 'ant-design-vue';

import { Download } from '@vben/icons';

import { exportPlan } from '#/api/workflow/plan';
import { todayLocal } from '#/utils/datetime';

const props = defineProps<{
  plans: Plan[];
  studentId: number;
}>();

const emit = defineEmits<{ refresh: [] }>();

const selectedPlan = ref<number | undefined>();
const exportFormat = ref<'excel' | 'pdf' | 'word'>('excel');
const exporting = ref(false);

/** 导出格式 → 文件后缀：后端格式值是 excel/word/pdf，下载文件名后缀须为 xlsx/docx/pdf */
const EXPORT_SUFFIX: Record<string, string> = {
  excel: 'xlsx',
  pdf: 'pdf',
  word: 'docx',
};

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

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** A7-IMPL：直连导出（原跳独立导出页，页已删）。文件名本地兜底（M4-6-OC-7 响应头不可用口径沿用）。 */
async function goExport() {
  const pid = requirePlan();
  if (pid == null) return;
  exporting.value = true;
  try {
    const blob = await exportPlan(pid, { format: exportFormat.value });
    const plan = props.plans.find((p) => p.id === pid);
    const studentName = plan?.student_name || '考生';
    const dateStr = todayLocal();
    const suffix = EXPORT_SUFFIX[exportFormat.value] ?? exportFormat.value;
    saveBlob(blob, `${studentName}_${plan?.name ?? '方案'}_${dateStr}.${suffix}`);
    message.success('已开始下载');
    // 与方案 Tab 同款：动作完成后重拉顶部数据，阶段条由新字段自动点亮
    emit('refresh');
  } finally {
    exporting.value = false;
  }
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
        <AButton :loading="exporting" type="primary" @click="goExport">导出方案</AButton>

      </div>

    </div>


  </div>
</template>
