<script setup lang="ts">
// TODO: 实现志愿方案导出逻辑
// - 调用 POST /api/plans/{planId}/export/ 接口
// - 处理文件下载
import { useRoute } from 'vue-router';

const route = useRoute();
const planId = route.params.planId as string;
</script>

<template>
  <div class="p-6">
    <h1 class="mb-6 text-2xl font-bold">志愿方案导出</h1>
    <!-- TODO: 实现志愿方案导出页面 -->
    <div class="rounded-lg bg-white p-6 shadow">
      <p>志愿方案导出页面 - 待实现</p>
      <p class="mt-2 text-sm text-gray-500">
        功能：支持 Excel/PDF/Word 格式导出、批量导出
      </p>
    </div>
  </div>
</template>
