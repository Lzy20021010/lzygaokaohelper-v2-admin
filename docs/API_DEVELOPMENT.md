# 📡 API 开发与封装规范

本文档定义 LzyGaokaoHelper-admin 项目的 API 开发标准和最佳实践。

## 📋 目录

- [API 客户端选择](#api-客户端选择)
- [文件组织结构](#文件组织结构)
- [命名规范](#命名规范)
- [类型定义](#类型定义)
- [请求封装](#请求封装)
- [响应处理](#响应处理)
- [错误处理](#错误处理)
- [实战示例](#实战示例)

---

## API 客户端选择

### ✅ 标准：使用 requestClient

Vben Admin 5.0 使用 `requestClient` 作为标准 HTTP 客户端。

```typescript
// ✅ 正确 - 使用 requestClient
import { requestClient } from '#/api/request';

export async function getStudentList() {
  return requestClient.get('/workflow/students/');
}

// ❌ 错误 - 不要使用旧版本的 defHttp
import { defHttp } from '@/utils/http/axios';
```

### requestClient 优势

- 更好的 TypeScript 类型推断
- 更简洁的 API
- 统一的错误处理
- 支持拦截器配置

---

## 文件组织结构

### 标准目录结构

```
src/api/
├── workflow/              # Workflow 模块
│   ├── index.ts          # 统一导出（可选）
│   ├── students.ts       # 考生管理 API
│   ├── profiles.ts       # 档案管理 API
│   ├── orders.ts         # 订单管理 API
│   ├── progress.ts       # 服务进度 API
│   └── plans.ts          # 志愿方案 API
├── ai_analysis/          # AI 分析模块
│   └── ...
├── user_role/            # 用户角色模块
│   └── ...
└── types/                # 公共类型（可选）
```

### 单个 API 文件结构

```typescript
// src/api/workflow/students.ts

import { requestClient } from '#/api/request';
import type {
  Student,
  StudentListRequest,
  StudentListResponse,
  CreateStudentRequest,
  UpdateStudentRequest,
} from '#/types/workflow';

/**
 * 考生管理 API
 * @namespace StudentApi
 */
export namespace StudentApi {
  /**
   * 获取考生列表
   * @param params - 查询参数
   */
  export async function getList(params: StudentListRequest) {
    return requestClient.get<StudentListResponse>('/workflow/students/', { params });
  }

  /**
   * 获取考生详情
   * @param id - 考生 ID
   */
  export async function getById(id: number) {
    return requestClient.get<Student>(`/workflow/students/${id}/`);
  }

  /**
   * 创建考生
   * @param data - 考生数据
   */
  export async function create(data: CreateStudentRequest) {
    return requestClient.post<Student>('/workflow/students/', data);
  }

  /**
   * 更新考生
   * @param id - 考生 ID
   * @param data - 更新数据
   */
  export async function update(id: number, data: UpdateStudentRequest) {
    return requestClient.patch<Student>(`/workflow/students/${id}/`, data);
  }

  /**
   * 删除考生
   * @param id - 考生 ID
   */
  export async function delete(id: number) {
    return requestClient.delete(`/workflow/students/${id}/`);
  }
}
```

---

## 命名规范

### 模块命名

**原则**: 严格遵循 Django 后端模块命名（使用下划线）

```typescript
// ✅ 正确
'/workflow'
'/ai_analysis'
'/user_role'

// ❌ 错误 - 不要使用中划线
'/ai-analysis'
'/user-role'
```

### API 函数命名

**原则**: 语义清晰，动词开头

```typescript
// 标准 CRUD 操作
getList()        // 获取列表
getById()        // 获取详情
create()         // 创建
update()         // 更新
delete()         // 删除

// 特殊操作
exportPdf()      // 导出 PDF
exportWord()     // 导出 Word
batchExport()    // 批量导出
batchPrint()     // 批量打印
uploadFile()     // 上传文件
downloadFile()  // 下载文件
```

### 命名空间使用

**推荐**: 使用命名空间组织相关 API

```typescript
export namespace StudentApi {
  export async function getList() { /* ... */ }
  export async function create() { /* ... */ }
}

// 使用
const students = await StudentApi.getList();
```

---

## 类型定义

### 类型文件位置

```
src/types/
├── workflow.ts          # Workflow 模块类型
├── ai_analysis.ts       # AI 分析模块类型
└── user_role.ts         # 用户角色模块类型
```

### 类型定义规范

```typescript
// src/types/workflow.ts

/**
 * 考生模型
 */
export interface Student {
  id: number;
  name: string;
  gender: 'male' | 'female';
  grade: string;
  school: string;
  phone: string;
  created_at: string;
  updated_at: string;
}

/**
 * 考生列表请求参数
 */
export interface StudentListRequest {
  page?: number;
  page_size?: number;
  search?: string;
  grade?: string;
}

/**
 * 考生列表响应
 */
export interface StudentListResponse {
  count: number;
  results: Student[];
}

/**
 * 创建考生请求数据
 */
export interface CreateStudentRequest {
  name: string;
  gender: 'male' | 'female';
  grade: string;
  school: string;
  phone: string;
}

/**
 * 更新考生请求数据（所有字段可选）
 */
export type UpdateStudentRequest = Partial<CreateStudentRequest>;

/**
 * 性别选项枚举
 */
export enum GenderEnum {
  MALE = 'male',
  FEMALE = 'female',
}

/**
 * 年级选项
 */
export const GRADE_OPTIONS = [
  { label: '高一', value: 'grade_10' },
  { label: '高二', value: 'grade_11' },
  { label: '高三', value: 'grade_12' },
];
```

### 类型导入路径

```typescript
// ✅ 正确 - 使用 #/ 别名
import type { Student } from '#/types/workflow';

// ❌ 错误 - 避免相对路径
import type { Student } from '../../types/workflow';
```

---

## 请求封装

### 基本请求方法

```typescript
import { requestClient } from '#/api/request';

// GET 请求
requestClient.get<ResponseType>('/api/endpoint', { params });

// POST 请求
requestClient.post<ResponseType>('/api/endpoint', data);

// PUT 请求
requestClient.put<ResponseType>('/api/endpoint', data);

// PATCH 请求
requestClient.patch<ResponseType>('/api/endpoint', data);

// DELETE 请求
requestClient.delete<ResponseType>('/api/endpoint');
```

### 文件下载请求

```typescript
/**
 * 导出志愿方案 PDF
 */
export async function exportPlanPdf(planId: number) {
  return requestClient.get<Blob>(`/workflow/plans/${planId}/export/pdf/`, {
    responseType: 'blob',  // 关键：设置响应类型为 blob
  });
}

/**
 * 处理下载
 */
async function downloadFile(blob: Blob, filename: string) {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.URL.revokeObjectURL(url);
}
```

### 文件上传请求

```typescript
/**
 * 上传文件
 */
export async function uploadFile(file: File) {
  const formData = new FormData();
  formData.append('file', file);
  
  return requestClient.post<{ url: string }>('/upload/', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
}
```

---

## 响应处理

### 标准响应结构

Django REST Framework 通常返回以下格式：

```json
{
  "count": 100,
  "next": "/api/students/?page=2",
  "previous": null,
  "results": [...]
}
```

### 分页响应类型

```typescript
export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

// 使用
export async function getStudentList(params: StudentListRequest) {
  return requestClient.get<PaginatedResponse<Student>>('/workflow/students/', { params });
}
```

### 非分页响应

```typescript
export interface ApiResponse<T> {
  data: T;
  message?: string;
  code?: number;
}
```

---

## 错误处理

### 统一错误处理策略

`requestClient` 已内置错误处理，包括：

- 401: 未授权（自动跳转登录）
- 403: 禁止访问
- 404: 资源不存在
- 500: 服务器错误
- 网络错误：提示检查网络连接

### 自定义错误处理

```typescript
try {
  const result = await StudentApi.create(studentData);
  // 处理成功响应
} catch (error) {
  // requestClient 已处理大部分错误
  // 如需额外处理，可在此添加逻辑
  console.error('API Error:', error);
}
```

### 业务错误码处理

```typescript
interface BusinessError {
  code: number;
  message: string;
}

// 根据业务错误码进行不同处理
if (error.code === 1001) {
  // 特定业务错误处理
}
```

---

## 实战示例

### 示例 1: 完整的 CRUD 操作

```typescript
// src/api/workflow/students.ts

import { requestClient } from '#/api/request';
import type {
  Student,
  StudentListRequest,
  StudentListResponse,
  CreateStudentRequest,
  UpdateStudentRequest,
} from '#/types/workflow';

export namespace StudentApi {
  /**
   * 获取考生列表（分页）
   */
  export async function getList(params: StudentListRequest) {
    return requestClient.get<StudentListResponse>('/workflow/students/', { params });
  }

  /**
   * 获取考生详情
   */
  export async function getById(id: number) {
    return requestClient.get<Student>(`/workflow/students/${id}/`);
  }

  /**
   * 创建考生
   */
  export async function create(data: CreateStudentRequest) {
    return requestClient.post<Student>('/workflow/students/', data);
  }

  /**
   * 更新考生
   */
  export async function update(id: number, data: UpdateStudentRequest) {
    return requestClient.patch<Student>(`/workflow/students/${id}/`, data);
  }

  /**
   * 删除考生
   */
  export async function delete(id: number) {
    return requestClient.delete(`/workflow/students/${id}/`);
  }

  /**
   * 批量删除考生
   */
  export async function batchDelete(ids: number[]) {
    return requestClient.post('/workflow/students/batch-delete/', { ids });
  }
}
```

### 示例 2: 导出功能实现

```typescript
// src/api/workflow/plans.ts

import { requestClient } from '#/api/request';
import type { Plan, PlanExportRequest } from '#/types/workflow';

export namespace PlanApi {
  /**
   * 导出单方案为 PDF
   */
  export async function exportPdf(planId: number) {
    return requestClient.get<Blob>(`/workflow/plans/${planId}/export/pdf/`, {
      responseType: 'blob',
    });
  }

  /**
   * 导出单方案为 Word
   */
  export async function exportWord(planId: number) {
    return requestClient.get<Blob>(`/workflow/plans/${planId}/export/word/`, {
      responseType: 'blob',
    });
  }

  /**
   * 批量导出
   */
  export async function batchExport(data: PlanExportRequest) {
    return requestClient.post<Blob>('/workflow/plans/batch-export/', data, {
      responseType: 'blob',
    });
  }
}

// 使用示例（在 Vue 组件中）
async function handleExport() {
  try {
    const blob = await PlanApi.exportPdf(planId.value);
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `志愿方案_${planId.value}.pdf`;
    link.click();
    window.URL.revokeObjectURL(url);
    
    // 显示成功提示
    $message.success('导出成功');
  } catch (error) {
    $message.error('导出失败');
  }
}
```

### 示例 3: 批量打印功能

```typescript
// src/api/workflow/students.ts

import { requestClient } from '#/api/request';
import type { BatchPrintRequest } from '#/types/workflow';

export namespace StudentApi {
  /**
   * 批量打印
   */
  export async function batchPrint(data: BatchPrintRequest) {
    return requestClient.post<Blob>('/workflow/students/actions/batch-print/', data, {
      responseType: 'blob',
    });
  }
}

// 使用示例
async function handleBatchPrint() {
  if (!selectedIds.value.length) {
    $message.warning('请选择要打印的考生');
    return;
  }

  try {
    const blob = await StudentApi.batchPrint({
      student_ids: selectedIds.value,
      print_type: 'full',
    });
    
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `考生资料_${new Date().getTime()}.zip`;
    link.click();
    window.URL.revokeObjectURL(url);
    
    $message.success('打包下载成功');
  } catch (error) {
    $message.error('打包下载失败');
  }
}
```

---

## 最佳实践

### 1. 类型安全

```typescript
// ✅ 始终为请求和响应定义类型
export async function getStudent(id: number) {
  return requestClient.get<Student>(`/workflow/students/${id}/`);
}

// ❌ 避免使用 any
export async function getStudent(id: number): Promise<any> {
  // ...
}
```

### 2. 错误处理

```typescript
// ✅ 让 requestClient 处理常见错误
try {
  await StudentApi.create(data);
} catch (error) {
  // 仅在需要特殊处理时捕获错误
  console.error('Custom error handling:', error);
}
```

### 3. 代码组织

```typescript
// ✅ 使用命名空间组织相关 API
export namespace StudentApi {
  // 所有考生相关的 API
}

// ✅ 将大型 API 文件拆分为多个小文件
src/api/workflow/
├── students.ts
├── profiles.ts
└── plans.ts
```

### 4. 注释文档

```typescript
/**
 * 获取考生列表
 * @param params - 查询参数（分页、筛选等）
 * @returns 考生列表数据
 */
export async function getList(params: StudentListRequest) {
  // ...
}
```

### 5. 常量复用

```typescript
// ✅ 定义常量避免硬编码
export const API_ENDPOINTS = {
  STUDENTS: '/workflow/students/',
  PROFILES: '/workflow/profiles/',
  PLANS: '/workflow/plans/',
};

export async function getList() {
  return requestClient.get(API_ENDPOINTS.STUDENTS);
}
```

---

## 常见问题

### Q: 如何处理需要认证 Token 的请求？

A: `requestClient` 会自动从 Pinia store 中获取 Token 并添加到请求头，无需手动处理。

### Q: 如何取消请求？

A: 使用 AbortController：

```typescript
const controller = new AbortController();

requestClient.get('/students/', {
  signal: controller.signal,
});

// 取消请求
controller.abort();
```

### Q: 如何处理并发请求？

A: 使用 `Promise.all`：

```typescript
const [students, profiles] = await Promise.all([
  StudentApi.getList(),
  ProfileApi.getList(),
]);
```

---

## 相关文档

- [README.zh-CN.md](./README.zh-CN.md) - 项目总览
- [QUICKSTART.md](./QUICKSTART.md) - 快速启动指南
- [README.DEV.md](./README.DEV.md) - 开发进度
- [ENV_SETUP.md](./ENV_SETUP.md) - 环境配置

---

**最后更新**: 2026-03-25

**维护者**: LzyGaokaoHelper Team
