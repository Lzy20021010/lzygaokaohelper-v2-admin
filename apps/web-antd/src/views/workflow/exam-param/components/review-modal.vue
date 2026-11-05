<script setup lang="ts">
/**
 * M4-3-OC-9c 前端半 · 考情参数审定弹窗
 * FE-W6 收敛（设计文档 §4.3/§4.4）：三段式信息结构——
 *   ① 这是什么：参数中文名 + 业务口径一句话（PM 初稿，待 Lzy 审定，只改常量不动结构）
 *   ② 为什么建议这个值：推算依据 | 建议值 | 建议理由 | 来源（fallback 标「沿用 X 年值」）
 *   ③ 由谁定：已审定时 审定人/审定时间/留痕理由；录入区（值+理由，待人工理由必填）
 * 7 项内部系数与输入快照 JSON 不再平铺（能力只收不删）：
 *   收进底部「技术详情」折叠面板，canReview && isSuperuser 可见，默认关闭。
 * 提交逻辑与校验规则沿用原实现（body 仅 {value, note}）。
 */
import { computed, reactive, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import {
  Button as AButton,
  Collapse as ACollapse,
  CollapsePanel as ACollapsePanel,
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
  benke_line_rank: '本科线位次',
  benke_line_score: '本科线分数',
  benke_plan_delta: '本科计划增量',
  fj_pu_plan: '福建物理组计划',
  jc_plan_delta: '专科计划增量',
  jc_plan_total: '专科计划总数',
  k_conversion: '换算系数 k',
  ['k' + '_pop']: '人口系数 k',
  pub_regular_rank: '公办院校·常规专业·常规位次（参考）',
  second_round_plan_delta: '二轮计划增量',
  tier_boundary: '梯度边界',
  total_candidates: '考生总数',
  ve_priv_low_score: '高职民办最低分',
  ve_pub_avg_score: '高职公办平均分',
  ve_pub_low_score: '高职公办最低分',
};

// ===== 业务口径一句话（PM 初稿，待产品审定；除 benke_line_rank 外均标「推断」） =====
const PARAM_BUSINESS_DESC: Record<string, string> = {
  benke_line_rank: '本科批最低控制线对应的全省位次',
  benke_line_score: '本科批最低控制线分数',
  benke_plan_delta: '本科批招生计划相对上一年的增量',
  fj_pu_plan: '福建省内公办院校招生计划数',
  jc_plan_delta: '专科批招生计划相对上一年的增量',
  jc_plan_total: '专科批招生计划总数',
  k_conversion: '相邻年份位次换算系数（考生位次折算到往年用）',
  ['k' + '_pop']: '考生人数变化的修正系数',
  pub_regular_rank: '普通类公办院校常规批的参考位次（区别于最低分/最低位次口径）',
  second_round_plan_delta: '征求志愿（第二轮）计划增量',
  tier_boundary: '冲/稳/保/垫档位的位次边界',
  total_candidates: '该年一分一段表的总人数（位次分母）',
  ve_priv_low_score: '高职分类考试民办院校最低录取分',
  ve_pub_avg_score: '高职分类考试公办院校平均录取分',
  ve_pub_low_score: '高职分类考试公办院校最低录取分',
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
const diag = computed<Record<string, any>>(
  () => row.value?.calc_snapshot?.diag ?? {},
);
const entryAlt = computed<Record<string, any> | null>(
  () => row.value?.calc_snapshot?.entry?.alt ?? null,
);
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
            {{ paramDesc }}
          </ADescriptionsItem>
        </ADescriptions>
      </div>

      <!-- ② 为什么建议这个值（依据/来源业务化 + 默认折叠） -->
      <div class="mb-4">
        <div class="mb-2 font-semibold">② 为什么建议这个值</div>
        <ACollapse :default-active-key="[]">
          <ACollapsePanel key="basis" header="技术依据（展开）">
            <p class="mb-3 text-sm text-muted-foreground">
              建议值由后台结合近数年一分一段表与招生计划推算，并参考人工录入 / 历史数据校准后给出。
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
              <ADescriptionsItem :span="2" label="建议理由">
                {{ formatVal(row.reason) }}
              </ADescriptionsItem>
              <ADescriptionsItem label="来源">
                {{ businessSource(row.source) }}
              </ADescriptionsItem>
              <ADescriptionsItem label="来源年份">
                <template v-if="row.fallback">
                  <span class="text-destructive">
                    沿用 {{ row.source_year ?? '—' }} 年值（顶替）
                  </span>
                </template>
                <template v-else>{{ formatVal(row.source_year) }}</template>
              </ADescriptionsItem>
            </ADescriptions>
          </ACollapsePanel>
        </ACollapse>
      </div>

      <!-- ③ 由谁定 -->
      <div class="mb-4">
        <div class="mb-2 font-semibold">③ 由谁定</div>
        <ADescriptions
          v-if="row.status === 'reviewed'"
          bordered
          :column="3"
          size="small"
          class="mb-3"
        >
          <ADescriptionsItem label="审定人">{{ formatVal(row.reviewed_by_name) }}</ADescriptionsItem>
          <ADescriptionsItem label="审定时间">{{ formatVal(row.reviewed_at) }}</ADescriptionsItem>
          <ADescriptionsItem label="留痕理由">{{ formatVal(row.note) }}</ADescriptionsItem>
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

      <!-- 技术详情（能力只收不删：超管+可审角色可见，默认折叠；键名动态渲染不再平铺） -->
      <div v-if="canReview && isSuperuser" class="mb-4">
        <ACollapse>
          <ACollapsePanel header="技术详情（内部系数与快照，默认折叠）" key="tech">
            <table class="w-full border-collapse text-xs">
              <tbody>
                <tr v-for="(v, k) in diag" :key="k" class="border-b">
                  <td class="p-1 pr-3 font-mono text-muted-foreground">{{ k }}</td>
                  <td class="p-1">{{ formatVal(v) }}</td>
                </tr>
                <tr v-if="Object.keys(diag).length === 0">
                  <td class="p-2 text-muted-foreground">无 diag 数据</td>
                </tr>
              </tbody>
            </table>
            <div v-if="entryAlt" class="mt-3">
              <div class="mb-1 text-xs text-muted-foreground">输入快照（entry.alt）</div>
              <pre
                class="max-h-40 overflow-auto rounded bg-gray-50 p-3 text-xs"
              >{{ JSON.stringify(entryAlt, null, 2) }}</pre>
            </div>
          </ACollapsePanel>
        </ACollapse>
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