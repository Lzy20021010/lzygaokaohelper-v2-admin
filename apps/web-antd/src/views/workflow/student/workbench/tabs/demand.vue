<script setup lang="ts">
/**
 * FE-W2 · 需求 Tab：内嵌需求分析 + 结果自动回写 profile + 人工修正
 * 分析链路复用 api/ai_analysis/demand.ts 的 demandAnalysis——其内部已显式传
 * { timeout: 120_000 }（LLM 接口必须显式超时，本笔禁止改 api 层与全局默认）。
 * 🔴 回写必须合并 {...existing, raw_demand, preferences}，禁止只传局部丢字段。
 * 🔴 失败提示一律 inline（request.ts:152 已全局弹错，页面禁止叠 message.error）。
 */
import type {
  DemandAnalysisResult,
  MajorPreference,
  RegionPreference,
} from '#/api/ai_analysis/demand';
import type { StudentProfile } from '#/api/workflow/student';

import { computed, ref, watch } from 'vue';

import {
  Button as AButton,
  Empty as AEmpty,
  Input as AInput,
  InputNumber as AInputNumber,
  Textarea as ATextarea,
  message,
} from 'ant-design-vue';

import { demandAnalysis } from '#/api/ai_analysis/demand';
import { saveStudentProfile } from '#/api/workflow/student';

const props = defineProps<{ profile: null | StudentProfile; studentId: number }>();

const emit = defineEmits<{ (e: 'update:profile', p: StudentProfile): void }>();

const text = ref('');
const year = ref<number | undefined>();
const analyzing = ref(false);
const saving = ref(false);
const result = ref<null | DemandAnalysisResult>(null);
const resultError = ref<null | { message: string; status?: number }>(null);
// 回写失败必须可见：分析成功 ≠ 整体成功（inline 持久提示 + 可重试保存）
const writeBackFailed = ref(false);
const savedHint = ref('');

// 人工修正的可编辑副本（专业优先级 / 地域增删）
const majors = ref<MajorPreference[]>([]);
const regions = ref<RegionPreference[]>([]);

let historyInitialized = false;

/** 壳里已载入 profile 时自动预填（只填一次，不覆盖正在编辑的内容） */
watch(
  () => props.profile,
  (p) => {
    if (!p || historyInitialized) return;
    historyInitialized = true;
    text.value = p.raw_demand ?? '';
    if (p.preferences?.metadata?.admission_year) {
      year.value = p.preferences.metadata.admission_year;
    }
    majors.value = (p.preferences?.major_preference ?? []).map((x) => ({ ...x }));
    regions.value = (p.preferences?.region_preference ?? []).map((x) => ({
      cty: x.cty ?? null,
      lvl: x.lvl ?? '',
      pri: x.pri ?? 0,
      prv: x.prv ?? '',
      rsn: x.rsn ?? '',
    }));
  },
  { immediate: true },
);

const STRATEGY_TEXT: Record<string, string> = {
  BT: '批量',
  QW: '需求量化',
  RULE: '规则',
};
const RISK_TEXT: Record<string, string> = { AG: '激进', BA: '均衡', CO: '保守' };

function dash(v: unknown): string {
  return v == null || v === '' ? '—' : String(v);
}

const strategyLabel = computed(() => {
  const r = result.value;
  if (!r) return '—';
  const s = String(r.strategy ?? r.metadata?.src ?? '');
  return STRATEGY_TEXT[s] ?? s ?? '—';
});

const overview = computed(() => {
  const src: any = result.value ?? props.profile?.preferences ?? {};
  return {
    careerGoal: dash(src.career_goal),
    examCategory: src.exam_category
      ? `${dash(src.exam_category.type)} · ${dash(src.exam_category.category)}`
      : '—',
    risk: RISK_TEXT[String(src.risk_tol ?? '')] ?? dash(src.risk_tol),
    schType: dash(src.sch_type),
  };
});

const scoreReq = computed<any>(() => result.value?.score_req ?? props.profile?.preferences?.score_req ?? null);
const specialReq = computed<string[]>(
  () => result.value?.special_req ?? props.profile?.preferences?.special_req ?? [],
);
const constraintReq = computed<any>(
  () => result.value?.constraint_req ?? props.profile?.preferences?.constraint_req ?? null,
);

function extract400Message(e: any): string {
  if (e?.errors && typeof e.errors === 'object') {
    const first = Object.values(e.errors)[0];
    if (Array.isArray(first) && first.length > 0) return String(first[0]);
  }
  return String(e?.message ?? '');
}

/** 合并式回写：existing 全量保留，只覆盖 raw_demand 与 preferences */
async function persistProfile(preferences: StudentProfile['preferences']) {
  const merged: StudentProfile = {
    ...(props.profile ?? {}),
    preferences,
    raw_demand: text.value,
  };
  const hasExisting = props.profile !== null; // 复用壳的 getStudentProfile 结果，不重复请求
  const saved = await saveStudentProfile(props.studentId, merged, hasExisting);
  emit('update:profile', saved ?? merged);
}

function buildPreferences(): StudentProfile['preferences'] {
  const base: any = result.value
    ? { ...result.value }
    : { ...(props.profile?.preferences ?? {}) };
  return {
    ...base,
    major_preference: majors.value,
    region_preference: regions.value,
  };
}

async function startAnalysis() {
  resultError.value = null;
  writeBackFailed.value = false;
  savedHint.value = '';
  const t = text.value.trim();
  if (t.length < 5) {
    message.warning('需求文本至少 5 个字符');
    return;
  }
  analyzing.value = true;
  try {
    const r = await demandAnalysis({
      admission_year: year.value,
      student_id: props.studentId,
      text: t,
    });
    result.value = r;
    majors.value = (r.major_preference ?? []).map((x) => ({ ...x }));
    regions.value = (r.region_preference ?? []).map((x) => ({
      ...x,
      cty: x.cty ?? null,
      prv: x.prv ?? '',
    }));
    // 🔴 分析成功后自动回写（打通「分析结果不进档案」断链）
    await persistProfile(buildPreferences());
    savedHint.value = '分析完成，结果已回写考生档案';
  } catch (e: any) {
    if (result.value) {
      // 分析已成功、仅回写失败：不得当成整体成功
      writeBackFailed.value = true;
    } else {
      const status: number | undefined = e?.__httpStatus;
      resultError.value = {
        message: status === 400 ? extract400Message(e) : String(e?.message ?? e ?? ''),
        status,
      };
    }
  } finally {
    analyzing.value = false;
  }
}

async function saveManualEdits() {
  saving.value = true;
  writeBackFailed.value = false;
  savedHint.value = '';
  try {
    await persistProfile(buildPreferences());
    savedHint.value = '偏好修正已保存并回写档案';
    message.success('偏好修正已保存');
  } catch {
    // 全局 message.error 已由 request.ts 弹出，此处只做 inline 状态
    writeBackFailed.value = true;
  } finally {
    saving.value = false;
  }
}

function moveMajor(index: number, delta: number) {
  const target = index + delta;
  if (target < 0 || target >= majors.value.length) return;
  const list = majors.value;
  [list[index], list[target]] = [list[target]!, list[index]!];
}

function addRegion() {
  const maxPri = regions.value.reduce((m, r) => Math.max(m, r.pri ?? 0), 0);
  regions.value.push({ cty: null, lvl: '', pri: maxPri + 1, prv: '', rsn: '' });
}

function removeRegion(index: number) {
  regions.value.splice(index, 1);
}
</script>

<template>
  <div class="demand-tab">
    <div v-if="savedHint" class="wb-note wb-note-ok">{{ savedHint }}</div>
    <div v-if="writeBackFailed" class="wb-note wb-note-err">
      分析已完成，但档案回写失败，请重试保存。
      <AButton :loading="saving" danger size="small" @click="saveManualEdits">
        重试保存
      </AButton>
    </div>

    <div class="demand-grid">
      <!-- 左：需求原文 + 招生年份 + 操作 -->
      <div class="demand-left">
        <div class="wb-block-title">需求原文</div>
        <ATextarea
          v-model:value="text"
          :maxlength="2000"
          :rows="10"
          placeholder="粘贴或输入考生/家长的原话需求（≥5 字）"
          show-count
        />
        <div class="demand-year-row">
          <span>招生年份</span>
          <AInputNumber
            v-model:value="year"
            :min="2000"
            :max="2100"
            controls-position="right"
            placeholder="默认取考生年份"
            style="width: 160px"
          />
        </div>
        <div class="demand-actions">
          <AButton :loading="analyzing" type="primary" @click="startAnalysis">
            开始分析
          </AButton>
          <AButton :loading="saving" @click="saveManualEdits">保存修正</AButton>
        </div>
      </div>

      <!-- 右：结构化结果 -->
      <div class="demand-right">
        <div v-if="resultError" class="wb-note wb-note-err">
          分析失败（{{ dash(resultError.status) }}）：{{ resultError.message }}
        </div>
        <template v-if="result || majors.length > 0 || regions.length > 0">
          <div class="demand-summary">
            策略：{{ strategyLabel }}
            <template v-if="result">
              · 模型：{{ dash(result.metadata?.model) }}
              · 耗时：{{ typeof result.duration === 'number' ? `${result.duration.toFixed(2)} 秒` : '—' }}
            </template>
          </div>

          <!-- 专业偏好（优先级可上下移） -->
          <div class="wb-block-title">专业偏好</div>
          <div class="pref-table">
            <div class="pref-row pref-head">
              <span>专业</span><span>大类</span><span>级别</span>
              <span>优先级</span><span>置信度</span><span>操作</span>
            </div>
            <div v-for="(m, i) in majors" :key="`${m.name}-${i}`" class="pref-row">
              <span>{{ m.name }}</span>
              <span>{{ dash(m.cat) }}</span>
              <span>{{ dash(m.lvl) }}</span>
              <span>{{ m.pri }}</span>
              <span>{{ m.conf == null ? '—' : Number(m.conf).toFixed(2) }}</span>
              <span class="pref-ops">
                <AButton :disabled="i === 0" size="small" @click="moveMajor(i, -1)">↑</AButton>
                <AButton
                  :disabled="i === majors.length - 1"
                  size="small"
                  @click="moveMajor(i, 1)"
                >
                  ↓
                </AButton>
              </span>
            </div>
            <AEmpty v-if="majors.length === 0" :image="AEmpty.PRESENTED_IMAGE_SIMPLE" description="暂无专业偏好" />
          </div>

          <!-- 地域偏好（可增删，字段可改） -->
          <div class="wb-block-title">地域偏好</div>
          <div class="pref-table">
            <div class="pref-row pref-head">
              <span>省份</span><span>城市</span><span>级别</span>
              <span>优先级</span><span>原因</span><span>操作</span>
            </div>
            <div v-for="(r, i) in regions" :key="i" class="pref-row">
              <span><AInput v-model:value="r.prv" size="small" /></span>
              <span><AInput v-model:value="r.cty" size="small" /></span>
              <span><AInput v-model:value="r.lvl" size="small" /></span>
              <span>
                <AInputNumber v-model:value="r.pri" :min="1" controls-position="right" size="small" style="width: 72px" />
              </span>
              <span><AInput v-model:value="r.rsn" size="small" /></span>
              <span><AButton danger size="small" @click="removeRegion(i)">删</AButton></span>
            </div>
            <AEmpty v-if="regions.length === 0" :image="AEmpty.PRESENTED_IMAGE_SIMPLE" description="暂无地域偏好" />
          </div>
          <AButton class="region-add" size="small" @click="addRegion">新增地域</AButton>

          <!-- 四宫格 -->
          <div class="quad-grid">
            <div class="quad-cell"><em>院校类型</em>{{ overview.schType }}</div>
            <div class="quad-cell"><em>职业目标</em>{{ overview.careerGoal }}</div>
            <div class="quad-cell"><em>风险偏好</em>{{ overview.risk }}</div>
            <div class="quad-cell"><em>科类</em>{{ overview.examCategory }}</div>
          </div>

          <!-- 分数要求 / 特殊要求 / 约束条件 -->
          <div class="quad-grid">
            <div class="quad-cell">
              <em>分数要求</em>
              <template v-if="scoreReq">
                期望 {{ dash(scoreReq.exp_score) }} / 位次 {{ dash(scoreReq.exp_rank) }}
              </template>
              <template v-else>—</template>
            </div>
            <div class="quad-cell">
              <em>特殊要求</em>
              <template v-if="specialReq.length > 0">{{ specialReq.join('、') }}</template>
              <template v-else>无</template>
            </div>
            <div class="quad-cell">
              <em>约束条件</em>
              <template v-if="constraintReq">
                {{ constraintReq.target_region_only ? '仅限目标地区 ' : '' }}
                学费上限 {{ dash(constraintReq.tuition_max) }} {{ dash(constraintReq.tuition_pref) }}
              </template>
              <template v-else>—</template>
            </div>
          </div>
        </template>
        <AEmpty v-else :image="AEmpty.PRESENTED_IMAGE_SIMPLE" description="输入需求原文后点击「开始分析」" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.demand-grid {
  display: grid;
  grid-template-columns: minmax(280px, 1fr) 1.6fr;
  gap: 16px;
}

.demand-left {
  display: flex;
  flex-direction: column;
  gap: 8px;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border));
  border-radius: 8px;
  padding: 16px;
}

.demand-year-row {
  display: flex;
  gap: 8px;
  align-items: center;
  font-size: 12px;
}

.demand-actions {
  display: flex;
  gap: 8px;
}

.demand-right {
  min-width: 0;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border));
  border-radius: 8px;
  padding: 16px;
}

.wb-block-title {
  margin: 12px 0 6px;
  font-weight: 600;
}

.demand-summary {
  margin-bottom: 8px;
  font-size: 12px;
  color: hsl(var(--muted-foreground));
}

.pref-table {
  border: 1px solid hsl(var(--border));
  border-radius: 6px;
}

.pref-row {
  display: grid;
  grid-template-columns: 1.2fr 1fr 0.8fr 0.8fr 0.8fr 1fr;
  gap: 6px;
  align-items: center;
  padding: 4px 8px;
  font-size: 12px;
  border-bottom: 1px solid hsl(var(--border));
}

.pref-head {
  font-weight: 600;
  background: hsl(var(--muted));
}

.pref-ops {
  display: flex;
  gap: 4px;
}

.region-add {
  margin-top: 6px;
}

.quad-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 8px;
  margin-top: 12px;
}

.quad-cell {
  padding: 10px;
  font-size: 12px;
  border: 1px solid hsl(var(--border));
  border-radius: 6px;
}

.quad-cell em {
  display: block;
  margin-bottom: 4px;
  font-style: normal;
  color: hsl(var(--muted-foreground));
}

.wb-note {
  margin-bottom: 8px;
  padding: 8px 12px;
  font-size: 12px;
  border-radius: 6px;
}

.wb-note-ok {
  color: #389e0d;
  background: #f6ffed;
  border: 1px solid #b7eb8f;
}

.wb-note-err {
  display: flex;
  gap: 8px;
  align-items: center;
  color: #cf1322;
  background: #fff1f0;
  border: 1px solid #ffa39e;
}

</style>