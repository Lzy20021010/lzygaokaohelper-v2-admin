# 路由菜单显示规范说明

## 📋 问题背景

在开发过程中发现，部分功能页面（如档案管理、订单管理、服务进度、志愿方案等）属于**考生详情页的子功能**，不应该作为独立菜单项显示在侧边栏导航中。

---

## 🎯 解决方案

### 一级菜单 vs 二级菜单

#### ✅ 一级菜单（显示在侧边栏）
直接挂在主模块下的功能入口，用户可以直接点击访问：

**Workflow 模块**:
- ✅ **考生列表** (`/students`) - 主页面，默认显示

**AI Analysis 模块**:
- ✅ **需求量化分析** (`/ai_analysis/demand`)
- ✅ **录取概率预测** (`/ai_analysis/prediction`)
- ✅ **批量预测** (`/ai_analysis/batch-prediction`)
- ✅ **志愿方案生成** (`/ai_analysis/plan-generation`)
- ✅ **方案对比** (`/ai_analysis/plan-comparison`)
- ✅ **分析记录** (`/ai_analysis/records`)

---

#### 🔒 二级菜单/隐藏路由（不显示在侧边栏）

需要先访问特定实体（如某个考生），然后在详情页内通过标签或按钮访问：

**Workflow 模块 - 考生详情子功能**:

| 功能 | 路由路径 | 隐藏原因 |
|------|---------|----------|
| 考生详情 | `/students/:id/detail` | 从考生列表点击进入 |
| 创建考生 | `/students/create` | 从考生列表页的"新建"按钮进入 |
| 编辑考生 | `/students/:id/edit` | 从考生详情或列表的"编辑"按钮进入 |
| **档案管理** | `/students/:id/profile` | ⚠️ 考生详情页内的子功能 |
| **订单管理** | `/students/:id/orders` | ⚠️ 考生详情页内的子功能 |
| 订单详情 | `/students/orders/:orderId/detail` | 从订单列表点击进入 |
| **服务进度** | `/students/:id/progress` | ⚠️ 考生详情页内的子功能 |
| **志愿方案** | `/students/:id/plans` | ⚠️ 考生详情页内的子功能 |
| 方案详情 | `/students/plans/:planId/detail` | 从方案列表点击进入 |
| 方案导出 | `/students/plans/:planId/export` | 从方案详情页的"导出"按钮进入 |

**AI Analysis 模块**:

| 功能 | 路由路径 | 隐藏原因 |
|------|---------|----------|
| AIGC 报告 | `/ai_analysis/report/:planId` | 从方案生成页或方案列表的"查看报告"按钮进入 |

---

## 🔧 技术实现

### 路由配置示例

```typescript
{
  name: 'StudentProfile',
  path: ':id/profile',
  component: () => import('#/views/workflow/student/profile.vue'),
  meta: {
    icon: 'lucide:file-text',
    title: '档案管理',
    hidden: true, // ⭐ 关键配置：不在侧边栏显示
  },
}
```

### 配置规则

1. **必须设置 `hidden: true` 的情况**:
   - 详情页内部的子功能标签页（档案、订单、进度、方案）
   - 创建/编辑表单页
   - 具体实体的详情页
   - 需要上下文才能访问的功能（如导出、详情查看）

2. **不需要设置 `hidden` 的情况**:
   - 独立的功能页面（可以单独访问）
   - 模块的主页面（默认显示第一个子路由）
   - 全局功能（如分析记录）

---

## 📊 用户体验流程

### 正确的访问路径

```
考生列表页
  ↓ (点击某个考生)
考生详情页
  ├─→ [页内标签] → 档案管理
  ├─→ [页内标签] → 订单管理
  │     ↓ (点击某个订单)
  │     └─→ 订单详情
  ├─→ [页内标签] → 服务进度
  └─→ [页内标签] → 志愿方案
        ↓ (点击某个方案)
        ├─→ 方案详情
        └─→ [导出按钮] → 方案导出
```

### 错误的访问方式 ❌

```
侧边栏导航
  ├─→ 考生管理
  │   ├─→ 考生列表 ✅
  │   ├─→ 档案管理 ❌ (不应该显示)
  │   ├─→ 订单管理 ❌ (不应该显示)
  │   └─→ 服务进度 ❌ (不应该显示)
  └─→ ...
```

---

## ✅ 已修正的路由配置

### Workflow 模块

```typescript
// apps/web-antd/src/router/routes/modules/workflow.ts

{
  name: 'StudentList',
  path: '',
  meta: {
    icon: 'lucide:list',
    title: '考生列表',
    // ✅ 不设置 hidden，显示在侧边栏
  },
},

{
  name: 'StudentProfile',
  path: ':id/profile',
  meta: {
    icon: 'lucide:file-text',
    title: '档案管理',
    hidden: true, // ✅ 已修正：设置为隐藏
  },
},

{
  name: 'StudentOrders',
  path: ':id/orders',
  meta: {
    icon: 'lucide:shopping-cart',
    title: '订单管理',
    hidden: true, // ✅ 已修正：设置为隐藏
  },
},

{
  name: 'StudentProgress',
  path: ':id/progress',
  meta: {
    icon: 'lucide:trending-up',
    title: '服务进度',
    hidden: true, // ✅ 已修正：设置为隐藏
  },
},

{
  name: 'StudentPlans',
  path: ':id/plans',
  meta: {
    icon: 'lucide:file-check',
    title: '志愿方案',
    hidden: true, // ✅ 已修正：设置为隐藏
  },
},
```

---

## 🎯 设计规范依据

### Vben Admin 5.0 最佳实践

根据 **详情页子功能路由隐藏规范**：

> 在 Vben Admin 5.0 路由配置中，属于某个实体详情页内部的子功能页面（如档案、订单、进度、方案等），其路由配置必须显式设置 `meta.hidden = true`。
> 
> **目的**：防止这些子功能作为独立菜单项显示在侧边栏导航中，保持主菜单简洁。
> 
> **访问方式**：用户应通过点击主列表中的具体条目进入详情页，再通过页内标签或按钮访问这些隐藏的子功能路由。

---

## 📝 开发者注意事项

### 开发新路由时的判断流程

```
1. 这个功能是否可以独立存在？
   ├─ 是 → 可以考虑显示在侧边栏
   └─ 否 → 继续下一步判断

2. 是否需要先选择某个具体实体（如某个学生）？
   ├─ 是 → 必须设置 hidden: true
   └─ 否 → 继续下一步判断

3. 是否是从其他页面跳转过来的？
   ├─ 是 → 必须设置 hidden: true
   └─ 否 → 可以显示在侧边栏
```

### 检查清单

在添加新路由时，请确认：
- [ ] 该功能是否需要独立的菜单项？
- [ ] 用户是否可以直接访问（无需上下文）？
- [ ] 是否应该通过其他方式（按钮、标签）进入？
- [ ] 是否符合模块的整体导航逻辑？

---

## 🔄 影响范围

### 修改前后对比

| 功能 | 修改前 | 修改后 |
|------|--------|--------|
| 档案管理 | ❌ 显示在侧边栏 | ✅ 隐藏，在详情页内访问 |
| 订单管理 | ❌ 显示在侧边栏 | ✅ 隐藏，在详情页内访问 |
| 服务进度 | ❌ 显示在侧边栏 | ✅ 隐藏，在详情页内访问 |
| 志愿方案 | ❌ 显示在侧边栏 | ✅ 隐藏，在详情页内访问 |

### 用户体验改进

**修改前**:
- 侧边栏菜单冗长，包含大量二级功能
- 用户可能直接点击"档案管理"但缺少学生上下文
- 导航逻辑混乱

**修改后**:
- 侧边栏简洁清晰，只显示一级功能
- 用户必须先选择学生，再访问相关子功能
- 导航逻辑符合业务操作流程

---

## 📚 相关文档

- [ROUTE_STRUCTURE.md](./ROUTE_STRUCTURE.md) - 完整的路由结构
- [DEVELOPMENT_GUIDE.md](./DEVELOPMENT_GUIDE.md) - 开发指南
- [Vben Admin 5.0 路由规范](https://doc.vben.pro/) - 框架官方文档

---

## ✨ 总结

通过正确设置 `meta.hidden = true`，我们实现了：

1. ✅ **简洁的侧边栏**: 只显示真正独立的一级功能
2. ✅ **清晰的导航逻辑**: 用户遵循"列表 → 详情 → 子功能"的流程
3. ✅ **良好的用户体验**: 避免用户在缺少上下文的情况下访问功能
4. ✅ **符合最佳实践**: 遵循 Vben Admin 5.0 的设计规范

**更新完成时间**: 2025-03-28  
**涉及文件**: `apps/web-antd/src/router/routes/modules/workflow.ts`  
**影响功能**: 档案管理、订单管理、服务进度、志愿方案
