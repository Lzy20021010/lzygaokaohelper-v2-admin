<script setup lang="ts">
import type { AnalysisRecord } from '#/api/ai_analysis/records';

import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import dayjs from 'dayjs';
import { useUserStore } from '@vben/stores';
import { Button as AButton, Card as ACard } from 'ant-design-vue';

import { getAnalysisRecords } from '#/api/ai_analysis/records';
import { getExamParamList } from '#/api/workflow/exam-param';
import { getStudentListPage } from '#/api/workflow/student';
import { formatTime } from '#/utils/datetime';
import { getDisplayName } from '#/utils/user-profile';
import { describeLoadError } from '#/utils/load-error';

/**
 * M4-FE-WB · 工作台（真实数据）
 * 问候区 + 三张数字卡（我的考生/待审定参数/待产生参数）+ 快捷入口 + 最近分析记录。
 * 数据源均复用现有 api：getStudentListPage / getExamParamList / getAnalysisRecords（各只调一次）。
 */
const userStore = useUserStore();
const router = useRouter();

// ===== 角色判定（AS 无业务管理权限，仅保留最近分析 + 需求量化分析） =====
const info: any = (userStore.userInfo as any)?.data ?? userStore.userInfo;
const roles: string[] =
  Array.isArray(info?.groups) && info.groups.length > 0
    ? info.groups
    : info?.role
      ? [info.role]
      : [];
const isSA = !!info?.is_superuser;
const isAS = !isSA && roles.length === 1 && roles.includes('AS');

// ===== 问候区 =====
const hour = new Date().getHours();
function greetingText(): string {
  if (hour < 6) return '凌晨好';
  if (hour < 9) return '早上好';
  if (hour < 12) return '上午好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}
const today = dayjs().format('YYYY-MM-DD');
const username = computed(() => getDisplayName(userStore));

// ===== 数字卡 =====
const studentCount = ref<number>(0);
const needMarkCount = ref<number>(0);
const autoCount = ref<number>(0);

// ===== 最近分析记录 =====
const recentRows = ref<AnalysisRecord[]>([]);
const recordsOverflow = ref(false);
// B 方案：数据源加载失败页面内持久标注（不弹 toast，失败可回看）
const loadErrors = ref<string[]>([]);
function pushLoadError(e: any, what: string) {
  const msg = describeLoadError(e, what);
  if (!loadErrors.value.includes(msg)) loadErrors.value.push(msg);
}

function go(path: string) {
  router.push(path).catch(() => undefined);
}

onMounted(async () => {
  // 🔴 三条硬约束：getExamParamList / getAnalysisRecords 各只调一次
  if (!isAS) {
    try {
      const sp = await getStudentListPage({ page: 1, page_size: 1 });
      studentCount.value = sp?.count ?? 0;
    } catch (e: any) {
      studentCount.value = 0;
      pushLoadError(e, '考生总数');
    }
    try {
      const ep = await getExamParamList({});
      const combos = ep?.combos ?? [];
      needMarkCount.value = combos.reduce(
        (sum, combo) => sum + (combo.n_needs_mark ?? 0),
        0,
      );
      autoCount.value = combos.reduce(
        (sum, combo) => sum + (combo.n_auto ?? 0),
        0,
      );
    } catch (e: any) {
      needMarkCount.value = 0;
      autoCount.value = 0;
      pushLoadError(e, '考情参数');
    }
  }
  try {
    const ar = await getAnalysisRecords({});
    const rows = ar?.rows ?? [];
    if (rows.length > 200) {
      recordsOverflow.value = true; // 🔴 只渲染前 5 条，禁止第二个请求
    }
    recentRows.value = rows.slice(0, 5);
  } catch (e: any) {
    recentRows.value = [];
    pushLoadError(e, '最近分析记录');
  }
});
</script>

<template>
  <div class="p-5">
    <!-- B 方案：空态保留 + 一行持久说明（不弹 toast，失败可回看） -->
    <div
      v-if="loadErrors.length"
      data-testid="load-error-bar"
      class="mb-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600"
    >
      <div v-for="(m, i) in loadErrors" :key="i">{{ m }}</div>
    </div>

    <!-- 问候区 -->
    <div class="rounded-lg bg-white p-6 shadow">
      <h1 class="text-xl font-bold text-gray-800">
        {{ greetingText() }}，{{ username }} · 今天是 {{ today }}
      </h1>
      <p class="mt-1 text-sm text-gray-500">Lzy 高招咨询业务智能平台工作台</p>
    </div>

    <!-- AS 降级提示 -->
    <div
      v-if="isAS"
      class="mt-5 rounded-lg bg-blue-50 p-4 text-sm text-blue-700"
    >
      当前角色无业务管理权限
    </div>

    <!-- 三张数字卡（AS 不展示） -->
    <div v-else class="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
      <ACard hoverable class="cursor-pointer" @click="go('/workflow/students')">
        <template #title>我的考生</template>
        <p class="text-2xl font-bold">{{ studentCount }}</p>
      </ACard>
      <ACard
        hoverable
        class="cursor-pointer"
        @click="go('/workflow/exam-params')"
      >
        <template #title>待审定参数</template>
        <p class="text-2xl font-bold">{{ needMarkCount }}</p>
      </ACard>
      <ACard
        hoverable
        class="cursor-pointer"
        @click="go('/workflow/exam-params')"
      >
        <template #title>待产生参数</template>
        <p class="text-2xl font-bold">{{ autoCount }}</p>
      </ACard>
    </div>

    <!-- 快捷入口 -->
    <div class="mt-5 rounded-lg bg-white p-6 shadow">
      <h2 class="mb-3 text-lg font-semibold">快捷入口</h2>
      <div class="flex flex-wrap gap-3">
        <AButton
          v-if="!isAS"
          type="primary"
          @click="go('/workflow/students/create')"
        >
          新建考生
        </AButton>
        <AButton v-if="!isAS" @click="go('/workflow/students')">
          考生管理
        </AButton>
        <AButton v-if="!isAS" @click="go('/workflow/exam-params')">
          考情参数审定
        </AButton>
        <AButton type="primary" @click="go('/ai_analysis/demand')">
          需求量化分析
        </AButton>
      </div>
    </div>

    <!-- 最近分析记录 -->
    <div class="mt-5 rounded-lg bg-white p-6 shadow">
      <h2 class="mb-3 text-lg font-semibold">最近分析记录</h2>
      <p v-if="recordsOverflow" class="mb-2 text-xs text-gray-400">
        仅展示最近 5 条
      </p>
      <table class="w-full text-left text-sm">
        <thead>
          <tr class="border-b text-gray-500">
            <th class="py-2">时间</th>
            <th class="py-2">考生</th>
            <th class="py-2">策略</th>
            <th class="py-2">模型</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in recentRows"
            :key="row.id"
            class="cursor-pointer border-b hover:bg-gray-50"
            @click="go('/ai_analysis/records')"
          >
            <td class="py-2">{{ formatTime(row.analysis_time) }}</td>
            <td class="py-2">
              {{
                row.student_name || `未命名（ID: ${row.student_id}）`
              }}
            </td>
            <td class="py-2">{{ row.strategy || '—' }}</td>
            <td class="py-2">{{ row.model || '—' }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="recentRows.length === 0" class="mt-3 text-sm text-gray-400">
        暂无分析记录
      </p>
    </div>
  </div>
</template>