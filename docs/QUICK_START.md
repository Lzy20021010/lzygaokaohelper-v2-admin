# 🚀 快速启动指�?- 高考志愿辅助系�?
## �?5 分钟快速开�?
### 1️⃣ 环境检�?
```bash
# 检�?Node.js 版本（需�?>= 20.19.0�?node -v

# 检�?pnpm 版本（需�?>= 10.0.0�?pnpm -v
```

如果 pnpm 未安装或未启用：
```bash
npm i -g corepack
corepack enable
```

---

### 2️⃣ 安装依赖

```bash
# 进入项目目录
cd LzyGaokaoHelper-admin

# 安装所有依赖（首次安装可能需要几分钟�?pnpm install
```

---

### 3️⃣ 启动开发服务器

```bash
# 方式一：直接启动（默认 Ant Design Vue 版本�?pnpm dev:antd

# 方式二：使用通用 dev 命令
pnpm dev
```

启动成功后，控制台会显示�?```
�? Local:   http://localhost:5173/
�? Network: use --host to expose
```

---

### 4️⃣ 访问应用

打开浏览器访问：**http://localhost:5173/**

#### 默认登录账号
```
用户名：admin
密码�?23456
```

---

### 5️⃣ 验证路由结构

登录后，在侧边栏应该能看到以下菜单：

#### 🔵 Workflow 模块（机构工作流�?- 📊 **考生管理**
  - 考生列表
  - 档案管理
  - 订单管理
  - 服务进度
  - 志愿方案

#### 🟣 AI Analysis 模块（智能分析）
- 🧠 **智能分析**
  - 需求量化分�?  - 录取概率预测
  - 批量预测（冲稳保�?  - 志愿方案生成
  - 方案对比
  - 分析记录

---

## 🔧 常见问题排查

### Q1: 菜单点击无反�?**原因**: 路由文件或视图文件缺�? 
**解决**: 检查以下文件是否存在：
```bash
# 路由文件
apps/web-antd/src/router/routes/modules/workflow.ts
apps/web-antd/src/router/routes/modules/ai_analysis.ts

# 视图文件（示例）
apps/web-antd/src/views/workflow/student/list.vue
apps/web-antd/src/views/ai_analysis/demand/index.vue
```

### Q2: 页面显示"待实�?
**说明**: 这是正常的！当前已创建基础框架，具体业务逻辑需要逐步实现�? 
**下一�?*: 参�?`DEVELOPMENT_GUIDE.md` 开始实现具体功能�?
### Q3: 样式或配置修改未生效
**解决步骤**:
```bash
# 1. 停止开发服务器 (Ctrl+C)

# 2. 删除 Vite 缓存
rm -rf node_modules/.vite

# 3. 清除浏览器缓存或使用硬刷�?(Ctrl+Shift+R)

# 4. 重新启动
pnpm dev:antd
```

### Q4: TypeScript 报错
**常见错误**: 类型定义缺失  
**解决**: 
```bash
# 重新生成类型定义
pnpm check

# 如果�?IDE 报错，尝试重�?TypeScript 服务
```

---

## 📁 项目结构速览

```
LzyGaokaoHelper-admin/
├── apps/web-antd/src/
�?  ├── api/                      # API 封装�?�?  �?  ├── workflow/             # Workflow 模块 API�? 个文件）
�?  �?  └── ai_analysis/          # AI Analysis 模块 API�? 个文件）
�?  ├── router/routes/modules/    # 路由模块
�?  �?  ├── workflow.ts           # Workflow 路由
�?  �?  └── ai_analysis.ts        # AI Analysis 路由
�?  └── views/                    # 视图组件
�?      ├── workflow/             # Workflow 视图�?0 个页面）
�?      └── ai_analysis/          # AI Analysis 视图�? 个页面）
├── packages/                     # 共享�?└── internal/                     # 内部配置
```

---

## 🎯 开发路线图

### �?Phase 1: 基础框架（已完成�?- [x] 路由结构搭建
- [x] API 封装�?- [x] 视图文件框架
- [x] 文档输出

### 🔥 Phase 2: 核心业务（接下来要做�?优先级排序：

#### 1. 考生列表�?⭐⭐⭐⭐�?**文件**: `views/workflow/student/list.vue`  
**任务**:
- [ ] 实现搜索表单（考试类型、考生类别、咨询师筛选）
- [ ] 实现数据表格（Ant Design Vue Table�?- [ ] 实现分页组件
- [ ] 对接 `getStudentList()` API

#### 2. 考生表单�?⭐⭐⭐⭐�?**文件**: `views/workflow/student/form.vue`  
**任务**:
- [ ] 实现表单项布局
- [ ] 配置 Zod 验证规则
- [ ] 实现再选科目验�?- [ ] 对接 `createStudent()` / `updateStudent()` API

#### 3. 需求量化页 ⭐⭐⭐⭐�?**文件**: `views/ai_analysis/demand/index.vue`  
**任务**:
- [ ] 实现大文本输入框
- [ ] 实现分析按钮
- [ ] 实现结果展示（标签云�?- [ ] 对接 `demandAnalysis()` API

### 📋 Phase 3: 智能化功�?- [ ] 档案管理�?- [ ] 订单列表�?- [ ] 单专业预测页
- [ ] 批量预测�?- [ ] 志愿方案生成�?
### 📝 Phase 4: 辅助功能
- [ ] 服务进度�?- [ ] 方案列表�?- [ ] AIGC 报告�?- [ ] 分析记录�?
---

## 💻 常用开发命�?
```bash
# 开�?pnpm dev:antd                  # 启动 Ant Design Vue 版本
pnpm dev                       # 通用开发命�?
# 构建
pnpm build:antd                # 构建 Ant Design Vue 版本
pnpm build                     # 全量构建

# 代码质量
pnpm format                    # 格式化代�?pnpm lint                      # ESLint 检�?pnpm typecheck                 # TypeScript 类型检�?
# 清理
rm -rf node_modules/.vite      # 清除 Vite 缓存
```

---

## 📚 参考文�?
| 文档 | 说明 |
|------|------|
| `ROUTE_STRUCTURE.md` | 完整的路由结构和权限矩阵 |
| `DEVELOPMENT_GUIDE.md` | 详细的开发指南和示例代码 |
| `API_REFERENCE.md` | 所�?API 接口的使用手�?|
| `PROJECT_SUMMARY.md` | 项目总结和架构说�?|
| `QUICK_START.md` | 本文�?- 快速启动指�?|

---

## 🛠�?技术栈

- **框架**: Vue 3 + Vite + TypeScript
- **UI �?*: Ant Design Vue
- **状态管�?*: Pinia
- **HTTP 客户�?*: requestClient (自动注入 Token �?CSRF)
- **表单验证**: Zod
- **路由**: Vue Router

---

## 🆘 获取帮助

遇到问题时的检查清单：

1. �?确认 Node.js 版本 >= 20.19.0
2. �?确认 pnpm 版本 >= 10.0.0
3. �?确认已执�?`pnpm install`
4. �?查看控制台错误信�?5. �?查看浏览器开发者工�?Console
6. �?检�?Network 请求状�?7. �?清除缓存并硬刷新

---

## 🎉 准备就绪�?
现在你已经准备好了！按照 Phase 2 的优先级顺序开始开发吧�?
**下一步推�?*: 打开 `views/workflow/student/list.vue` 开始实现第一个页面！

祝开发顺利！🚀

