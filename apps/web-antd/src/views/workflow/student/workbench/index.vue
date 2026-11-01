<script setup lang="ts">
import type { Plan } from '#/api/workflow/plan';
import type { ProgressStatus, StudentProgress } from '#/api/workflow/progress';
import type { Student, StudentProfile } from '#/api/workflow/student';

import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';

import { Page } from '@vben/common-ui';

import {
  Button as AButton,
  Select as ASelect,
  Spin as ASpin,
  TabPane as ATabPane,
  Tabs as ATabs,
} from 'ant-design-vue';

import { getStudentPlans } from '#/api/workflow/plan';
import { getStudentProgress } from '#/api/workflow/progress';
import { getStudentDetail, getStudentProfile } from '#/api/workflow/student';
import { unwrap } from '#/api/workflow/unwrap';

import ProfileCard from './components/profile-card.vue';
import StageBar from './components/stage-bar.vue';
import DemandTab from './tabs/demand.vue';
import OverviewTab from './tabs/overview.vue';
import PlanTab from './tabs/plan.vue';
import DeliveryTab from './tabs/delivery.vue';

interface StageItem {
  done: boolean;
  key: string;
  label: string;
}

/** 已交付状态集合（FI=方案终稿 / CO=已完成 / AR=已归档） */
const DELIVERED_STATUSES: ProgressStatus[] = ['AR', 'CO', 'FI'];

const route = useRoute();
const studentId = computed(() => Number(route.params.studentId));

const loading = ref(false);
const student = ref<null | Student>(null);
const profile = ref<null | StudentProfile>(null);
const plans = ref<Plan[]>([]);
const progress = ref<null | StudentProgress>(null);

const activeTab = ref('overview');
// 方案版本下拉：本笔只占位（W4/W5 接实际动作），不做强交互
const planVersion = ref<number | undefined>();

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
 * 六阶段推导（纯前端计算，只读）。
 * 🔴 红线：任何 Tab 的完成动作禁止自动 PATCH 服务进度状态，
 *    状态推进仍由咨询师在「服务进度」页手动操作。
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
      key: 'demand',
      label: '需求',
      done:
        !!p &&
        (!!p.raw_demand?.trim() ||
          (p.preferences?.major_preference?.length ?? 0) > 0),
    },
    { key: 'draft', label: '初稿', done: list.some((x) => x.type === 'AI') },
    {
      key: 'refine',
      label: '精修',
      done: list.some(
        (x) => x.type === 'CS' && (x.content?.optimal_plan?.length ?? 0) > 0,
      ),
    },
    { key: 'final', label: '定稿', done: list.some((x) => x.is_final === true) },
    {
      key: 'delivery',
      label: '交付',
      done: !!progress.value && DELIVERED_STATUSES.includes(progress.value.status),
    },
  ];
});

/** 版本下拉仅展示已加载方案（占位，不触发任何请求） */
const planVersionOptions = computed(() =>
  plans.value.map((x) => ({ label: x.name, value: x.id })),
);

onMounted(loadAll);
</script>

<template>
  <Page>
    <!-- 顶部固定区：滚动不消失；左画像卡 / 中六阶段条 / 右版本占位+动作占位 -->
    <div class="wb-header">
      <div class="wb-header-left">
        <ProfileCard :student="student" />
      </div>
      <div class="wb-header-center">
        <StageBar :stages="stages" />
      </div>
      <div class="wb-header-right">
        <ASelect
          v-model:value="planVersion"
          :options="planVersionOptions"
          class="wb-version-select"
          disabled
          placeholder="方案版本"
        />
        <AButton disabled>保存草稿</AButton>
        <AButton disabled type="primary">导出交付</AButton>
      </div>
    </div>
    <ASpin :spinning="loading">
      <!-- 🔴 Tab 切换只切展示，绝不重新拉取顶部四接口（数据已在壳里） -->
      <ATabs v-model:activeKey="activeTab" class="wb-tabs">
        <ATabPane key="overview" tab="概览">
          <OverviewTab />
        </ATabPane>
        <ATabPane key="demand" tab="需求">
          <DemandTab :student-id="studentId" :profile="profile" @update:profile="(p) => (profile = p)" />
        </ATabPane>
        <ATabPane key="plan" tab="方案">
          <PlanTab :student-id="studentId" :profile="profile" />
        </ATabPane>
        <ATabPane key="delivery" tab="交付">
          <DeliveryTab :plans="plans" :progress="progress" :student-id="studentId" />
        </ATabPane>
      </ATabs>
    </ASpin>
  </Page>
</template>

<style scoped>
.wb-header {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  gap: 16px;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  background: var(--card, #fff);
  border-bottom: 1px solid var(--border, #f0f0f0);
}

.wb-header-center {
  flex: 1;
  min-width: 0;
}

.wb-header-right {
  display: flex;
  flex-shrink: 0;
  gap: 8px;
  align-items: center;
}

.wb-version-select {
  width: 150px;
}

.wb-tabs {
  padding: 8px 16px;
}

.wb-tab-placeholder {
  padding: 48px;
  color: var(--muted-foreground, #999);
  text-align: center;
}
</style>