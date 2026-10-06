<script setup lang="ts">
// TODO: 实现单专业预测逻辑
// - 调用 POST /ai_analysis/api/admission-prediction/ 接口
// - 使用图表组件展示概率和梯度
</script>

<template>
  <div class="p-6">
    <h1 class="mb-6 text-2xl font-bold">录取概率预测</h1>

    <!-- 模块功能导航 -->
    <div class="mb-6 rounded-lg bg-white p-6 shadow">
      <h2 class="mb-4 flex items-center text-lg font-semibold">
        <i class="lucide-brain mr-2"></i>
        智能分析功能
      </h2>
      <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        <a
          href="/ai_analysis/demand"
          class="block rounded-lg border p-4 transition-colors hover:bg-gray-50"
        >
          <div class="flex items-center">
            <i class="lucide-search mr-3 text-blue-600"></i>
            <div>
              <h3 class="font-medium">需求量化分析</h3>
              <p class="text-sm text-gray-500">文本输入，AI 提取志愿偏好</p>
            </div>
          </div>
        </a>
        <a
          href="/ai_analysis/prediction"
          class="block rounded-lg border p-4 transition-colors hover:bg-gray-50"
        >
          <div class="flex items-center">
            <i class="lucide-target mr-3 text-green-600"></i>
            <div>
              <h3 class="font-medium">录取概率预测</h3>
              <p class="text-sm text-gray-500">单专业录取概率评估</p>
            </div>
          </div>
        </a>
        <a
          href="/ai_analysis/batch-prediction"
          class="block rounded-lg border p-4 transition-colors hover:bg-gray-50"
        >
          <div class="flex items-center">
            <i class="lucide-layers mr-3 text-purple-600"></i>
            <div>
              <h3 class="font-medium">批量预测</h3>
              <p class="text-sm text-gray-500">冲稳保梯度分析</p>
            </div>
          </div>
        </a>
        <a
          href="/ai_analysis/plan-generation"
          class="block rounded-lg border p-4 transition-colors hover:bg-gray-50"
        >
          <div class="flex items-center">
            <i class="lucide-magic-wand mr-3 text-orange-600"></i>
            <div>
              <h3 class="font-medium">志愿方案生成</h3>
              <p class="text-sm text-gray-500">AI 生成最优方案</p>
            </div>
          </div>
        </a>
        <a
          href="/ai_analysis/plan-comparison"
          class="block rounded-lg border p-4 transition-colors hover:bg-gray-50"
        >
          <div class="flex items-center">
            <i class="lucide-git-compare mr-3 text-indigo-600"></i>
            <div>
              <h3 class="font-medium">方案对比</h3>
              <p class="text-sm text-gray-500">多方案横向对比</p>
            </div>
          </div>
        </a>
        <a
          href="/ai_analysis/records"
          class="block rounded-lg border p-4 transition-colors hover:bg-gray-50"
        >
          <div class="flex items-center">
            <i class="lucide-history mr-3 text-pink-600"></i>
            <div>
              <h3 class="font-medium">分析记录</h3>
              <p class="text-sm text-gray-500">查看历史分析记录</p>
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
      </div>
    </div>
  </div>
</template>
