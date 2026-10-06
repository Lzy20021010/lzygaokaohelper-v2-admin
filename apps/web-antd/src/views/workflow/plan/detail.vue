<script setup lang="ts">
// TODO: 实现志愿方案详情逻辑
// - 调用 GET /api/plans/{planId}/ 接口
import { useRoute } from 'vue-router';

const route = useRoute();
const planId = route.params.planId as string;
</script>

<template>
  <div class="p-6">
    <h1 class="mb-6 text-2xl font-bold">志愿方案详情</h1>
    <!-- TODO: 实现志愿方案详情页面 -->
    <div class="rounded-lg bg-white p-6 shadow">
      <p>志愿方案详情页面 - 待实现</p>
      <p class="mt-2 text-sm text-gray-500">
        功能：方案内容 JSON 结构化展示、梯度分布图表
      </p>
    </div>
  </div>
</template>
