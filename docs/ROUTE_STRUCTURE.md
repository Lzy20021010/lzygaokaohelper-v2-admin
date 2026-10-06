# 高考志愿辅助系统 - 路由结构文档

## 📋 总体架构

本项目基于 **Vben Admin 5.0** + **Ant Design Vue**，采用模块化路由设计，支持侧边栏菜单自动生成。

---

## 🗂️ 路由模块划分

### **1. Workflow 模块（机构工作流）** 
路由文件：`src/router/routes/modules/workflow.ts`  
前缀路径：`/students`

#### 📌 功能结构

```
考生管理 (主菜单)
├── 考生列表          /students                     ✅ 首页（默认）
├── 考生详情          /students/:id/detail          🔒 隐藏（详情页）
├── 创建考生          /students/create              🔒 隐藏（表单页）
├── 编辑考生          /students/:id/edit            🔒 隐藏（表单页）
├── 档案管理          /students/:id/profile         ✅ 菜单项
├── 订单管理          /students/:id/orders          ✅ 菜单项
│   └── 订单详情      /students/orders/:orderId/detail  🔒 隐藏
├── 服务进度          /students/:id/progress        ✅ 菜单项
└── 志愿方案          /students/:id/plans           ✅ 菜单项
    ├── 方案详情      /students/plans/:planId/detail    🔒 隐藏
    └── 方案导出      /students/plans/:planId/export  🔒 隐藏
```

#### 🔧 API 接口封装
- `src/api/workflow/student.ts` - 考生管理 CRUD
- `src/api/workflow/order.ts` - 订单与支付管理
- `src/api/workflow/progress.ts` - 服务进度跟踪
- `src/api/workflow/plan.ts` - 志愿方案管理

---

### **2. AI Analysis 模块（智能分析）**
路由文件：`src/router/routes/modules/ai_analysis.ts`  
前缀路径：`/ai_analysis`

#### 📌 功能结构

```
智能分析 (主菜单)
├── 需求量化分析      /ai_analysis/demand           ✅ 菜单项
├── 录取概率预测      /ai_analysis/prediction       ✅ 菜单项
├── 批量预测          /ai_analysis/batch-prediction ✅ 菜单项
├── 志愿方案生成      /ai_analysis/plan-generation  ✅ 菜单项
├── 方案对比          /ai_analysis/plan-comparison  ✅ 菜单项
├── AIGC 报告          /ai_analysis/report/:planId   🔒 隐藏
└── 分析记录          /ai_analysis/records          ✅ 菜单项
```

#### 🔧 API 接口封装
- `src/api/ai_analysis/demand.ts` - 需求量化分析
- `src/api/ai_analysis/prediction.ts` - 录取概率预测
- `src/api/ai_analysis/plan.ts` - 志愿方案生成
- `src/api/ai_analysis/report.ts` - AIGC 报告生成
- `src/api/ai_analysis/records.ts` - 分析记录查询

---

## 🎨 视图文件目录结构

```
apps/web-antd/src/views/
├── workflow/                          # Workflow 模块视图
│   ├── student/
│   │   ├── list.vue                   # 考生列表（含搜索过滤）
│   │   ├── detail.vue                 # 考生详情
│   │   ├── form.vue                   # 考生创建/编辑表单
│   │   └── profile.vue                # 档案管理
│   ├── order/
│   │   ├── list.vue                   # 订单列表
│   │   └── detail.vue                 # 订单详情
│   ├── progress/
│   │   └── track.vue                  # 服务进度跟踪（时间轴）
│   └── plan/
│       ├── list.vue                   # 方案列表
│       ├── detail.vue                 # 方案详情
│       └── export.vue                 # 方案导出
│
└── ai_analysis/                       # AI Analysis 模块视图
    ├── demand/
    │   └── index.vue                  # 需求量化分析
    ├── prediction/
    │   ├── single.vue                 # 单专业预测
    │   └── batch.vue                  # 批量预测
    ├── plan/
    │   ├── generate.vue               # 方案生成
    │   └── compare.vue                # 方案对比
    ├── report/
    │   └── view.vue                   # AIGC 报告查看
    └── records/
        └── history.vue                # 分析记录
```

---

## 🔐 权限控制矩阵

| 角色 | 考生管理 | 档案管理 | 订单管理 | 方案管理 | AI 分析 |
|------|---------|---------|---------|---------|--------|
| **SA** (超级管理员) | ✅ 全部 | ✅ 全部 | ✅ 全部 | ✅ 全部 | ✅ 全部 |
| **IA** (机构管理员) | ✅ 全部 | ✅ 全部 | ✅ 全部 | ✅ 全部 | ✅ 全部 |
| **CS** (咨询师) | ⚠️ 仅自己学生 | ⚠️ 仅自己学生 | ⚠️ 仅自己学生 | ⚠️ 仅自己学生 | ⚠️ 仅自己学生 |
| **AS** (数据分析师) | ❌ 禁止 | ❌ 禁止 | ❌ 禁止 | ❌ 禁止 | ❌ 禁止 |

> ⚠️ **注意**: 咨询师角色的数据隔离在后端 API 层面实现，前端通过统一接口调用自动继承权限控制。

---

## 📊 开发优先级建议

### Phase 1: 基础框架 ✅
- [x] 路由结构搭建
- [x] API 封装层
- [ ] 登录页面配置
- [ ] 通用布局组件

### Phase 2: 核心业务 ⭐⭐⭐⭐⭐
1. **考生管理**（CRUD + 搜索过滤）
   - 文件：`views/workflow/student/list.vue`, `form.vue`
   - API: `student.ts`
   
2. **档案管理**（表单 + JSON 编辑）
   - 文件：`views/workflow/student/profile.vue`
   - API: `student.ts` (profile 相关)

3. **订单管理**（订单 + 支付）
   - 文件：`views/workflow/order/list.vue`
   - API: `order.ts`

### Phase 3: 智能化功能 ⭐⭐⭐⭐⭐
4. **需求量化**（文本输入 + 结果展示）
   - 文件：`views/ai_analysis/demand/index.vue`
   - API: `demand.ts`

5. **录取概率预测**（图表展示）
   - 文件：`views/ai_analysis/prediction/single.vue`
   - API: `prediction.ts`

6. **志愿方案生成**（算法结果可视化）
   - 文件：`views/ai_analysis/plan/generate.vue`
   - API: `plan.ts`

### Phase 4: 辅助功能 ⭐⭐⭐
7. **服务进度**（时间轴组件）
   - 文件：`views/workflow/progress/track.vue`
   - API: `progress.ts`

8. **方案管理**（列表 + 导出）
   - 文件：`views/workflow/plan/list.vue`
   - API: `plan.ts`

9. **AIGC 报告**（富文本展示）
   - 文件：`views/ai_analysis/report/view.vue`
   - API: `report.ts`

10. **分析记录**（历史查询）
    - 文件：`views/ai_analysis/records/history.vue`
    - API: `records.ts`

---

## 🛠️ 技术栈规范

### UI 组件库
- **Ant Design Vue** - 主要 UI 组件
- **@vben/common-ui** - 业务复合组件
- **@vben-core/shadcn-ui** - 基础 UI 组件

### HTTP 客户端
- `requestClient` - 统一的 HTTP 请求客户端（已配置 Token 和 CSRF 自动注入）

### 表单验证
- **Zod** - TypeScript 优先的验证库

### 状态管理
- **Pinia** - Vue 3 官方状态管理

### 路由守卫
- `src/router/guard.ts` - 统一的路由守卫逻辑

---

## 📝 开发注意事项

### 1. 路由配置规范
- ✅ 必须导出路由数组：`export default [...]`
- ✅ `component` 字段使用动态导入：`() => import('#/layouts/basic.vue')`
- ✅ 隐藏路由设置 `meta.hidden = true`

### 2. API 调用规范
- ✅ 使用 `requestClient` 发起请求（自动注入 Authorization 和 X-CSRFToken）
- ✅ 在 `src/api/` 目录下按模块组织接口
- ✅ 定义清晰的 TypeScript 类型

### 3. 缓存处理
- 修改配置、删除组件后若未生效，需执行：
  - 强制刷新浏览器 (Ctrl+Shift+R)
  - 清除 `node_modules/.vite` 缓存
  - 重启开发服务器

### 4. 权限控制
- 前端仅负责 UI 展示，数据权限由后端 API 自动处理
- 咨询师角色自动看到自己学生的数据

---

## 📦 总计统计

- **路由模块**: 2 个（workflow, ai_analysis）
- **主要页面**: 10 个功能模块
- **子页面**: 17 个具体页面
- **API 接口**: 30+ 个
- **TypeScript 类型定义**: 完整覆盖

---

**下一步**: 根据优先级顺序逐步实现各页面的具体业务逻辑！🚀
