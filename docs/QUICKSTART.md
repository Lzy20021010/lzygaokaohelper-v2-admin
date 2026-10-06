# 🚀 快速启动指南

欢迎使用 LzyGaokaoHelper-admin 前端项目！本文档将帮助您快速启动开发环境。

## 📋 前置要求

确保您的系统已安装以下工具：

- **Node.js** >= 20.19.0
- **pnpm** >= 10.0.0
- **Git**

## 🔧 环境搭建

### 1. 获取项目代码

```bash
git clone <your-repo-url>
cd e:\Django\LzyGaokaoHelper-admin
```

### 2. 安装依赖

```bash
npm i -g corepack
pnpm install
```

### 3. 配置后端 API

项目已自动配置 Vite 代理，无需额外修改：

- **后端服务地址**: `http://www.lzygaokaohelper.com:8000/`
- **前端开发端口**: `5666`
- **前端开发主机**: `www.lzygaokaohelper.com`
- **Mock 服务**: 已禁用（直接对接 Django 后端）

### 4. 启动开发服务器

```bash
# 启动 Ant Design Vue 版本
pnpm dev:antd
```

访问：**http://www.lzygaokaohelper.com:5666**

## 🎯 并行开发模式

您需要同时运行后端和前端两个服务：

### 终端 1 - Django 后端

```bash
cd /path/to/LzyGaokaoHelper-backend
python manage.py runserver
```

后端服务地址：http://www.lzygaokaohelper.com:8000

### 终端 2 - Vben Admin 前端

```bash
cd e:\Django\LzyGaokaoHelper-admin
pnpm dev:antd
```

前端服务地址：http://www.lzygaokaohelper.com:5666

## 📁 项目结构说明

```
LzyGaokaoHelper-admin/
├── apps/web-antd/              # Ant Design Vue 应用入口
│   ├── src/
│   │   ├── api/                # API 封装层
│   │   │   ├── workflow/       # ✅ 机构工作流 API
│   │   │   ├── ai_analysis/    # ✅ 智能分析 API
│   │   │   └── user_role/      # ✅ 用户角色 API
│   │   ├── types/              # TypeScript 类型定义
│   │   │   ├── workflow.ts     # ✅ workflow 模块类型
│   │   │   ├── ai_analysis.ts  # ✅ ai_analysis 模块类型
│   │   │   └── user_role.ts    # ✅ user_role 模块类型
│   │   ├── router/             # 路由配置
│   │   │   └── routes/modules/ # 模块化路由
│   │   │       ├── workflow.ts     # ✅ 工作流路由
│   │   │       ├── ai_analysis.ts  # ✅ 智能分析路由
│   │   │       └── user_role.ts    # ✅ 用户角色路由
│   │   └── views/              # 页面组件
│   │       ├── workflow/       # 🚧 工作流页面
│   │       ├── ai_analysis/    # ⏳ 智能分析页面
│   │       └── user_role/      # ⏳ 用户角色页面
│   └── .env.development        # 开发环境配置
├── packages/                   # 核心功能包（Vben 框架）
└── README.DEV.md               # 开发进度文档
```

## 🎨 业务模块说明

### 1. 机构工作流模块 (workflow)

**包含页面：**
- 考生管理 (`/workflow/students`)
- 档案管理 (`/workflow/profiles`)
- 订单管理 (`/workflow/orders`)
- 服务进度 (`/workflow/progress`)
- 志愿方案 (`/workflow/plans`)

**核心功能：**
- ✅ 单方案导出 PDF/Word
- ✅ 批量导出 PDF/Word
- ✅ 批量打印压缩打包
- 🚧 考生信息 CRUD
- 🚧 档案录入与管理
- 🚧 订单支付状态跟踪
- 🚧 服务进度可视化

### 2. 智能分析模块 (ai_analysis)

**包含页面：**
- 需求量化 (`/ai_analysis/requirements`)
- 地域适配 (`/ai_analysis/region`)
- 录取概率 (`/ai_analysis/probability`)
- 方案生成 (`/ai_analysis/generation`)
- 报告生成 (`/ai_analysis/report`)

**核心功能：**
- 🚧 ECharts 雷达图展示
- 🚧 地图组件集成
- 🚧 概率分布图
- 🚧 算法结果可视化
- 🚧 报告预览与导出

### 3. 用户角色模块 (user_role)

**包含页面：**
- 咨询师管理 (`/user_role/consultants`)
- 角色权限配置 (`/user_role/permissions`)

**核心功能：**
- 🚧 咨询师 CRUD
- 🚧 角色权限分配
- 🚧 用户管理

## 🛠️ 开发工具推荐

### VS Code 插件

- ✅ Vue.volar - Vue 3 语言支持
- ✅ Vue.vscode-typescript-vuecon - TypeScript Vue 增强
- ✅ dbaeumer.vscode-eslint - 代码检查
- ✅ esbenp.prettier-vscode - 代码格式化

### 调试技巧

1. **浏览器 DevTools**
   - Chrome DevTools 用于调试 Vue 组件
   - Vue DevTools 扩展查看组件状态

2. **网络请求调试**
   - Network 面板查看 API 请求
   - 检查 Request Headers 中的 Authorization

3. **状态管理调试**
   - Pinia DevTools 查看全局状态

## 🐛 常见问题

### 问题 1：跨域错误

**现象**: 控制台出现 CORS error

**解决**: 确保 Django 后端已安装并配置 `django-cors-headers`

```python
# settings.py
INSTALLED_APPS += ['corsheaders']
MIDDLEWARE.insert(0, 'corsheaders.middleware.CorsMiddleware')

CORS_ALLOWED_ORIGINS = [
    "http://www.lzygaokaohelper.com:5666",
]
```

### 问题 2：Token 认证失败

**现象**: 所有 API 请求返回 401

**解决**: 检查登录状态和 Token 存储

```typescript
// 查看 src/store 中的 access store
const accessStore = useAccessStore();
console.log('Token:', accessStore.accessToken);
```

### 问题 3：页面空白

**现象**: 访问路由页面显示空白

**解决**: 
1. 检查路由配置是否正确
2. 检查组件路径是否正确
3. 查看控制台错误信息

### 问题 4：API 请求 404

**现象**: 请求返回 404 Not Found

**解决**: 
1. 确认后端服务已启动
2. 检查 Vite 代理配置（`vite.config.mts`）
3. 确认请求路径是否匹配后端模块命名（使用下划线）

## 📝 下一步开发任务

按照以下优先级继续开发：

### 优先级 1：完善 workflow 模块

1. **创建 StudentModal.vue 组件**
   ```bash
   # 文件位置：src/views/workflow/students/StudentModal.vue
   # 功能：新增/编辑考生的弹窗表单
   ```

2. **开发档案管理页面**
   ```bash
   # 文件位置：src/views/workflow/profiles/index.vue
   # 功能：档案详情、需求录入、偏好可视化
   ```

3. **开发订单管理页面**
   ```bash
   # 文件位置：src/views/workflow/orders/index.vue
   # 功能：订单列表、支付状态、支付记录
   ```

4. **开发服务进度页面**
   ```bash
   # 文件位置：src/views/workflow/progress/index.vue
   # 功能：进度展示、时间轴、状态更新
   ```

5. **开发志愿方案页面**
   ```bash
   # 文件位置：src/views/workflow/plans/index.vue
   # 功能：方案列表、对比、导出 PDF/Word
   ```

### 优先级 2：开发 ai_analysis 模块

1. **需求量化页面** - ECharts 雷达图
2. **地域适配页面** - 地图组件
3. **录取概率页面** - 概率分布图
4. **方案生成页面** - 算法结果展示
5. **报告生成页面** - 报告预览和导出

### 优先级 3：user_role 模块

- 咨询师管理页面
- 角色权限配置

## 📚 学习资源

- [Vben Admin 官方文档](https://doc.vben.pro/)
- [Vue 3 官方文档](https://vuejs.org/)
- [Ant Design Vue 文档](https://antdv.com/)
- [TypeScript 文档](https://www.typescriptlang.org/)

## 🤝 获取帮助

如有问题，请查阅：

1. [README.DEV.md](./README.DEV.md) - 开发进度和详细计划
2. [README.zh-CN.md](./README.zh-CN.md) - 项目总览

---

**重要提示：**

- ✅ 开发时请确保 Django 后端服务已启动
- ✅ 所有 API 请求路径遵循后端模块命名（使用下划线，如 `ai_analysis`, `user_role`）
- ✅ 禁用 Mock 服务，直接对接真实后端 API
- ✅ 本地开发主机名统一为 `www.lzygaokaohelper.com`

祝您开发顺利！🎉
