<script setup lang="ts">
import type { Student, StudentProfile } from '#/api/workflow/student';
import { BookOpenText, CircleCheckBig, ClipboardCheck, UserRoundPen } from '@vben/icons';

import { computed } from 'vue';

import { Button as AButton, Empty as AEmpty, Tag as ATag } from 'ant-design-vue';

import { CAREER_GOAL_OPTIONS, getEnumLabel } from '#/api/workflow/student';

interface StageItem {
  done: boolean;
  key: string;
  label: string;
}

const props = defineProps<{
  plans: any[];
  profile: null | StudentProfile;
  stages: StageItem[];
  student: null | Student;
}>();

const emit = defineEmits<{
  (e: 'go-route', path: string): void;
  (e: 'go-tab', key: string): void;
  (e: 'open-admission'): void;
}>();

const DASH = '—';
const fmt = (v: unknown) =>
  v === null || v === undefined || v === '' ? DASH : String(v);

const sid = computed(() => props.student?.id ?? 0);

// ===== A 画像 =====
const profileRows = computed(() => {
  const s = props.student;
  if (!s) return [];
  return [
    { k: '性别', v: s.gender === 'M' ? '男' : s.gender === 'F' ? '女' : DASH },
    { k: '生源地', v: fmt(s.origin_area) },
    { k: '毕业高中', v: fmt(s.high_school) },

  ];
});
const healthText = computed(() => (props.student?.health_restrictions || '').trim());

// ===== B 意向摘要 =====
const prefs = computed(() => props.profile?.preferences ?? null);
const majorTop3 = computed(() => {
  const arr = (prefs.value as any)?.major_preference ?? [];
  return [...arr]
    .sort((a: any, b: any) => (a?.pri ?? 99) - (b?.pri ?? 99))
    .slice(0, 3)
    .map((x: any) => (typeof x === 'string' ? x : (x?.name ?? '')))
    .filter(Boolean);
});
const regionTop3 = computed(() => {
  const arr = (prefs.value as any)?.region_preference ?? [];
  return [...arr]
    .sort((a: any, b: any) => (a?.pri ?? 99) - (b?.pri ?? 99))
    .slice(0, 3)
    .map((x: any) => [x?.prv, x?.cty].filter(Boolean).join(' '))
    .filter(Boolean);
});
const tuitionMax = computed(() => {
  const n = (prefs.value as any)?.dim_pref?.tuition_max;
  return typeof n === 'number' ? `¥${n.toLocaleString()} 以内` : DASH;
});
const careerGoal = computed(() => {
  // BE-W17-4：career_goal 改数组；读兼容旧字符串
  const raw = (prefs.value as any)?.dim_pref?.career_goal;
  const codes: string[] = Array.isArray(raw) ? raw : raw ? [String(raw)] : [];
  return codes.length > 0
    ? codes.map((c) => getEnumLabel(CAREER_GOAL_OPTIONS, c)).join('、')
    : DASH;
});
const hasDemand = computed(
  () => majorTop3.value.length > 0 || regionTop3.value.length > 0,
);

// ===== C 阶段待办 =====
const nextStage = computed(() => props.stages.find((s) => !s.done) ?? null);
const NEXT_ACTION: Record<
  string,
  { action?: 'admission'; label: string; route?: string; tab?: string }
> = {
  admission: { action: 'admission', label: '录入录取结果' },
  delivery: { label: '去交付', tab: 'delivery' },
  demand: { label: '去量化', tab: 'demand' },
  draft: { label: '去拟定方案', tab: 'plan' },
  enroll: { label: '补全建档', route: 'detail' },
  final: { label: '去定稿', tab: 'plan' },
  paid: { label: '等待支付记录' },
};
const nextAction = computed(() =>
  nextStage.value ? NEXT_ACTION[nextStage.value.key] ?? { label: '去处理' } : null,
);

/**
 * 「录取结果」卡是否显示。
 * 🔴 判据与七段进度条同源：读 stages 里 admission 段的 done，
 *    禁止在此另写录取字段判空——两套判据必然漂移，
 *    且会让「段亮着但卡不显示」这类不一致重现。
 */
const admissionDone = computed(
  () => props.stages.find((s) => s.key === 'admission')?.done === true,
);

function runNext() {
  const a = nextAction.value;
  if (!a) return;
  if (a.action === 'admission') emit('open-admission');
  else if (a.tab) emit('go-tab', a.tab);
  else if (a.route) emit('go-route', `/workflow/students/${sid.value}/detail`);
}

</script>

<template>
  <div class="space-y-6">
    <div class="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <!-- A 画像卡 -->
      <div class="rounded-lg border border-border bg-card p-6">
        <h2 class="mb-4 flex items-center text-base font-semibold">
          <UserRoundPen class="mr-2 size-4" />考生画像</h2>
        <div class="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
          <div v-for="r in profileRows" :key="r.k" class="min-w-0">
            <div class="text-sm text-muted-foreground">{{ r.k }}</div>
            <div class="truncate text-sm font-medium" :title="r.v">{{ r.v }}</div>
          </div>
        </div>
        <div
          v-if="healthText"
          class="mt-3 rounded border border-warning/40 bg-warning/10 px-3 py-2 text-sm"
        >
          <span class="font-medium">体检受限：</span>{{ healthText }}
        </div>
      </div>

      <!-- B 意向摘要卡 -->
      <div class="rounded-lg border border-border bg-card p-6">
        <h2 class="mb-4 flex items-center text-base font-semibold">
          <BookOpenText class="mr-2 size-4" />意向摘要</h2>
        <template v-if="hasDemand">
          <div class="mb-4">
            <div class="mb-1 text-sm text-muted-foreground">专业偏好 Top3</div>
            <div class="flex flex-wrap gap-2">
              <ATag v-for="m in majorTop3" :key="m" color="blue">{{ m }}</ATag>
              <span v-if="majorTop3.length === 0" class="text-sm">{{ DASH }}</span>
            </div>
          </div>
          <div class="mb-4">
            <div class="mb-1 text-sm text-muted-foreground">地域偏好 Top3</div>
            <div class="flex flex-wrap gap-2">
              <ATag v-for="r in regionTop3" :key="r">{{ r }}</ATag>
              <span v-if="regionTop3.length === 0" class="text-sm">{{ DASH }}</span>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-x-4 gap-y-2">
            <div>
              <div class="text-sm text-muted-foreground">学费上限</div>
              <div class="text-sm font-medium">{{ tuitionMax }}</div>
            </div>
            <div>
              <div class="text-sm text-muted-foreground">职业目标</div>
              <div class="truncate text-sm font-medium" :title="careerGoal">
                {{ careerGoal }}
              </div>
            </div>
          </div>
        </template>
        <div v-else class="flex flex-col items-center gap-3 py-6">
          <AEmpty :image="AEmpty.PRESENTED_IMAGE_SIMPLE" description="尚未做需求量化" />
          <AButton type="primary" @click="emit('go-tab', 'demand')">去量化</AButton>
        </div>
      </div>

      <!-- C 阶段待办 -->
      <div class="rounded-lg border border-border bg-card p-6">
        <h2 class="mb-4 flex items-center text-base font-semibold">
          <ClipboardCheck class="mr-2 size-4" />当前待办</h2>
        <template v-if="nextStage">
          <div class="flex items-center gap-3">
            <ATag color="orange">待完成</ATag>
            <span class="text-sm">
              下一阶段：<b>{{ nextStage.label }}</b>
            </span>
            <AButton
              v-if="nextAction && (nextAction.action || nextAction.tab || nextAction.route)"
              class="ml-auto"
              type="primary"
              @click="runNext"
            >
              {{ nextAction.label }}
            </AButton>
            <span v-else-if="nextAction" class="ml-auto text-sm text-muted-foreground">
              {{ nextAction.label }}（由管理员补录）
            </span>
          </div>
        </template>
        <div v-else class="flex items-center gap-3">
          <ATag color="green">已完成</ATag>
          <span class="text-sm">七个阶段已全部完成</span>
          <AButton class="ml-auto" @click="emit('go-tab', 'delivery')">
            去交付
          </AButton>
        </div>
      </div>

      <!-- D 录取结果（仅已录入时出现；未录入的引导由上方「当前待办」卡负责） -->
      <div
        v-if="admissionDone"
        class="rounded-lg border border-border bg-card p-6"
      >
        <h2 class="mb-4 flex items-center text-base font-semibold">
          <CircleCheckBig class="mr-2 size-4" />录取结果</h2>
        <div class="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
          <div class="min-w-0">
            <div class="text-sm text-muted-foreground">录取院校</div>
            <div
              class="truncate text-sm font-medium"
              :title="fmt(student?.final_admission_school)"
            >
              {{ fmt(student?.final_admission_school) }}
            </div>
          </div>
          <div class="min-w-0">
            <div class="text-sm text-muted-foreground">录取专业</div>
            <div
              class="truncate text-sm font-medium"
              :title="fmt(student?.final_admission_major_name)"
            >
              {{ fmt(student?.final_admission_major_name) }}
            </div>
          </div>
        </div>
        <AButton class="mt-4" @click="emit('open-admission')">
          修改录取结果
        </AButton>
      </div>

    </div>
  </div>
</template>
