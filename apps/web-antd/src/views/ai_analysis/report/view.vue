<script setup lang="ts">
import type { ReportGenerationResponse, ReportType } from '#/api/ai_analysis/report';

import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import {
  Alert as AAlert,
  Button as AButton,
  Card as ACard,
  Empty as AEmpty,
  Modal,
  RadioButton as ARadioButton,
  RadioGroup as ARadioGroup,
  Spin as ASpin,
  message,
} from 'ant-design-vue';

import { getReport, regenerateReport } from '#/api/ai_analysis/report';
import { formatTime } from '#/utils/datetime';
import { renderMarkdown } from '#/utils/markdown';

/**
 * M4-FE-12 · AIGC 报告查看页
 * 按 planId 取报告，三类型切换（IN/OP/CO），标题/正文/亮点展示，支持强制重新生成。
 * 正文为 Markdown（含 ## 与 **），经 utils/markdown.ts 渲染为 HTML 后用 v-html 输出；
 * 渲染器已设 html:false，LLM 输出中的原始 HTML 不会被执行。
 */
defineOptions({ name: 'AIGCReportViewPage' });

const route = useRoute();
const router = useRouter();

const planId = Number(route.params.planId);
const invalid = Number.isNaN(planId) || planId <= 0;

const reportType = ref<ReportType>('IN');
const report = ref<ReportGenerationResponse | null>(null);
const loading = ref(false);
const regenerating = ref(false);
const loadError = ref('');
const title = ref(`方案 #${planId} 报告`);

// 正文 Markdown → HTML（html:false 已在 utils/markdown.ts 内设定）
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
  if (invalid) return;
  loading.value = true;
  loadError.value = '';
  try {
    const res = await getReport(planId, reportType.value);
    report.value = res;
    title.value = res?.title || `方案 #${planId} 报告`;
  } catch (e: any) {
    loadError.value = String(e?.message ?? '报告加载失败');
    report.value = null;
  } finally {
    loading.value = false;
  }
}

function handleTypeChange() {
  // 🔴 切换后必须重新请求，禁一次性并发拉取三份（每份未命中缓存都是 LLM 调用）
  void load();
}

function handleRegenerate() {
  if (invalid) return;
  Modal.confirm({
    title: '重新生成报告',
    content: '重新生成将强制调用大模型（实测约 45 秒），是否继续？',
    okText: '确认重新生成',
    cancelText: '取消',
    async onOk() {
      regenerating.value = true;
      try {
        const res = await regenerateReport(planId, {
          report_type: reportType.value,
        });
        report.value = res;
        title.value = res?.title || `方案 #${planId} 报告`;
        message.success('已重新生成');
      } catch (e: any) {
        message.error(String(e?.message ?? '重新生成失败'));
      } finally {
        regenerating.value = false;
      }
    },
  });
}

function goBack() {
  router.push('/ai_analysis/plan-generation').catch(() => undefined);
}

onMounted(() => {
  if (!invalid) {
    void load();
  }
});
</script>

<template>
  <div class="p-6">
    <div class="mb-4 flex items-center justify-between">
      <div class="flex items-center">
        <h1 class="text-2xl font-bold">{{ title }}</h1>
        <span
          v-if="report?.generated_at"
          class="ml-3 text-sm text-gray-500"
        >
          生成于 {{ formatTime(report.generated_at) }}
        </span>
      </div>
      <AButton @click="goBack">返回方案生成</AButton>
    </div>

    <AEmpty v-if="invalid" description="缺少方案 ID，请从方案生成页进入" />

    <template v-else>
      <div class="mb-4">
        <ARadioGroup
          v-model:value="reportType"
          @change="handleTypeChange"
        >
          <ARadioButton
            v-for="t in TYPE_TABS"
            :key="t.key"
            :value="t.key"
          >
            {{ t.label }}
          </ARadioButton>
        </ARadioGroup>
        <AButton
          class="ml-3"
          :loading="regenerating"
          @click="handleRegenerate"
        >
          重新生成
        </AButton>
      </div>

      <ASpin :spinning="loading">
        <ACard v-if="report">
          <!-- 正文：Markdown 渲染（html:false，禁原始 HTML） -->
          <div
            v-html="contentHtml"
            class="md-body"
            style="max-height: 60vh; overflow-y: auto; word-break: break-word"
          ></div>
          <!-- 亮点：长句字符串数组 ⇒ 纵向列表 -->
          <ul
            v-if="(report.highlights ?? []).length > 0"
            class="mt-4 list-disc space-y-2 pl-5"
          >
            <li v-for="(h, i) in highlightsHtml" :key="i" v-html="h"></li>
          </ul>
        </ACard>
        <AAlert
          v-else-if="loadError"
          type="error"
          :message="loadError"
          show-icon
        />
        <AEmpty v-else description="正在加载报告…" />
      </ASpin>
    </template>
  </div>
</template>

<style scoped>
/* 🔴 v-html 生成的元素不带 data-v 属性，必须用 :deep() 才能命中 */
.md-body :deep(h1),
.md-body :deep(h2),
.md-body :deep(h3) {
  margin: 1em 0 0.5em;
  font-weight: 600;
  line-height: 1.4;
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
  margin: 0.5em 0;
  line-height: 1.75;
}

/* 🔴 Tailwind preflight 把 list-style 重置为 none，必须显式恢复 */
.md-body :deep(ul) {
  margin: 0.5em 0;
  padding-left: 1.5em;
  list-style: disc;
}

.md-body :deep(ol) {
  margin: 0.5em 0;
  padding-left: 1.5em;
  list-style: decimal;
}

.md-body :deep(li) {
  margin: 0.25em 0;
  line-height: 1.7;
}

.md-body :deep(strong) {
  font-weight: 600;
}

.md-body :deep(hr) {
  margin: 1em 0;
  border-top: 1px solid #e5e7eb;
}

.md-body :deep(blockquote) {
  margin: 0.5em 0;
  padding-left: 0.75em;
  border-left: 3px solid #d1d5db;
  color: #6b7280;
}

.md-body :deep(code) {
  padding: 0.1em 0.3em;
  border-radius: 3px;
  background: #f3f4f6;
  font-size: 0.9em;
}
</style>