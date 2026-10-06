# 📋 开发进度文档

本文档记录 LzyGaokaoHelper-admin 项目的开发进度和详细技术信息。

## 📊 总体进度

**当前阶段**: 基础架构搭建完成，进入业务模块开发阶段

**整体完成度**: ~15%

### 后端功能完成度参考

- **workflow 模块**: 95% ✅
- **ai_analysis 模块**: 待开发
- **user_role 模块**: 待开发
- **导出功能**: 100% ✅（单方案/批量导出 PDF/Word、批量打印）

---

## ✅ 已完成工作

### 第 1 天：项目初始化与配置

#### 1. 基础环境配置

- [x] 安装项目依赖（pnpm install）
- [x] 配置开发环境变量
- [x] 禁用 Nitro Mock 服务（`VITE_NITRO_MOCK=false`）
- [x] 配置 Vite 开发服务器

#### 2. Vite 代理配置

**文件**: `apps/web-antd/vite.config.mts`

```typescript
proxy: {
  // Workflow 模块代理
  '/workflow': {
    changeOrigin: true,
    target: 'http://www.lzygaokaohelper.com:8000/workflow',
    ws: true,
  },
  // AI Analysis 模块代理
  '/ai_analysis': {
    changeOrigin: true,
    target: 'http://www.lzygaokaohelper.com:8000/ai_analysis',
    ws: true,
  },
  // User Role 模块代理
  '/user_role': {
    changeOrigin: true,
    target: 'http://www.lzygaokaohelper.com:8000/user_role',
    ws: true,
  },
}
```

**关键点**:
- ✅ 使用下划线命名（`ai_analysis`, `user_role`）而非中划线
- ✅ 后端地址统一为 `www.lzygaokaohelper.com:8000`
- ✅ 前端开发端口：5666
- ✅ 支持 WebSocket (ws: true)

#### 3. TypeScript 类型定义

**已创建的类型文件**:

```
src/types/
├── workflow.ts          # workflow 模块完整类型定义
├── ai_analysis.ts       # ai_analysis 模块类型定义（待完善）
└── user_role.ts         # user_role 模块类型定义（待完善）
```

**包含内容**:
- ✅ 所有数据模型接口（Student, Profile, Order, Plan 等）
- ✅ API 请求/响应类型
- ✅ 枚举值和常量选项
- ✅ 表单数据类型

#### 4. API 封装层

**已创建的 API 文件**:

```
src/api/
├── workflow/
│   ├── students.ts      # 考生管理 API
│   ├── profiles.ts      # 档案管理 API
│   ├── orders.ts        # 订单管理 API
│   ├── progress.ts      # 服务进度 API
│   └── plans.ts         # 志愿方案 API（含导出接口）
├── ai_analysis/         # 待开发
└── user_role/           # 待开发
```

**API 封装规范**:
- ✅ 使用 `requestClient` 作为 HTTP 客户端（Vben Admin 5.0 标准）
- ✅ 定义命名空间统一管理接口类型
- ✅ 完整的 TypeScript 类型推断
- ✅ 统一的错误处理

**示例**:
```typescript
import { requestClient } from '#/api/request';

export namespace WorkflowApi {
  // 获取考生列表
  export async function getStudentList(params: StudentListRequest) {
    return requestClient.get('/workflow/students/', { params });
  }
  
  // 导出志愿方案（PDF）
  export async function exportPlanPdf(planId: number) {
    return requestClient.get(`/workflow/plans/${planId}/export/pdf/`, {
      responseType: 'blob',
    });
  }
}
```

#### 5. 路由配置

**已配置的路由模块**:

```
src/router/routes/modules/
├── workflow.ts          # workflow 模块路由（5 个子页面）
├── ai_analysis.ts       # ai_analysis 模块路由（5 个子页面，待实现）
└── user_role.ts         # user_role 模块路由（待实现）
```

**workflow 路由结构**:
```typescript
{
  path: '/workflow',
  name: 'Workflow',
  component: () => import('#/layouts/basic-layout.vue'),
  meta: { title: '机构工作流', icon: 'mdi:workflow' },
  children: [
    { path: 'students', name: 'Students', ... },      // 考生管理
    { path: 'profiles', name: 'Profiles', ... },      // 档案管理
    { path: 'orders', name: 'Orders', ... },          // 订单管理
    { path: 'progress', name: 'Progress', ... },      // 服务进度
    { path: 'plans', name: 'Plans', ... },            // 志愿方案
  ]
}
```

#### 6. 导出功能对接

**已实现的后端接口**:
- ✅ `/api/plans/{id}/export/pdf/` - 单方案导出 PDF
- ✅ `/api/plans/{id}/export/word/` - 单方案导出 Word
- ✅ `/api/plans/batch-export/` - 批量导出（支持 PDF/Word）
- ✅ `/api/students/actions/batch-print/` - 批量打印压缩打包

**前端实现要点**:
```typescript
// 设置 responseType 为 blob 以处理二进制流
const response = await WorkflowApi.Plans.exportPlanPdf(planId);
const blob = new Blob([response], { type: 'application/pdf' });
const url = window.URL.createObjectURL(blob);
const link = document.createElement('a');
link.href = url;
link.download = `志愿方案_${planId}.pdf`;
link.click();
window.URL.revokeObjectURL(url);
```

---

## 🚧 进行中任务

### 当前 Sprint：workflow 模块页面开发

#### 1. 考生管理页面 (`/workflow/students`)

**状态**: 🚧 开发中

**需要实现的功能**:
- [ ] 考生列表展示（表格 + 分页）
- [ ] 搜索/筛选功能
- [ ] 新增考生（弹窗表单）
- [ ] 编辑考生信息
- [ ] 删除考生（软删除确认）
- [ ] 批量操作

**文件结构**:
```
src/views/workflow/students/
├── index.vue              # 主页面
├── StudentModal.vue       # 新增/编辑弹窗
└── components/            # 子组件
```

**技术要点**:
- 使用 Ant Design Vue 的 Table 组件
- 集成 Vben 的 useForm 和 useTable
- 弹窗表单使用 Modal 组件
- 表单验证规则

#### 2. 档案管理页面 (`/workflow/profiles`)

**状态**: ⏳ 待开发

**核心功能**:
- [ ] 档案列表/详情
- [ ] 需求录入表单
- [ ] 偏好可视化（雷达图）
- [ ] 档案状态管理

#### 3. 订单管理页面 (`/workflow/orders`)

**状态**: ⏳ 待开发

**核心功能**:
- [ ] 订单列表
- [ ] 支付状态跟踪
- [ ] 支付记录查看
- [ ] 订单统计

#### 4. 服务进度页面 (`/workflow/progress`)

**状态**: ⏳ 待开发

**核心功能**:
- [ ] 进度时间轴展示
- [ ] 状态更新
- [ ] 服务节点管理

#### 5. 志愿方案页面 (`/workflow/plans`)

**状态**: ⏳ 待开发

**核心功能**:
- [ ] 方案列表
- [ ] 方案对比
- [ ] 导出 PDF/Word（已对接后端）
- [ ] 批量导出/打印

---

## 📋 待办事项

### ai_analysis 模块

**预计开始时间**: workflow 模块完成后

**开发清单**:
- [ ] 需求量化页面（ECharts 雷达图）
- [ ] 地域适配页面（地图组件）
- [ ] 录取概率页面（概率分布图）
- [ ] 方案生成页面（算法结果展示）
- [ ] 报告生成页面（报告预览和导出）

**技术预研**:
- ECharts 集成方案
- 中国地图数据
- 图表组件封装

### user_role 模块

**预计开始时间**: ai_analysis 模块完成后

**开发清单**:
- [ ] 咨询师管理页面
- [ ] 角色权限配置
- [ ] 用户管理

---

## 🔧 技术决策记录

### 1. API 客户端选择

**决策**: 使用 `requestClient` 而非旧版本的 `defHttp`

**原因**:
- Vben Admin 5.0 的标准客户端
- 更好的类型推断
- 更简洁的 API

### 2. 模块命名规范

**决策**: 严格遵循后端 Django 模块命名（使用下划线）

**示例**:
- ✅ `ai_analysis`（正确）
- ❌ `ai-analysis`（错误）
- ✅ `user_role`（正确）
- ❌ `user-role`（错误）

**影响范围**:
- Vite 代理配置
- API 请求路径
- 后端路由匹配

### 3. Mock 服务策略

**决策**: 完全禁用 Nitro Mock，直接对接真实后端

**原因**:
- 后端功能已完成度高（workflow 95%）
- 减少维护成本
- 提高开发效率

**配置**:
```bash
# .env.development
VITE_NITRO_MOCK=false
```

### 4. 开发主机配置

**决策**: 统一使用 `www.lzygaokaohelper.com` 而非 `localhost`

**原因**:
- 与生产环境保持一致
- 避免跨域问题
- 便于团队协作

---

## 📝 开发规范

### 代码风格

- 使用 TypeScript 严格模式
- 遵循 ESLint + Prettier 配置
- 组件使用 Composition API
- 使用 `<script setup lang="ts">` 语法

### 文件命名

- 组件文件：PascalCase（如 `StudentModal.vue`）
- 工具函数：camelCase（如 `formatDate.ts`）
- 类型定义：PascalCase（如 `StudentTypes.ts`）

### Git 提交规范

遵循 Angular 提交规范：

```
feat(workflow): 添加考生管理 CRUD 功能
fix(ai_analysis): 修复概率计算 bug
docs(README): 更新快速启动指南
style(format): 代码格式化
refactor(api): 重构 API 封装层
```

---

## 🎯 里程碑计划

### Milestone 1: workflow 模块完成（预计：第 1-2 周）

- [x] 基础架构搭建
- [x] API 封装
- [ ] 5 个核心页面开发
- [ ] 导出/打印功能 UI 实现
- [ ] 单元测试

**完成标准**: workflow 模块所有页面可正常使用

### Milestone 2: ai_analysis 模块完成（预计：第 3-4 周）

- [ ] ECharts 集成
- [ ] 5 个分析页面开发
- [ ] 数据可视化
- [ ] 报告导出

**完成标准**: 所有分析功能可正常展示和使用

### Milestone 3: user_role 模块完成（预计：第 5 周）

- [ ] 咨询师管理
- [ ] 权限配置
- [ ] 用户管理

**完成标准**: 角色权限系统正常运行

### Milestone 4: 测试与优化（预计：第 6 周）

- [ ] 集成测试
- [ ] 性能优化
- [ ] Bug 修复
- [ ] 文档完善

**完成标准**: 系统达到上线标准

---

## 🐛 已知问题

### 问题 1: TypeScript 类型推断错误

**现象**: vite.config.mts 报错"无法命名推断类型"

**解决方案**: 将 defineConfig 参数改为异步函数形式

```typescript
export default defineConfig(async () => ({
  // 配置内容
}));
```

### 问题 2: 后端 CORS 配置

**需要的后端配置**:

```python
# Django settings.py
INSTALLED_APPS += ['corsheaders']
MIDDLEWARE.insert(0, 'corsheaders.middleware.CorsMiddleware')

CORS_ALLOWED_ORIGINS = [
    "http://www.lzygaokaohelper.com:5666",
]
```

---

## 📚 参考资料

### 内部文档

- [README.zh-CN.md](./README.zh-CN.md) - 项目总览
- [QUICKSTART.md](./QUICKSTART.md) - 快速启动指南
- [VS Code 前端开发项目上下文文档](../软件工程（专科起点）（全日制本科）/2F 学校课程学习/2025-2026-2/毕业设计（论文）/选题实现/开发实现过程文件/Vue前端整体实现/VS Code 前端开发项目上下文文档.md) - 后端 API 详情
- [前端开发实施方案](../软件工程（专科起点）（全日制本科）/2F 学校课程学习/2025-2026-2/毕业设计（论文）/选题实现/开发实现过程文件/Vue前端整体实现/前端开发实施方案.md) - 实施方案详情

### 外部资源

- [Vben Admin 官方文档](https://doc.vben.pro/)
- [Vue 3 官方文档](https://vuejs.org/)
- [Ant Design Vue 文档](https://antdv.com/)
- [TypeScript 官方文档](https://www.typescriptlang.org/)
- [Vite 官方文档](https://vitejs.dev/)

---

**最后更新时间**: 2026-03-25

**维护者**: LzyGaokaoHelper Team
