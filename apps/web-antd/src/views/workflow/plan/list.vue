<script setup lang="ts">
// TODO: 实现志愿方案列表逻辑
// - 调用 GET /workflow/api/students/{studentId}/plans/ 接口
// - 展示方案内容和梯度分布
import { useRoute } from 'vue-router';

const route = useRoute();
const studentId = route.params.id as string;
</script>

<template>
  <div class="p-6">
    <h1 class="mb-6 text-2xl font-bold">志愿方案</h1>

    <!-- 模块功能导航 -->
    <div class="mb-6 rounded-lg bg-white p-6 shadow">
      <h2 class="mb-4 flex items-center text-lg font-semibold">
        <i class="lucide-file-check mr-2"></i>
        志愿方案功能
      </h2>
      <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        <a
          href="/workflow/plans"
          class="block rounded-lg border p-4 transition-colors hover:bg-gray-50"
        >
          <div class="flex items-center">
            <i class="lucide-list mr-3 text-blue-600"></i>
            <div>
              <h3 class="font-medium">方案列表</h3>
              <p class="text-sm text-gray-500">查看所有志愿方案</p>
            </div>
          </div>
        </a>
        <a
          href="/ai_analysis/plan-generation"
          class="block rounded-lg border p-4 transition-colors hover:bg-gray-50"
        >
          <div class="flex items-center">
            <i class="lucide-magic-wand mr-3 text-purple-600"></i>
            <div>
              <h3 class="font-medium">生成方案</h3>
              <p class="text-sm text-gray-500">AI 智能生成最优方案</p>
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
          href="/workflow/progress"
          class="block rounded-lg border p-4 transition-colors hover:bg-gray-50"
        >
          <div class="flex items-center">
            <i class="lucide-trending-up mr-3 text-orange-600"></i>
            <div>
              <h3 class="font-medium">服务进度</h3>
              <p class="text-sm text-gray-500">跟踪咨询进度</p>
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
