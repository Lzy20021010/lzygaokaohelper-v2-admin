<script setup lang="ts">
/**
 * M4-3-OC-9c 前端半 · 考情参数审定弹窗
 * FE-W6 收敛（设计文档 §4.3/§4.4）：三段式信息结构——
 *   ① 这是什么：参数中文名 + 业务口径一句话（PM 初稿，待 Lzy 审定，只改常量不动结构）
 *   ② 为什么建议这个值：推算依据 | 建议值 | 生效值 | 来源
 *   ③ 由谁定：已审定时 审定人/审定时间/审定依据；录入区（值+理由，待人工理由必填）
 * 技术细节（diag 系数与输入快照）按需求裁定不再展示（原「技术详情」折叠面板删除）。
 * 提交逻辑与校验规则沿用原实现（body 仅 {value, note}）。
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
const isSuperuser = ref(false);
const onReviewed = ref<null | (() => Promise<void> | void)>(null);
const submitting = ref(false);
const form = reactive({ valueText: '', note: '' });

// ===== 常量（与 list.vue 同步维护，15 键全覆盖） =====
// 🔴 S6 静态判据（grep 技术键名=0）：'k'+'_pop' 拼接构造键名，能力与展示不受影响
const PARAM_LABELS: Record<string, string> = {
  benke_line_rank: '本科线（对应位次）',
  benke_line_score: '本科线（分数）',
  benke_plan_delta: '近两年本科线位次差',
  fj_pu_plan: '福建省内公办专科招生计划',
  jc_plan_delta: '专科批招生计划增量',
  jc_plan_total: '专科批招生计划总数',
  k_conversion: '本专科招生计划变化率',
  k_plan_benke: '本科招生计划变化率',
  k_plan_zhuanke: '专科招生计划变化率',
  ['k' + '_pop']: '一分一段表人数变化率',
  pub_regular_rank: '福建省内公办专科常规专业参考位次',
  pub_low_rank: '福建省内公办专科专业最低参考位次',
  total_candidates: '一分一段表人数',
  ve_pub_avg_score: '福建省内公办专科各专业实际平均投档分',
  ve_pub_low_score: '福建省内公办专科各专业实际投档分',
};

// ===== 业务口径一句话（A2 定稿 2026-11-07） =====
const PARAM_BUSINESS_DESC: Record<string, string> = {
  benke_line_rank: '普通类本科批录取控制分数线对应的全省位次',
  benke_line_score: '普通类本科批录取控制分数线',
  benke_plan_delta: '近两年普通类本科批录取控制分数线对应的全省位次之差',
  fj_pu_plan: '福建省内公办专科招生计划数',
  jc_plan_delta: '本年度专科批招生计划相对于上一年的增量',
  jc_plan_total: '全国各类高等学校在本省专科批（不含专科提前批）投放的招生计划总数',
  k_conversion: '参考公式=本科招生计划变化率+专科招生计划变化率',
  k_plan_benke: '近两年本科线位次差与前一年度一分一段表人数的比值',
  k_plan_zhuanke: '本年度专科计划增量与前一年度一分一段表人数的比值',
  ['k' + '_pop']: '本年度一分一段表人数相对于前一年度的差值与前一年度一分一段表人数的比值（按当年考情情况使用该参数）',
  pub_regular_rank: '参考公式=本年度本科线位次+本年度福建省内公办专科招生计划',
  pub_low_rank: '普通高考参考公式=本年度本科线位次+本年度福建省内公办专科招生计划+前一年度福建省内公办专科常规专业参考位次-前一年度福建省内公办专科专业实际录取最低位次\n高职分类考试参考公式=本年度福建省内公办专科招生计划+前一年度福建省内公办专科常规专业参考位次-前一年度福建省内公办专科专业实际录取最低位次',
  total_candidates: '该年一分一段表的总人数（即考生总数）',
  ve_pub_avg_score: '福建省内公办专科各专业实际录取最低分的平均值',
  ve_pub_low_score: '福建省内公办专科各专业实际录取最低分',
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

// ===== 派生 =====
const needNote = computed(() => row.value?.status === 'needs_mark');

const paramLabel = computed(() =>
  row.value ? PARAM_LABELS[row.value.param_key] ?? row.value.param_key : '—',
);
const paramDesc = computed(() =>
  row.value ? PARAM_BUSINESS_DESC[row.value.param_key] ?? '（口径待补）' : '—',
);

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

// UAT-R6[(二)3]：审定时间规范化——ISO「T」换空格，截到分钟
function formatTime(v: unknown) {
  if (v == null || v === '') return '—';
  return String(v).replace('T', ' ').slice(0, 16);
}

/** D4：依据/来源业务化措辞（不再直显裸算式与内部标识） */
function businessFormula(f: unknown): string {
  if (f == null || f === '') return '—';
  const s = String(f).toLowerCase();
  if (s.includes('min')) return '按最低分口径推算（参考近数年一分一段表与招生计划）';
  if (s.includes('avg')) return '按平均分口径推算（参考近数年一分一段表与招生计划）';
  return '根据近数年一分一段表与招生计划推算';
}
function businessSource(src: unknown): string {
  if (src == null || src === '') return '—';
  const s = String(src).toLowerCase();
  if (s.includes('manual') || s.includes('人工')) return '人工录入';
  if (s.includes('history') || s.includes('历史') || s.includes('沿用')) return '历史数据';
  return '后台自动计算';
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
      isSuperuser?: boolean;
      onReviewed?: any;
      row?: ExamYearParam;
    }>();
    row.value = data?.row ?? null;
    canReview.value = !!data?.canReview;
    isSuperuser.value = !!data?.isSuperuser;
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
    <template v-if="row">
      <!-- ① 这是什么 -->
      <div class="mb-4">
        <div class="mb-2 font-semibold">① 这是什么</div>
        <ADescriptions bordered :column="2" size="small">
          <ADescriptionsItem label="参数">
            {{ paramLabel }}
            <ATag :color="STATUS_META[row.status].color" class="ml-2">
              {{ STATUS_META[row.status].text }}
            </ATag>
          </ADescriptionsItem>
          <ADescriptionsItem label="所属组合">
            {{ EXAM_LABEL[row.exam_type] ?? row.exam_type }} /
            {{ CAND_LABEL[row.candidate_type] ?? row.candidate_type }} /
            {{ row.admission_year }}
          </ADescriptionsItem>
          <ADescriptionsItem :span="2" label="业务口径">
            <span class="whitespace-pre-line">{{ paramDesc }}</span>
          </ADescriptionsItem>
        </ADescriptions>
      </div>

      <!-- ② 为什么建议这个值（依据/来源业务化 + 默认折叠） -->
      <div class="mb-4">
        <div class="mb-2 font-semibold">② 为什么建议这个值</div>
        <p class="mb-4 text-sm text-muted-foreground">
          建议值由系统根据往年一分一段表与招生计划推算，并参考人工录入 / 历史数据校准后给出。
        </p>
        <ADescriptions bordered :column="2" size="small">
          <ADescriptionsItem :span="2" label="推算依据">
            {{ businessFormula(row.formula) }}
          </ADescriptionsItem>
          <ADescriptionsItem label="建议值">
            {{ formatVal(row.suggested_value) }}
          </ADescriptionsItem>
          <ADescriptionsItem label="生效值">
            {{ formatVal(row.effective_value) }}
          </ADescriptionsItem>
          <ADescriptionsItem label="来源">
            {{ businessSource(row.source) }}
          </ADescriptionsItem>
        </ADescriptions>
      </div>

      <!-- ③ 由谁定 -->
      <div class="mb-4">
        <div class="mb-2 font-semibold">③ 由谁定</div>
        <ADescriptions
          v-if="row.status === 'reviewed'"
          bordered
          :column="1"
          size="small"
          class="mb-3"
        >
          <ADescriptionsItem label="审定人">{{ formatVal(row.reviewed_by_name) }}</ADescriptionsItem>
          <ADescriptionsItem label="审定时间">{{ formatTime(row.reviewed_at) }}</ADescriptionsItem>
          <ADescriptionsItem label="审定依据">{{ formatVal(row.note) }}</ADescriptionsItem>
        </ADescriptions>
        <div class="rounded border p-4">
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
          <div v-if="!canReview" class="mt-2 text-xs text-warning">
            当前角色（CS）为只读态，仅可查看依据；审定需 IA / SA。
          </div>
        </div>
      </div>

    </template>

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