# API 接口汇�?- 高考志愿辅助系�?
## 📋 接口概览

本文档汇总了所有后�?API 接口的前端封装，按功能模块组织�?
---

## 🔵 Workflow 模块

### 1. 考生管理 (`#/api/workflow/student`)

#### 类型定义
```typescript
interface Student {
  id: number;
  name: string;
  gender: 'M' | 'F';
  mobile: string;
  wechat?: string;
  exam_type: 'GK' | 'VE';
  candidate_type: string;
  optional_subjects?: string;
  score?: number;
  rank?: number;
  consultant?: number;
}

interface StudentProfile {
  raw_demand?: string;
  preferences?: {
    major_preference?: string[];
    region_preference?: string[];
    school_type_preference?: string[];
    cost_sensitivity?: 'low' | 'medium' | 'high';
  };
  geo_recommendations?: {
    cities?: string[];
    reason?: string;
  };
}
```

#### 接口列表

| 方法 | 函数�?| 路径 | 说明 |
|------|--------|------|------|
| GET | `getStudentList(params)` | `/api/students/` | 获取考生列表（支持搜索过滤） |
| GET | `getStudentDetail(id)` | `/api/students/{id}/` | 获取考生详情 |
| POST | `createStudent(data)` | `/api/students/` | 创建考生 |
| PUT | `updateStudent(id, data)` | `/api/students/{id}/` | 更新考生 |
| DELETE | `deleteStudent(id)` | `/api/students/{id}/` | 删除考生 |
| GET | `getStudentProfile(studentId)` | `/api/students/{studentId}/profile/` | 获取考生档案 |
| POST | `saveStudentProfile(studentId, data)` | `/api/students/{studentId}/profile/` | 创建/更新档案 |

#### 使用示例
```typescript
import { 
  getStudentList,
  createStudent,
  getStudentProfile 
} from '#/api/workflow/student';
import type { StudentListParams } from '#/api/workflow/student';

// 查询列表
const params: StudentListParams = {
  exam_type: 'GK',
  search: '张三',
  page_size: 10,
};
const students = await getStudentList(params);

// 创建考生
const newStudent = await createStudent({
  name: '李四',
  gender: 'M',
  mobile: '13800138000',
  exam_type: 'GK',
  candidate_type: 'CM01',
  optional_subjects: 'CH,GE',
  score: 500,
});

// 获取档案
const profile = await getStudentProfile(1);
```

---

### 2. 订单管理 (`#/api/workflow/order`)

#### 类型定义
```typescript
interface Order {
  id: number;
  student: number;
  service_type: 'GP' | 'VP';
  total_amount: number;
  paid_amount?: number;
  status?: 'UNPAID' | 'PARTIAL' | 'PAID' | 'REFUNDED';
}

interface Payment {
  id: number;
  order: number;
  amount: number;
  payment_method: 'WECHAT' | 'ALIPAY' | 'BANK';
  transaction_id?: string;
  pay_time?: string;
}
```

#### 接口列表

| 方法 | 函数�?| 路径 | 说明 |
|------|--------|------|------|
| GET | `getStudentOrders(studentId)` | `/api/students/{studentId}/orders/` | 学生订单列表 |
| GET | `getOrderDetail(orderId)` | `/api/orders/{orderId}/` | 订单详情 |
| POST | `createOrder(studentId, data)` | `/api/students/{studentId}/orders/` | 创建订单 |
| PUT | `updateOrder(orderId, data)` | `/api/orders/{orderId}/` | 更新订单 |
| GET | `getOrderPayments(orderId)` | `/api/orders/{orderId}/payments/` | 支付记录列表 |
| POST | `createPayment(orderId, data)` | `/api/orders/{orderId}/payments/` | 创建支付记录 |
| GET | `getPaymentDetail(paymentId)` | `/api/payments/{paymentId}/` | 支付详情 |

---

### 3. 服务进度 (`#/api/workflow/progress`)

#### 类型定义
```typescript
type ProgressStatus = 
  | 'IN'  // 待咨�?  | 'PA'  // 进行�?  | 'AN'  // 分析�?  | 'DR'  // 方案起草
  | 'FI'  // 定稿�?  | 'CO'  // 已完�?  | 'AR'; // 已归�?
interface ProgressHistory {
  status: ProgressStatus;
  timestamp: string;
  notes?: string;
}

interface StudentProgress {
  student: number;
  status: ProgressStatus;
  history?: ProgressHistory[];
  final_major?: number;
}
```

#### 接口列表

| 方法 | 函数�?| 路径 | 说明 |
|------|--------|------|------|
| GET | `getStudentProgress(studentId)` | `/api/students/{studentId}/progress/` | 获取服务进度 |
| POST | `saveStudentProgress(studentId, data)` | `/api/students/{studentId}/progress/` | 创建/更新进度 |

---

### 4. 志愿方案 (`#/api/workflow/plan`)

#### 类型定义
```typescript
interface Plan {
  id: number;
  student: number;
  name: string;
  type: 'CS' | 'SD';
  content: {
    optimal_plan?: Array<{
      university: string;
      major: string;
      probability?: number;
      gradient?: 'rush' | 'stable' | 'safe';
    }>;
    success_rate?: number;
    gradient_distribution?: {
      rush: number;
      stable: number;
      safe: number;
    };
  };
  is_final: boolean;
}

interface ExportParams {
  format: 'pdf' | 'word' | 'excel';
  template?: 'standard' | 'custom';
}
```

#### 接口列表

| 方法 | 函数�?| 路径 | 说明 |
|------|--------|------|------|
| GET | `getStudentPlans(studentId)` | `/api/students/{studentId}/plans/` | 学生方案列表 |
| GET | `getPlanDetail(planId)` | `/api/plans/{planId}/` | 方案详情 |
| POST | `createPlan(studentId, data)` | `/api/students/{studentId}/plans/` | 创建方案 |
| PUT | `updatePlan(planId, data)` | `/api/plans/{planId}/` | 更新方案 |
| DELETE | `deletePlan(planId)` | `/api/plans/{planId}/` | 删除方案 |
| POST | `exportPlan(planId, params)` | `/api/plans/{planId}/export/` | 导出单个方案 |
| POST | `batchExportPlans(params)` | `/api/plans/batch-export/` | 批量导出 |

---

## 🟣 AI Analysis 模块

### 1. 需求量化分�?(`#/api/ai_analysis/demand`)

#### 类型定义
```typescript
interface DemandAnalysisRequest {
  student_id: number;
  text: string;
  admission_year?: number;
}

interface PreferenceResult {
  major_preference?: string[];
  region_preference?: string[];
  school_type_preference?: string[];
  cost_sensitivity?: 'low' | 'medium' | 'high';
}

interface DemandAnalysisResponse {
  preferences: PreferenceResult;
  metadata: {
    src: 'qwen' | 'bert' | 'rule';
    duration: number;
  };
}
```

#### 接口列表

| 方法 | 函数�?| 路径 | 说明 |
|------|--------|------|------|
| POST | `demandAnalysis(data)` | `/api/demand-analysis/` | 执行需求分�?|
| GET | `getDemandAnalysisHistory(studentId)` | `/api/demand-analysis/{studentId}/` | 历史分析结果 |

---

### 2. 录取概率预测 (`#/api/ai_analysis/prediction`)

#### 类型定义
```typescript
type GradientType = 'rush' | 'stable' | 'safe';

interface PredictionResult {
  probability: number;
  gradient: GradientType;
  gradient_label: string;
  confidence: number;
  scenario?: number;
  model_version?: number;
}

interface BatchPredictionResponse {
  predictions: PredictionResult[];
  gradient_distribution: {
    rush: number;
    stable: number;
    safe: number;
  };
}
```

#### 接口列表

| 方法 | 函数�?| 路径 | 说明 |
|------|--------|------|------|
| POST | `singlePrediction(data)` | `/api/admission-prediction/` | 单专业预�?|
| POST | `batchPrediction(data)` | `/api/batch-prediction/` | 批量预测 |

---

### 3. 志愿方案生成 (`#/api/ai_analysis/plan`)

#### 类型定义
```typescript
type RiskPreference = 'aggressive' | 'balanced' | 'conservative';

interface PlanGenerationData {
  optimal_plan: Array<{
    university: string;
    major: string;
    probability: number;
    gradient: 'rush' | 'stable' | 'safe';
  }>;
  success_rate: number;
  gradient_distribution: {
    rush: number;
    stable: number;
    safe: number;
  };
}
```

#### 接口列表

| 方法 | 函数�?| 路径 | 说明 |
|------|--------|------|------|
| POST | `generatePlan(data)` | `/api/plan-generation/` | 生成最优方�?|
| GET | `getGeneratedPlans(studentId)` | `/api/plan-generation/{studentId}/` | 获取已生成方�?|
| GET | `getPlanReferenceData(studentId)` | `/api/plan-generation/{studentId}/reference/` | 获取参考数�?|

---

### 4. AIGC 报告 (`#/api/ai_analysis/report`)

#### 类型定义
```typescript
type ReportType = 'IN' | 'OP' | 'CO';

interface ReportGenerationResponse {
  content: string;
  highlights?: string[];
  generated_at: string;
}
```

#### 接口列表

| 方法 | 函数�?| 路径 | 说明 |
|------|--------|------|------|
| GET | `getReport(planId, reportType?)` | `/api/report-generation/{planId}/` | 获取报告（读缓存�?|
| POST | `regenerateReport(planId, data)` | `/api/report-generation/{planId}/` | 重新生成报告 |

---

### 5. 分析记录 (`#/api/ai_analysis/records`)

#### 类型定义
```typescript
type RequestType = 'DM' | 'RG' | 'PD' | 'PA' | 'RP';
type RecordStatus = 'PE' | 'PR' | 'CL' | 'FA';

interface AnalysisRecord {
  id: number;
  student?: number;
  request_type: RequestType;
  status: RecordStatus;
  created_at: string;
  duration?: number;
  strategy?: string;
}
```

#### 接口列表

| 方法 | 函数�?| 路径 | 说明 |
|------|--------|------|------|
| GET | `getAnalysisRecords(params?)` | `/api/analysis-records/` | 查询分析记录 |

---

## 🔐 认证与请求头

### 自动注入的请求头

所有通过 `requestClient` 发起的请求会自动包含�?
1. **Authorization**: `Bearer {token}`
   - �?Access Store 自动读取
   
2. **X-CSRFToken**: `{csrf_token}`
   - �?Cookie 自动读取 `csrftoken` 字段
   
3. **Accept-Language**: `{locale}`
   - 根据当前语言设置

### 错误处理

```typescript
try {
  const result = await someApi();
} catch (error) {
  // 错误会被拦截器统一处理
  // message.error 会自动显示错误信�?}
```

---

## 📊 统计

- **Workflow 模块**: 4 �?API 文件�?0+ 个接�?- **AI Analysis 模块**: 5 �?API 文件�?0+ 个接�?- **总计**: 9 �?API 文件�?0+ 个接�?- **TypeScript 类型**: 完整定义，支持智能提�?
---

**所有接口均已封装完成，可直接在页面组件中调用！** 🚀

