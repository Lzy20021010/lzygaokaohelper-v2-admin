<script setup lang="ts">
/**
 * M4-3-OC-9c 前端半 · 考情参数审定弹窗（上依据 / 下录入）
 * 打开方：`reviewModalApi.setData({ canReview, row, onReviewed }).open()`（见 list.vue）
 * 角色：CS 只读（录入区整体禁用、提交按钮隐藏，仅可看依据）；IA/SA 可提交
 * 提交：POST /workflow/api/exam-params/{id}/review/，body 仅 {value, note}（批量键一律 400）
 */
import { computed, reactive, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import {
  Button as AButton,
  Descriptions as ADescriptions,
  DescriptionsItem as ADescriptionsItem,
  Input as AInput,
  Tag as ATag,
  Textarea as ATextarea,
  message,
} from 'ant-design-vue';

import { reviewExamParam } from '#/api/workflow/exam-param';
import type { ExamYearParam, ParamStatus } from '#/api/workflow/exam-param';

defineOptions({ name: 'ExamParamReviewModal' });

const row = ref<ExamYearParam | null>(null);
const canReview = ref(false);
const onReviewed = ref<null | (() => Promise<void> | void)>(null);
const submitting = ref(false);
const form = reactive({ valueText: '', note: '' });

// ===== 常量（与列表页保持一致） =====
const PARAM_LABELS: Record<string, string> = {
  benke_line_rank: '本科线位次',
  benke_line_score: '本科线分数',
  benke_plan_delta: '本科计划增量',
  fj_pu_plan: '福建物理组计划',
  jc_plan_delta: '专科计划增量',
  jc_plan_total: '专科计划总数',
  k_conversion: '换算系数 k',
  k_pop: '人口系数 k',
  pub_regular_rank: '公办常规位次',
  second_round_plan_delta: '二轮计划增量',
  tier_boundary: '梯度边界',
  total_candidates: '考生总数',
  ve_priv_low_score: '高职民办最低分',
  ve_pub_avg_score: '高职公办平均分',
  ve_pub_low_score: '高职公办最低分',
};
const EXAM_LABEL: Record<string, string> = { GK: '普通高考', VE: '高职分类考试' };
const CAND_LABEL: Record<string, string> = {
  WL: '物理组',
  LS: '历史组',
  GS: '面向高中生类',
};
const STATUS_META: Record<ParamStatus, { color: string; text: string }> = {
  auto: { color: 'blue', text: '自动' },
  needs_mark: { color: 'orange', text: '待人工' },
  reviewed: { color: 'green', text: '已审定' },
};

// ===== 依据面板派生数据（diag 可能整块缺失/缺键 ⇒ 逐键判空） =====
const diag = computed<Record<string, any>>(
  () => row.value?.calc_snapshot?.diag ?? {},
);
const entryAlt = computed<Record<string, any> | null>(
  () => row.value?.calc_snapshot?.entry?.alt ?? null,
);
const needNote = computed(() => row.value?.status === 'needs_mark');

/** 🔴 实测：全库取值只有 int / float / null ⇒ 文本解析，禁 AInputNumber */
function parseValue(text: string): { ok: boolean; value: null | number } {
  const t = text.trim();
  if (!t) return { ok: true, value: null };
  if (/^-?\d+$/.test(t)) return { ok: true, value: Number.parseInt(t, 10) };
  if (/^-?\d+\.\d+$/.test(t)) return { ok: true, value: Number.parseFloat(t) };
  return { ok: false, value: null };
}

/** null/undefined/空串一律「—」（禁显示 undefined/NaN） */
function formatVal(v: unknown) {
  return v == null || v === '' ? '—' : String(v);
}

/** diag 字段逐键判空，缺键显示「—」（禁 diag.k_plan.toFixed() 这种裸调） */
function diagVal(key: string): string {
  const v = diag.value[key];
  return v == null || v === '' ? '—' : String(v);
}

const [Modal, modalApi] = useVbenModal({
  cancelText: '取消',
  confirmText: '提交审定',
  width: 900,
  onCancel() {
    modalApi.close();
  },
  onConfirm() {
    void submit();
  },
  onOpenChange(isOpen: boolean) {
    if (!isOpen) return;
    const data = modalApi.getData<{
      canReview?: boolean;
      onReviewed?: any;
      row?: ExamYearParam;
    }>();
    row.value = data?.row ?? null;
    canReview.value = !!data?.canReview;
    onReviewed.value = data?.onReviewed ?? null;
    form.valueText =
      row.value?.reviewed_value != null ? String(row.value.reviewed_value) : '';
    form.note = row.value?.note ?? '';
  },
  title: '考情参数审定',
});

async function submit() {
  if (!canReview.value || !row.value) return;
  const parsed = parseValue(form.valueText);
  if (!parsed.ok) {
    message.warning('审定值只接受数字，或留空表示审定为空');
    return;
  }
  if (parsed.value === null && !form.note.trim()) {
    message.warning('审定值为空时必须填写理由');
    return;
  }
  if (needNote.value && !form.note.trim()) {
    message.warning('待人工参数确认时必须填写理由');
    return;
  }
  submitting.value = true;
  modalApi.setState({ confirmLoading: true });
  try {
    // 🔴 body 只两个键：{value, note}。多传任何键（decisions/items/…）后端 400
    await reviewExamParam(row.value.id, {
      note: form.note.trim(),
      value: parsed.value,
    });
    message.success('审定已保存');
    await onReviewed.value?.();
    modalApi.close();
  } catch {
    // 失败提示由全局拦截器弹；弹窗与已填数据保留
  } finally {
    submitting.value = false;
    modalApi.setState({ confirmLoading: false });
  }
}
</script>

<template>
  <Modal>
    <!-- 依据区：只读 -->
    <ADescriptions bordered :column="2" size="small" title="审定依据">
      <ADescriptionsItem label="参数">
        {{
          row
            ? PARAM_LABELS[row.param_key] ?? row.param_key
            : '—'
        }}
      </ADescriptionsItem>
      <ADescriptionsItem label="状态">
        <ATag v-if="row" :color="STATUS_META[row.status].color">
          {{ STATUS_META[row.status].text }}
        </ATag>
        <span v-else>—</span>
      </ADescriptionsItem>
      <ADescriptionsItem label="考试类型">
        {{ row ? EXAM_LABEL[row.exam_type] ?? row.exam_type : '—' }}
      </ADescriptionsItem>
      <ADescriptionsItem label="考生类别 / 年份">
        {{
          row
            ? `${CAND_LABEL[row.candidate_type] ?? row.candidate_type} / ${row.admission_year}`
            : '—'
        }}
      </ADescriptionsItem>
      <ADescriptionsItem label="建议值">
        {{ row ? formatVal(row.suggested_value) : '—' }}
      </ADescriptionsItem>
      <ADescriptionsItem label="审定值">
        {{ row ? formatVal(row.reviewed_value) : '—' }}
      </ADescriptionsItem>
      <ADescriptionsItem label="生效值">
        {{ row ? formatVal(row.effective_value) : '—' }}
      </ADescriptionsItem>
      <ADescriptionsItem label="来源">
        {{ row ? formatVal(row.source) : '—' }}
      </ADescriptionsItem>
      <ADescriptionsItem label="来源年份">
        {{ row ? formatVal(row.source_year) : '—' }}
      </ADescriptionsItem>
      <ADescriptionsItem label="顶替">
        <span
          v-if="row && row.fallback"
          class="text-red-600"
        >
          沿用 {{ row.source_year ?? '—' }} 年顶替值
        </span>
        <span v-else>—</span>
      </ADescriptionsItem>
      <ADescriptionsItem label="算式">
        {{ row ? formatVal(row.formula) : '—' }}
      </ADescriptionsItem>
      <ADescriptionsItem label="建议理由">
        {{ row ? formatVal(row.reason) : '—' }}
      </ADescriptionsItem>
      <ADescriptionsItem label="k_plan">
        {{ diagVal('k_plan') }}
      </ADescriptionsItem>
      <ADescriptionsItem label="k_pop">
        {{ diagVal('k_pop') }}
      </ADescriptionsItem>
      <ADescriptionsItem label="k_suggest">
        {{ diagVal('k_suggest') }}
      </ADescriptionsItem>
      <ADescriptionsItem label="k_mode">
        {{ diagVal('k_mode') }}
      </ADescriptionsItem>
      <ADescriptionsItem label="k_used">
        {{ diagVal('k_used') }}
      </ADescriptionsItem>
      <ADescriptionsItem label="fallback_used">
        {{ diagVal('fallback_used') }}
      </ADescriptionsItem>
      <ADescriptionsItem label="说明">
        {{ diagVal('notes') }}
      </ADescriptionsItem>
      <ADescriptionsItem label="审定人">
        {{ row ? formatVal(row.reviewed_by_name) : '—' }}
      </ADescriptionsItem>
      <ADescriptionsItem label="审定时间">
        {{ row ? formatVal(row.reviewed_at) : '—' }}
      </ADescriptionsItem>
      <ADescriptionsItem label="留痕理由">
        {{ row ? formatVal(row.note) : '—' }}
      </ADescriptionsItem>
    </ADescriptions>

    <!-- 候选口径（对照用）：null 时整块隐藏，非空只读 JSON（id=57 才有 6 键） -->
    <div v-if="entryAlt" class="mt-4">
      <div class="mb-1 font-medium">候选口径（对照用）</div>
      <pre
        class="max-h-40 overflow-auto rounded bg-gray-50 p-3 text-xs"
      >{{ JSON.stringify(entryAlt, null, 2) }}</pre>
    </div>

    <!-- 录入区：CS 整体禁用 -->
    <div class="mt-6">
      <div class="mb-2 font-medium">审定录入</div>
      <AInput
        v-model:value="form.valueText"
        :disabled="!canReview"
        addon-before="值"
        placeholder="留空表示审定为空（须填理由）"
      />
      <ATextarea
        v-model:value="form.note"
        :disabled="!canReview"
        :rows="3"
        class="mt-3"
        :placeholder="needNote ? '待人工参数必填：说明确认依据' : '可选'"
      />
      <div v-if="!canReview" class="mt-2 text-xs text-orange-600">
        当前角色（CS）为只读态，仅可查看依据；审定需 IA / SA。
      </div>
    </div>

    <!-- 底部：CS 只读时隐藏提交按钮，仅留取消 -->
    <template #footer>
      <AButton @click="modalApi.close()">取消</AButton>
      <AButton
        v-if="canReview"
        type="primary"
        :loading="submitting"
        @click="submit()"
      >
        提交审定
      </AButton>
    </template>
  </Modal>
</template>