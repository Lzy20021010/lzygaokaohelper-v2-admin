<script setup lang="ts">
// TODO: 实现服务进度逻辑
// - 调用 GET/POST/PUT /workflow/api/students/{studentId}/progress/ 接口
// - 使用 Ant Design Vue Timeline 组件
import { useRoute } from 'vue-router';

const route = useRoute();
const studentId = route.params.id as string;
</script>

<template>
  <div class="p-6">
    <h1 class="mb-6 text-2xl font-bold">服务进度</h1>

    <!-- 模块功能导航 -->
    <div class="mb-6 rounded-lg bg-white p-6 shadow">
      <h2 class="mb-4 flex items-center text-lg font-semibold">
        <i class="lucide-trending-up mr-2"></i>
        服务进度功能
      </h2>
      <div class="grid grid-cols-1 gap-4">
        <a
          href="/workflow/progress"
          class="block rounded-lg border p-4 transition-colors hover:bg-gray-50"
        >
          <div class="flex items-center">
            <i class="lucide-activity mr-3 text-orange-600"></i>
            <div>
              <h3 class="font-medium">进度跟踪</h3>
              <p class="text-sm text-gray-500">时间轴展示服务进度状态</p>
            </div>
          </div>
        </a>
      </div>
    </div>

    <!-- 相关功能模块 -->
    <div class="rounded-lg bg-white p-6 shadow">
      <h2 class="mb-4 flex items-center text-lg font-semibold">
        <i class="lucide-link mr-2"></i>
        相关功能模块
      </h2>
      <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <a
          href="/workflow/students"
          class="block rounded-lg border p-4 transition-colors hover:bg-gray-50"
        >
          <div class="flex items-center">
            <i class="lucide-users mr-3 text-green-600"></i>
            <div>
              <h3 class="font-medium">考生管理</h3>
              <p class="text-sm text-gray-500">管理考生信息</p>
            </div>
          </div>
        </a>
        <a
          href="/workflow/orders"
          class="block rounded-lg border p-4 transition-colors hover:bg-gray-50"
        >
          <div class="flex items-center">
            <i class="lucide-shopping-cart mr-3 text-purple-600"></i>
            <div>
              <h3 class="font-medium">订单管理</h3>
              <p class="text-sm text-gray-500">管理服务订单</p>
            </div>
          </div>
        </a>
        <a
          href="/workflow/plans"
          class="block rounded-lg border p-4 transition-colors hover:bg-gray-50"
        >
          <div class="flex items-center">
            <i class="lucide-file-check mr-3 text-indigo-600"></i>
            <div>
              <h3 class="font-medium">志愿方案</h3>
              <p class="text-sm text-gray-500">管理志愿方案</p>
            </div>
          </div>
        </a>
        <a
          href="/ai_analysis/demand"
          class="block rounded-lg border p-4 transition-colors hover:bg-gray-50"
        >
          <div class="flex items-center">
            <i class="lucide-brain mr-3 text-pink-600"></i>
            <div>
              <h3 class="font-medium">智能分析</h3>
              <p class="text-sm text-gray-500">AI 辅助决策</p>
            </div>
          </div>
        </a>
      </div>
    </div>
  </div>
</template>
