<script setup lang="ts">
/**
 * UAT-R1 [4<5>] · 报告 Tab：AIGC 报告（方案解读 IN / 优化建议 OP / 确认话术 CO）
 * 由旧独立页 ai_analysis/report/view.vue 迁入工作台（页面随 UI-E 删除，后端 API 未删）。
 * 🔴 切换方案/类型后必须重新请求（每次未命中缓存都是 LLM 调用，禁一次性并发拉三份）。
 * 🔴 重新生成＝强制调 LLM（实测约 45 s），必须 Modal.confirm 二次确认。
 */
import type { ReportGenerationResponse, ReportType } from '#/api/ai_analysis/report';
import type { Plan } from '#/api/workflow/plan';

import { computed, ref, watch } from 'vue';

import { FileText, RotateCw } from '@vben/icons';

import {
  Alert as AAlert,
  Button as AButton,
  Empty as AEmpty,
  Modal,
  RadioButton as ARadioButton,
  RadioGroup as ARadioGroup,
  Select as ASelect,
  Spin as ASpin,
  message,
} from 'ant-design-vue';

import { streamReport } from '#/api/ai_analysis/report';
import { formatTime } from '#/utils/datetime';
import { renderMarkdown } from '#/utils/markdown';

const props = defineProps<{ plans: Plan[]; studentId: number }>();

const planId = ref<null | number>(null);
const reportType = ref<ReportType>('IN');
const report = ref<null | ReportGenerationResponse>(null);
const loading = ref(false);
const regenerating = ref(false);
const loadError = ref('');
const generating = ref(false);
const statusText = ref('');
/** 切换方案/类型后旧流的回包一律丢弃，避免覆盖当前内容 */
let requestSeq = 0;

const planOptions = computed(() =>
  props.plans.map((p) => ({
    label: `#${p.id} ${p.name}${p.type_display ? `（${p.type_display}）` : ''}${p.is_final ? ' · 终稿' : ''}`,
    value: p.id,
  })),
);

/** 默认选中：终稿优先，否则第一个方案 */
watch(
  () => props.plans,
  (list) => {
    if (planId.value != null || list.length === 0) return;
    const finalPlan = list.find((p) => p.is_final === true) ?? list[0]!;
    planId.value = finalPlan.id;
  },
  { immediate: true },
);

// 正文 Markdown → HTML（html:false 已在 utils/markdown.ts 内设定，禁原始 HTML）
const contentHtml = computed(() => renderMarkdown(report.value?.content));
const highlightsHtml = computed(() =>
  (report.value?.highlights ?? []).map((h) => renderMarkdown(h)),
);

const TYPE_TABS: { key: ReportType; label: string }[] = [
  { key: 'IN', label: '方案解读' },
  { key: 'OP', label: '优化建议' },
  { key: 'CO', label: '确认话术' },
];

async function load() {
  if (planId.value == null) return;
  const mine = ++requestSeq;
  generating.value = true;
  statusText.value = '';
  loadError.value = '';
  try {
    await streamReport(planId.value, reportType.value, false, {
      onStatus: (m) => { if (mine === requestSeq) statusText.value = m; },
      onDone: (data) => { if (mine === requestSeq) report.value = data; },
      onError: (m) => { if (mine === requestSeq) loadError.value = m; },
    });
  } catch (e: any) {
    if (mine === requestSeq) loadError.value = String(e?.message ?? '报告加载失败');
  } finally {
    if (mine === requestSeq) generating.value = false;
  }
}

// 🔴 切换方案或类型都重新请求
watch([planId, reportType], () => void load(), { immediate: true });

function handleRegenerate() {
  if (planId.value == null) return;
  Modal.confirm({
    title: '重新生成报告',
    content: '重新生成将强制调用大模型（实测约 45 秒），是否继续？',
    okText: '确认重新生成',
    cancelText: '取消',
    async onOk() {
      const mine = ++requestSeq;
      regenerating.value = true;
      statusText.value = '';
      loadError.value = '';
      try {
        await streamReport(planId.value as number, reportType.value, true, {
          onStatus: (m) => { if (mine === requestSeq) statusText.value = m; },
          onDone: (data) => {
            if (mine !== requestSeq) return;
            report.value = data;
            message.success('已重新生成');
          },
          onError: (m) => {
            if (mine !== requestSeq) return;
            loadError.value = m;
            message.error(m);
          },
        });
      } catch (e: any) {
        message.error(String(e?.message ?? '重新生成失败'));
      } finally {
        if (mine === requestSeq) regenerating.value = false;
      }
    },
  });
}
</script>

<template>
  <div class="rounded-lg border border-border bg-card p-6">
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 class="flex items-center text-base font-semibold">
        <FileText class="mr-2 size-4" />报告
        <span
          v-if="report?.generated_at"
          class="ml-3 text-sm font-normal text-muted-foreground"
        >
          生成于 {{ formatTime(report.generated_at) }}
        </span>
      </h2>
      <div class="flex flex-wrap items-center gap-3">
        <ASelect
          v-model:value="planId"
          :options="planOptions"
          placeholder="选择方案"
          style="width: 320px"
        />
        <ARadioGroup v-model:value="reportType">
          <ARadioButton v-for="t in TYPE_TABS" :key="t.key" :value="t.key">
            {{ t.label }}
          </ARadioButton>
        </ARadioGroup>
        <AButton
          :disabled="planId == null"
          :loading="regenerating"
          @click="handleRegenerate"
        >
          <RotateCw :size="14" />
          重新生成
        </AButton>
      </div>
    </div>

    <AEmpty
      v-if="props.plans.length === 0"
      description="暂无方案，请先在「方案」Tab 保存方案"
    />

    <ASpin v-else :spinning="loading || generating || regenerating">
      <div
        v-if="(generating || regenerating) && statusText"
        class="rounded-lg border border-border bg-card p-6 text-center text-sm text-muted-foreground"
      >
        {{ statusText }}
      </div>
      <template v-if="report">
        <p class="mb-3 text-sm font-medium">{{ report.title }}</p>
        <!-- 正文：Markdown 渲染（html:false，禁原始 HTML）；页面级滚动，不设内部 max-height -->
        <div class="md-body" v-html="contentHtml"></div>
        <ul
          v-if="(report.highlights ?? []).length > 0"
          class="mt-4 list-disc space-y-2 pl-5"
        >
          <li v-for="(h, i) in highlightsHtml" :key="i" v-html="h"></li>
        </ul>
      </template>
      <AAlert v-else-if="loadError" :message="loadError" show-icon type="error" />
      <AEmpty v-else description="该方案还没有报告，点击「重新生成」生成" />
    </ASpin>
  </div>
</template>

<style scoped>
/* 🔴 v-html 生成的元素不带 data-v 属性，必须 :deep() 才能命中；
   颜色一律用 token（hsl(var(--x))），禁十六进制硬编码。
   本 style 块为 v-html 内容渲染所必需（功能性，非装饰性）。 */
.md-body :deep(h1),
.md-body :deep(h2),
.md-body :deep(h3) {
  font-weight: 600;
  line-height: 1.4;
  margin: 1em 0 0.5em;
}
.md-body :deep(h1) {
  font-size: 1.25rem;
}
.md-body :deep(h2) {
  font-size: 1.125rem;
}
.md-body :deep(h3) {
  font-size: 1rem;
}
.md-body :deep(p) {
  line-height: 1.75;
  margin: 0.5em 0;
}
.md-body :deep(ul) {
  list-style: disc;
  margin: 0.5em 0;
  padding-left: 1.5em;
}
.md-body :deep(ol) {
  list-style: decimal;
  margin: 0.5em 0;
  padding-left: 1.5em;
}
.md-body :deep(li) {
  line-height: 1.7;
  margin: 0.25em 0;
}
.md-body :deep(strong) {
  font-weight: 600;
}
.md-body :deep(hr) {
  border-top: 1px solid hsl(var(--border));
  margin: 1em 0;
}
.md-body :deep(blockquote) {
  border-left: 3px solid hsl(var(--border));
  color: hsl(var(--muted-foreground));
  margin: 0.5em 0;
  padding-left: 0.75em;
}
.md-body :deep(code) {
  background: hsl(var(--muted));
  border-radius: 3px;
  font-size: 0.9em;
  padding: 0.1em 0.3em;
}
</style>