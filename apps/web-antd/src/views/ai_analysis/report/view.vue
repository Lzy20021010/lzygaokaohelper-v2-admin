<script setup lang="ts">
import type { ReportGenerationResponse, ReportType } from '#/api/ai_analysis/report';

import { onMounted, ref } from 'vue';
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

/**
 * M4-FE-12 · AIGC 报告查看页
 * 按 planId 取报告，三类型切换（IN/OP/CO），标题/正文/亮点展示，支持强制重新生成。
 * content 为纯文本（含 ** 与 ## 标记），仓内无渲染库 ⇒ 用 white-space:pre-wrap 纯文本展示。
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
      <h1 class="text-2xl font-bold">{{ title }}</h1>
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
          <!-- 正文（纯文本，white-space:pre-wrap 保留换行） -->
          <div
            style="
              max-height: 60vh;
              overflow-y: auto;
              white-space: pre-wrap;
              word-break: break-word;
            "
          >
            {{ report.content }}
          </div>
          <!-- 亮点：长句字符串数组 ⇒ 纵向列表 -->
          <ul
            v-if="(report.highlights ?? []).length > 0"
            class="mt-4 list-disc space-y-2 pl-5"
          >
            <li v-for="(h, i) in report.highlights" :key="i">{{ h }}</li>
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