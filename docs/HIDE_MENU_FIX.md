# 路由菜单隐藏属性修正说明

## 🐛 问题描述

在之前的配置中，使用了错误的 meta 属性 `hidden: true` 来尝试隐藏二级菜单，但实际上 Vben Admin 5.0 使用的是 **`hideInMenu: true`** 属性来控制菜单项的显示/隐藏。

---

## ✅ 解决方案

### 正确的属性名称

```typescript
// ❌ 错误写法（不会生效）
meta: {
  hidden: true,
}

// ✅ 正确写法
meta: {
  hideInMenu: true,
}
```

### 框架源码依据

根据 Vben Admin 5.0 源码：

**类型定义** (`packages/@core/base/typings/src/vue-router.d.ts`):
```typescript
interface RouteMeta {
  /**
   * 是否在菜单中隐藏
   */
  hideInMenu?: boolean;
}
```

**菜单生成逻辑** (`packages/utils/src/helpers/generate-menus.ts`):
```typescript
show: !meta.hideInMenu, // 只有 hideInMenu=false 或未设置时才显示
```

---

## 📝 已修正的路由

### Workflow 模块 (10 个路由)

以下路由已从 `hidden: true` 修正为 `hideInMenu: true`：

| 路由名称 | 路径 | 说明 |
|---------|------|------|
| StudentDetail | `/students/:id/detail` | 考生详情页 |
| StudentCreate | `/students/create` | 创建考生页 |
| StudentEdit | `/students/:id/edit` | 编辑考生页 |
| **StudentProfile** | `/students/:id/profile` | ⚠️ 档案管理（二级菜单） |
| **StudentOrders** | `/students/:id/orders` | ⚠️ 订单管理（二级菜单） |
| OrderDetail | `/students/orders/:orderId/detail` | 订单详情页 |
| **StudentProgress** | `/students/:id/progress` | ⚠️ 服务进度（二级菜单） |
| **StudentPlans** | `/students/:id/plans` | ⚠️ 志愿方案（二级菜单） |
| PlanDetail | `/students/plans/:planId/detail` | 方案详情页 |
| PlanExport | `/students/plans/:planId/export` | 方案导出页 |

### AI Analysis 模块 (1 个路由)

| 路由名称 | 路径 | 说明 |
|---------|------|------|
| ReportGeneration | `/ai_analysis/report/:planId` | AIGC 报告页（从方案详情跳转） |

---

## 🔍 对比示例

### 修改前（❌ 不生效）

```typescript
{
  name: 'StudentProfile',
  path: ':id/profile',
  component: () => import('#/views/workflow/student/profile.vue'),
  meta: {
    icon: 'lucide:file-text',
    title: '档案管理',
    hidden: true, // ❌ 错误：这个属性不会被菜单生成逻辑识别
  },
}
```

### 修改后（✅ 正确）

```typescript
{
  name: 'StudentProfile',
  path: ':id/profile',
  component: () => import('#/views/workflow/student/profile.vue'),
  meta: {
    icon: 'lucide:file-text',
    title: '档案管理',
    hideInMenu: true, // ✅ 正确：菜单生成时会检查这个属性
  },
}
```

---

## 🎯 预期效果

### 修正后的菜单结构

#### ✅ 侧边栏应该只显示：

**Workflow 模块 - 考生管理**:
- 📋 **考生列表** (唯一显示的子菜单)

**AI Analysis 模块 - 智能分析**:
- 🔍 需求量化分析
- 🎯 录取概率预测
- 📊 批量预测（冲稳保）
- ✨ 志愿方案生成
- 🔄 方案对比
- 📜 分析记录

#### 🔒 不应该显示的二级菜单：

以下功能应该在进入具体考生详情页后，通过**页内标签**访问：
- 档案管理
- 订单管理
- 服务进度
- 志愿方案

以及所有详情页、表单页、导出页等。

---

## 🚀 刷新步骤

由于浏览器可能缓存了旧的路由配置，请按以下步骤操作：

### 方案一：硬刷新（推荐）
1. 按 `Ctrl + Shift + R`（Windows）或 `Cmd + Shift + R`（Mac）
2. 或者清除浏览器缓存后刷新

### 方案二：重启开发服务器
```bash
# 1. 停止当前开发服务器（Ctrl+C）

# 2. 清除 Vite 缓存
Remove-Item -Recurse -Force node_modules\.vite

# 3. 重新启动
pnpm dev:antd

# 4. 使用无痕模式打开浏览器
```

### 方案三：完全清理
```bash
# 1. 删除 node_modules（可选，耗时较长）
Remove-Item -Recurse -Force node_modules

# 2. 重新安装依赖
pnpm install

# 3. 清除 Vite 缓存
Remove-Item -Recurse -Force node_modules\.vite

# 4. 重启开发服务器
pnpm dev:antd
```

---

## 📋 验证清单

刷新后，请检查以下内容：

- [ ] 侧边栏"考生管理"下是否只显示"考生列表"？
- [ ] 侧边栏"智能分析"下是否显示 6 个独立功能（不含 AIGC 报告）？
- [ ] 点击"考生列表"是否能正常进入页面？
- [ ] F12 Console 是否有路由相关的错误信息？

如果仍然看到所有菜单项，请尝试：
1. 完全关闭浏览器
2. 清除浏览器所有缓存数据
3. 使用无痕模式重新打开

---

## 💡 技术原理

### Vben Admin 5.0 菜单生成流程

1. **路由注册** → 所有路由文件被加载
2. **权限过滤** → 根据用户角色过滤可访问的路由
3. **菜单生成** → 遍历路由树，检查 `meta.hideInMenu` 属性
4. **渲染侧边栏** → 只显示 `show: true` 的菜单项

### 关键代码

**菜单生成工具** (`generate-menus.ts`):
```typescript
const menus = routes.map((route) => {
  const { meta } = route;
  
  return {
    show: !meta?.hideInMenu, // ⭐ 关键判断：hideInMenu 为 true 时不显示
    // ... 其他属性
  };
});
```

---

## 📚 相关文档

- [Vue Router 类型定义](https://router.vuejs.org/)
- [Vben Admin 5.0 路由规范](https://doc.vben.pro/)
- [ROUTING_MENU_EXPLANATION.md](./ROUTING_MENU_EXPLANATION.md) - 路由菜单显示规范详解

---

## ✨ 总结

**问题根源**: 使用了错误的 meta 属性名称（`hidden` 而非 `hideInMenu`）

**修正方法**: 将所有 `hidden: true` 替换为 `hideInMenu: true`

**影响范围**: 
- Workflow 模块：10 个路由
- AI Analysis 模块：1 个路由

**预期结果**: 侧边栏只显示一级菜单，二级菜单全部隐藏

**修正完成时间**: 2025-03-28  
**涉及文件**: 
- `apps/web-antd/src/router/routes/modules/workflow.ts`
- `apps/web-antd/src/router/routes/modules/ai_analysis.ts`

---

**🎉 修正完成！请刷新浏览器查看效果！** 🚀
