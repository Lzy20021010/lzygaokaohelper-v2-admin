<script setup lang="ts">
/**
 * FE-W5 · 交付 Tab：方案导出（跳 StudentPlanExport，参数名 export_format）+ AIGC 报告入口 + 服务时间线（只读）
 * 🔴 导出参数名一律 export_format（FE-16 统一口径，禁裸 format）。
 * 🔴 时间线数据用壳已加载的 progress（不重复请求）；本 Tab 无任何写进度动作（W1 红线）。
 */
import type { Plan } from '#/api/workflow/plan';
import type { StudentProgress } from '#/api/workflow/progress';

import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';

import {
  Button as AButton,
  Empty as AEmpty,
  Select as ASelect,
  Tag as ATag,
  message,
} from 'ant-design-vue';

const props = defineProps<{
  plans: Plan[];
  progress: null | StudentProgress;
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

function goReport() {
  const pid = requirePlan();
  if (pid == null) return;
  router.push({ name: 'ReportGeneration', params: { planId: pid } });
}

/** 时间线（只读）：progress.history 倒序展示 */
const timeline = computed(() => [...(props.progress?.history ?? [])].reverse());

const ACTION_TEXT: Record<string, string> = {
  create: '创建',
  update: '更新',
};
</script>

<template>
  <div class="delivery-tab">
    <div class="dv-card">
      <div class="dv-title">交付动作</div>
      <div class="dv-actions">
        <ASelect
          v-model:value="selectedPlan"
          :options="planOptions"
          placeholder="选择方案"
          style="width: 320px"
        />
        <ASelect v-model:value="exportFormat" :options="formatOptions" style="width: 110px" />
        <AButton type="primary" @click="goExport">导出方案</AButton>
        <AButton @click="goReport">AIGC 报告</AButton>
      </div>
      <div class="dv-note">
        导出跳转将携带 export_format={{ exportFormat }}；报告页支持解读/建议/话术三类。
      </div>
    </div>

    <div class="dv-card">
      <div class="dv-title">服务记录时间线（只读）</div>
      <div v-if="props.progress" class="dv-timeline">
        <div class="dv-current">
          当前状态：<ATag color="blue">{{ props.progress.status_display ?? props.progress.status }}</ATag>
          <span v-if="props.progress.last_contact" class="dv-meta">
            最后联系 {{ props.progress.last_contact }}
          </span>
          <span v-if="props.progress.next_step" class="dv-meta">
            下一步 {{ props.progress.next_step }}
          </span>
        </div>
        <div v-for="(h, i) in timeline" :key="i" class="dv-hist">
          <span class="dv-hist-time">{{ h.timestamp }}</span>
          <span class="dv-hist-body">
            {{ ACTION_TEXT[h.action] ?? h.action }}
            <template v-if="h.from_status || h.to_status">
              {{ h.from_status ?? '—' }} → {{ h.to_status ?? '—' }}
            </template>
            <ATag v-if="h.status_display" size="small">{{ h.status_display }}</ATag>
          </span>
        </div>
        <AEmpty v-if="timeline.length === 0" :image="AEmpty.PRESENTED_IMAGE_SIMPLE" description="暂无状态变更记录" />
      </div>
      <AEmpty v-else :image="AEmpty.PRESENTED_IMAGE_SIMPLE" description="尚未创建服务进度记录（状态推进请在「服务进度」页操作）" />
    </div>
  </div>
</template>

<style scoped>
.delivery-tab {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.dv-card {
  padding: 12px 16px;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border));
  border-radius: 8px;
}

.dv-title {
  margin-bottom: 8px;
  font-weight: 600;
}

.dv-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.dv-note {
  margin-top: 8px;
  font-size: 12px;
  color: hsl(var(--muted-foreground));
}

.dv-current {
  display: flex;
  gap: 12px;
  align-items: center;
  margin-bottom: 8px;
}

.dv-meta {
  font-size: 12px;
  color: hsl(var(--muted-foreground));
}

.dv-hist {
  display: flex;
  gap: 12px;
  padding: 6px 0;
  font-size: 12px;
  border-bottom: 1px dashed hsl(var(--border));
}

.dv-hist-time {
  width: 180px;
  color: hsl(var(--muted-foreground));
}

.dv-hist-body {
  display: flex;
  gap: 8px;
  align-items: center;
}

</style>