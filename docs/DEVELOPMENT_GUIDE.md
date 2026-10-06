# 高考志愿辅助系�?- 前端开发指�?
## 🎯 快速开�?
### 1. 项目初始�?
```bash
# 安装依赖
pnpm install

# 启动开发服务器
pnpm dev
```

### 2. 项目结构概览

```
LzyGaokaoHelper-admin/
├── apps/web-antd/src/           # 主应用目�?�?  ├── api/                     # API 接口封装
�?  �?  ├── workflow/            # Workflow 模块 API
�?  �?  └── ai_analysis/         # AI Analysis 模块 API
�?  ├── router/routes/modules/   # 路由模块
�?  ├── views/                   # 页面组件
�?  �?  ├── workflow/            # Workflow 视图
�?  �?  └── ai_analysis/         # AI Analysis 视图
�?  └── store/                   # Pinia 状态管�?├── packages/                    # 共享�?└── internal/                    # 内部工具配置
```

---

## 📋 模块功能详解

### 🔵 **Workflow 模块（机构工作流�?*

#### 1.1 考生管理子系�?
**文件位置**: `views/workflow/student/`

##### 📌 核心功能
- �?**考生列表** (`list.vue`)
  - 多条件过滤（考试类型、考生类别、咨询师�?  - 模糊搜索（姓名、手机号�?  - 分页展示
  - 数据权限隔离（咨询师仅查看自己学生）

- �?**考生详情** (`detail.vue`)
  - 基本信息展示
  - 关联档案、订单、进度入�?
- �?**考生表单** (`form.vue`)
  - 创建/编辑模式
  - 再选科目验证（普通高考必�?2 门）
  - 自动指派咨询师（创建时）

- �?**档案管理** (`profile.vue`)
  - JSON 字段编辑（原始需求、偏好设置）
  - 地理推荐展示
  - 与需求量�?API 联动

##### 🔧 API 接口
```typescript
// 引入方式
import { 
  getStudentList,
  getStudentDetail,
  createStudent,
  updateStudent,
  getStudentProfile,
  saveStudentProfile 
} from '#/api/workflow/student';
```

##### 💡 实现要点
```vue
<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { getStudentList } from '#/api/workflow/student';
import type { Student, StudentListParams } from '#/api/workflow/student';

// 列表查询示例
const students = ref<Student[]>([]);
const loading = ref(false);

async function loadStudents(params: StudentListParams) {
  loading.value = true;
  try {
    students.value = await getStudentList(params);
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  loadStudents({ exam_type: 'GK', page_size: 10 });
});
</script>
```

---

#### 1.2 订单管理

**文件位置**: `views/workflow/order/`

##### 📌 核心功能
- **订单列表** (`list.vue`)
  - 按学生展示订�?  - 支付状态自动计算（未支�?部分支付/已付�?已退款）
  - 金额精度控制�? 位小数）

- **订单详情** (`detail.vue`)
  - 订单详细信息
  - 支付记录列表

##### 🔧 API 接口
```typescript
import { 
  getStudentOrders,
  getOrderDetail,
  createOrder,
  getOrderPayments,
  createPayment 
} from '#/api/workflow/order';
```

---

#### 1.3 服务进度管理

**文件位置**: `views/workflow/progress/`

##### 📌 核心功能
- **进度跟踪** (`track.vue`)
  - 时间轴组件展示进度历�?  - 状态流转可视化�? 种状态）
  - 最终录取专业选择�?
##### 🔧 API 接口
```typescript
import { 
  getStudentProgress,
  saveStudentProgress 
} from '#/api/workflow/progress';
import type { ProgressStatus } from '#/api/workflow/progress';

// 状态选项
const statusOptions = [
  { value: 'IN', label: '待咨�? },
  { value: 'PA', label: '进行�? },
  { value: 'AN', label: '分析�? },
  { value: 'DR', label: '方案起草' },
  { value: 'FI', label: '定稿�? },
  { value: 'CO', label: '已完�? },
  { value: 'AR', label: '已归�? },
];
```

---

#### 1.4 志愿方案管理

**文件位置**: `views/workflow/plan/`

##### 📌 核心功能
- **方案列表** (`list.vue`)
  - 版本管理（初�?终稿标记�?  - 梯度分布展示

- **方案详情** (`detail.vue`)
  - JSON 结构化展�?  - 院校 + 专业 + 概率表格

- **方案导出** (`export.vue`)
  - Excel/PDF/Word 格式选择
  - 批量导出打包下载

##### 🔧 API 接口
```typescript
import { 
  getStudentPlans,
  getPlanDetail,
  exportPlan,
  batchExportPlans 
} from '#/api/workflow/plan';
```

---

### 🟣 **AI Analysis 模块（智能分析）**

#### 2.1 需求量化分�?
**文件位置**: `views/ai_analysis/demand/`

##### 📌 核心功能
- 大文本输入框（支持长文本�?- 分析策略标签展示（Qwen/BERT/Rule�?- 耗时显示
- 结果结构化展示（标签�?图表�?
##### 🔧 API 接口
```typescript
import { demandAnalysis } from '#/api/ai_analysis/demand';
import type { DemandAnalysisRequest } from '#/api/ai_analysis/demand';

// 调用示例
async function analyze() {
  const request: DemandAnalysisRequest = {
    student_id: 1,
    text: '我是 2025 年考生，想报计算机专业...',
    admission_year: 2025,
  };
  const result = await demandAnalysis(request);
  console.log(result.preferences); // 偏好设置
}
```

---

#### 2.2 录取概率预测

**文件位置**: `views/ai_analysis/prediction/`

##### 📌 核心功能
- **单专业预�?* (`single.vue`)
  - 概率仪表盘展示（0-100%�?  - 梯度标签可视化（�?�?保颜色区分）
  - 置信度显�?  - 成绩/位次切换开�?
- **批量预测** (`batch.vue`)
  - 批量预测结果表格
  - 梯度分布饼图/柱状�?
##### 🔧 API 接口
```typescript
import { singlePrediction, batchPrediction } from '#/api/ai_analysis/prediction';

// 梯度颜色映射
const gradientColors = {
  rush: '#ff4d4f',    // 红色 - 冲刺
  stable: '#faad14',  // 橙色 - 稳妥
  safe: '#52c41a',    // 绿色 - 保底
};
```

---

#### 2.3 志愿方案生成

**文件位置**: `views/ai_analysis/plan/`

##### 📌 核心功能
- **方案生成** (`generate.vue`)
  - 风险偏好选择器（激�?稳健/保守�?  - 方案名称输入
  - 生成进度 loading
  - 最优方案表格展�?
- **方案对比** (`compare.vue`)
  - 多方案对�?  - 差异化分�?
##### 🔧 API 接口
```typescript
import { generatePlan } from '#/api/ai_analysis/plan';
import type { RiskPreference } from '#/api/ai_analysis/plan';
```

---

#### 2.4 AIGC 报告生成

**文件位置**: `views/ai_analysis/report/`

##### 📌 核心功能
- 报告类型切换（解�?建议/话术�?- 富文本展�?- 亮点列表展示
- GET 优先读缓存，POST 强制重新生成

##### 🔧 API 接口
```typescript
import { getReport, regenerateReport } from '#/api/ai_analysis/report';
import type { ReportType } from '#/api/ai_analysis/report';
```

---

#### 2.5 分析记录查询

**文件位置**: `views/ai_analysis/records/`

##### 📌 核心功能
- 时间线展�?- 状态标签（待处�?处理�?已完�?失败�?- 过滤条件（学生、类型）

##### 🔧 API 接口
```typescript
import { getAnalysisRecords } from '#/api/ai_analysis/records';
```

---

## 🛠�?通用技术实�?
### 1. HTTP 请求客户�?
所�?API 调用统一使用 `requestClient`，已自动配置�?- �?Token 认证（Authorization: Bearer {token}�?- �?CSRF Token 注入（X-CSRFToken�?- �?错误拦截处理
- �?响应数据格式�?
```typescript
import { requestClient } from '#/api/request';

// 直接使用
const data = await requestClient.get('/api/students/');
```

### 2. 表单验证（Zod�?
```typescript
import { z } from 'zod';

// 定义验证规则
const studentSchema = z.object({
  name: z.string().min(1).max(50),
  mobile: z.string().regex(/^1[3-9]\d{9}$/),
  exam_type: z.enum(['GK', 'VE']),
  optional_subjects: z.string().optional(),
});

// 使用
try {
  await studentSchema.parseAsync(formData);
} catch (error) {
  console.error(error);
}
```

### 3. Ant Design Vue 组件

```vue
<template>
  <!-- 表格 -->
  <a-table :columns="columns" :data-source="data" />
  
  <!-- 表单 -->
  <a-form :model="form" layout="vertical">
    <a-form-item label="姓名">
      <a-input v-model:value="form.name" />
    </a-form-item>
  </a-form>
  
  <!-- 时间�?-->
  <a-timeline>
    <a-timeline-item>进度内容</a-timeline-item>
  </a-timeline>
  
  <!-- 模态框 -->
  <a-modal v-model:open="visible" title="标题">
    内容
  </a-modal>
</template>
```

### 4. 状态管理（Pinia�?
```typescript
import { defineStore } from 'pinia';

export const useStudentStore = defineStore('student', () => {
  const currentStudent = ref(null);
  
  function setCurrentStudent(student) {
    currentStudent.value = student;
  }
  
  return { currentStudent, setCurrentStudent };
});
```

---

## 📝 开发注意事�?
### 1. 路径别名使用
```typescript
// �?正确
import { xxx } from '#/api/xxx';
import Xxx from '#/views/xxx.vue';

// �?错误
import { xxx } from '@/api/xxx';
```

### 2. 组件导入规范
```typescript
// 基础 UI 组件（Shadcn UI�?import { Button } from '@vben-core/shadcn-ui';

// 业务复合组件
import { Xxx } from '@vben/common-ui';

// Ant Design Vue 原生组件
import { Table } from 'ant-design-vue';
```

### 3. 缓存处理

修改后若未生效，执行以下步骤�?1. 强制刷新浏览�?(Ctrl+Shift+R)
2. 删除 `node_modules/.vite` 缓存
3. 重启开发服务器

### 4. TypeScript 类型定义

所�?API 接口均已定义完整�?TypeScript 类型，开发时充分利用类型推断�?
```typescript
import type { Student } from '#/api/workflow/student';

// 类型安全的变量声�?const student = ref<Student | null>(null);
```

---

## 🚀 下一步行�?
### Phase 2: 核心业务开�?
1. **实现考生列表�?*
   - 搜索过滤表单
   - 数据表格展示
   - 分页组件
   - 操作按钮（查看详情、编辑、删除）

2. **实现考生表单�?*
   - 表单项布局
   - Zod 验证规则
   - 提交逻辑
   - 再选科目验�?
3. **实现需求量化页**
   - 文本输入区域
   - 分析按钮
   - 结果展示（标签云�?
---

## 📚 参考文�?
- [Vben Admin 5.0 文档](https://doc.vben.pro/)
- [Ant Design Vue 文档](https://antdv.com/)
- [Vue Router 文档](https://router.vuejs.org/)
- [Pinia 文档](https://pinia.vuejs.org/)
- [Zod 文档](https://zod.dev/)

---

**祝开发顺利！** 🎉

