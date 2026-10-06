<script setup lang="ts">
// TODO: 实现 AIGC 报告逻辑
// - 调用 GET/POST /api/report-generation/{planId}/ 接口
// - GET 优先读缓存，POST 强制重新生成
import { useRoute } from 'vue-router';

const route = useRoute();
const planId = route.params.planId as string;
</script>

<template>
  <div class="p-6">
    <h1 class="mb-6 text-2xl font-bold">AIGC 报告</h1>
    <!-- TODO: 实现 AIGC 报告查看页面 -->
    <div class="rounded-lg bg-white p-6 shadow">
      <p>AIGC 报告查看页面 - 待实现</p>
      <p class="mt-2 text-sm text-gray-500">
        功能：报告类型切换（解读/建议/话术）、富文本展示、亮点列表
      </p>
    </div>
  </div>
</template>
