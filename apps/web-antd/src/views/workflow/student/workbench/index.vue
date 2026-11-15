<script setup lang="ts">
import type { Plan } from '#/api/workflow/plan';
import type { StudentProgress } from '#/api/workflow/progress';
import type { Student, StudentProfile } from '#/api/workflow/student';

import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Page, useVbenModal } from '@vben/common-ui';
import { ArrowLeft } from '@vben/icons';

import {
  Button as AButton,
  Empty as AEmpty,
  Spin as ASpin,
  TabPane as ATabPane,
  Tabs as ATabs,
} from 'ant-design-vue';

import { getStudentPlans } from '#/api/workflow/plan';
import { getStudentProgress } from '#/api/workflow/progress';
import { getStudentDetail, getStudentProfile } from '#/api/workflow/student';
import { unwrap } from '#/api/workflow/unwrap';

import AdmissionModal from './components/admission-modal.vue';
import ProfileCard from './components/profile-card.vue';
import StageBar from './components/stage-bar.vue';
import DemandTab from './tabs/demand.vue';
import OverviewTab from './tabs/overview.vue';
import PlanTab from './tabs/plan.vue';
import DeliveryTab from './tabs/delivery.vue';
import ReportTab from './tabs/report.vue';

interface StageItem {
  done: boolean;
  key: string;
  label: string;
}

const route = useRoute();
const router = useRouter();
const studentId = computed(() => Number(route.params.studentId));

const loading = ref(false);
const student = ref<null | Student>(null);
const profile = ref<null | StudentProfile>(null);
const plans = ref<Plan[]>([]);
const progress = ref<null | StudentProgress>(null);

const [AdmissionModalWrapper, admissionModalApi] = useVbenModal({
  connectedComponent: AdmissionModal,
});

function openAdmissionModal() {
  admissionModalApi
    .setData({
      plans: plans.value,
      onSaved: loadAll,
      progress: student.value,
      studentId: studentId.value,
    })
    .open();
}

/** 刷新/重进工作台时保持原 Tab（按考生分键，切考生不串味） */
function readStoredTab(studentId: number): string {
  try {
    const raw = sessionStorage.getItem(`wb_active_tab_${studentId}`);
    return raw && ['delivery', 'demand', 'overview', 'plan', 'report'].includes(raw)
      ? raw
      : 'overview';
  } catch {
    return 'overview';
  }
}

const activeTab = ref(readStoredTab(studentId.value));

/** 需求 Tab 的未保存改动数，由 DemandTab 经 update:dirty 上报 */
const demandDirty = ref(0);

/** W14-7：切 Tab 前拦截未保存改动（用例 M5 要求浏览器确认框，与路由级 onBeforeRouteLeave 同款） */
function onTabChange(key: string) {
  if (key === activeTab.value) return;
  if (
    demandDirty.value > 0 &&
    !window.confirm(`有 ${demandDirty.value} 处修改尚未保存，确定离开？`)
  ) {
    return;
  }
  activeTab.value = key;
  try {
    sessionStorage.setItem(`wb_active_tab_${studentId.value}`, key);
  } catch {
    /* 隐私模式等写入失败不影响功能 */
  }
}

/**
 * 顶部四接口一次并发（Promise.all，禁止串行瀑布）。
 * 🔴 profile/progress 在记录不存在时返回 null/404（request.ts 已列入静默白名单），
 *    逐个 catch 兜底，不得报错、不得中断其它数据与 Tab 渲染，页面内禁止叠 message.error。
 */
async function loadAll() {
  loading.value = true;
  try {
    const [detail, prof, planList, prog] = await Promise.all([
      getStudentDetail(studentId.value)
        .then((res: any) => unwrap<Student>(res))
        .catch(() => null),
      getStudentProfile(studentId.value).catch(() => null),
      getStudentPlans(studentId.value).catch(() => []),
      getStudentProgress(studentId.value).catch(() => null),
    ]);
    student.value = detail ?? null;
    profile.value = prof ?? null;
    plans.value = Array.isArray(planList) ? planList : [];
    progress.value = prog ?? null;
  } finally {
    loading.value = false;
  }
}

/**
 * 七段进度推导（纯前端计算，只读）。
 * 顺序：建档 → 付费 → 需求 → 初稿 → 终稿 → 交付 → 录取
 * 前六段全部由业务数据派生，推进与回退自动生效；仅「录取」需人工录入。
 */
const stages = computed<StageItem[]>(() => {
  const s = student.value;
  const p = profile.value;
  const list = plans.value;
  return [
    {
      key: 'enroll',
      label: '建档',
      done:
        !!s &&
        (s.score != null ||
          (s.exam_type === 'VE' &&
            s.candidate_type === 'GS' &&
            !!s.manual_eq_score?.trim())),
    },
    {
      key: 'paid',
      label: '付费',
      // 后端派生：存在 payment_status='PD' 的服务订单
      done: progress.value?.is_paid === true,
    },
    {
      key: 'demand',
      label: '需求',
      done:
        !!p &&
        (!!p.raw_demand?.trim() ||
          (p.preferences?.major_preference?.length ?? 0) > 0),
    },
    {
      key: 'draft',
      label: '初稿',
      done: list.some((x) => (x.content?.optimal_plan?.length ?? 0) > 0),
    },
    {
      key: 'final',
      label: '终稿',
      done: list.some((x) => x.is_final === true),
    },
    {
      key: 'delivery',
      label: '交付',
      done: list.some((x) => x.is_final === true && x.last_exported_at != null),
    },
    {
      key: 'admission',
      label: '录取',
      // 两个录取字段任一非空即视为已录取
      done:
        !!s &&
        (!!s.final_admission_school?.trim() ||
          !!s.final_admission_major_name?.trim()),
    },
  ];
});

onMounted(loadAll);
</script>

<template>
  <Page content-class="p-6" title="考生工作台">
    <template #extra>
      <AButton @click="router.push(`/workflow/students/${studentId}/detail`)">
        <ArrowLeft :size="16" />
        返回考生详情
      </AButton>
    </template>
    <!-- FE-W9：顶部一张卡（考生条横排 + 右侧版本占位与两个入口 + 下方七阶段条） -->
    <div class="mb-4 rounded-lg border border-border bg-card px-5 py-4">
      <div class="flex flex-wrap items-center gap-x-6 gap-y-3">
        <ProfileCard :student="student" />

      </div>
      <div class="mt-3 border-t border-border pt-3">
        <StageBar :stages="stages" />
      </div>
    </div>
    <ASpin :spinning="loading">
      <!-- 🔴 Tab 切换只切展示，绝不重新拉取顶部四接口（数据已在壳里） -->
      <div class="rounded-lg border border-border bg-card px-5 pt-3 pb-5">
        <ATabs :active-key="activeTab" type="card" @change="onTabChange">
        <ATabPane key="overview" tab="概览">
          <OverviewTab
            :plans="plans"
            :profile="profile"
            :stages="stages"
            :student="student"
            @go-route="(path) => router.push(path)"
            @go-tab="onTabChange"
            @open-admission="openAdmissionModal"
          />
        </ATabPane>
        <ATabPane key="demand" tab="需求">
          <DemandTab
            :student-id="studentId"
            :profile="profile"
            @update:dirty="(n) => (demandDirty = n)"
            @update:profile="(p) => (profile = p)"
          />
        </ATabPane>
        <ATabPane key="plan" tab="方案">
          <PlanTab :plans="plans" :profile="profile" :student-id="studentId" @refresh="loadAll" />
        </ATabPane>
        <ATabPane key="report" tab="报告">
          <ReportTab :plans="plans" :student-id="studentId" />
        </ATabPane>
        <ATabPane key="delivery" tab="交付">
          <DeliveryTab :plans="plans" :student-id="studentId" @refresh="loadAll" />
        </ATabPane>
        </ATabs>
      </div>
    </ASpin>
    <AdmissionModalWrapper />
  </Page>
</template>
