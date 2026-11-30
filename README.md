<div align="center">

# LzyGaokaoHelper-v2-admin

**面向高考志愿填报咨询机构的数字化工作平台 · 前端界面**

![Vue](https://img.shields.io/badge/Vue-3.5-42b883.svg) ![Vite](https://img.shields.io/badge/Vite-7-646cff.svg) ![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6.svg) ![Ant Design Vue](https://img.shields.io/badge/Ant%20Design%20Vue-4-1677ff.svg) ![Vben Admin](https://img.shields.io/badge/Vue%20Vben%20Admin-5-0ea5e9.svg)

</div>

## 项目简介

**LzyGaokaoHelper-v2-admin**是Lzy高招咨询业务智能平台v2的前端部分，是面向高考志愿填报咨询机构服务与管理人员的用户界面。

本项目涵盖高招咨询服务从建档到交付的全流程，主体功能如下：

- **考生管理**：考生列表检索、新建、编辑、详情
  - **订单管理**：订单列表、创建订单、订单详情、收款录入
  - **考生工作台**：以考生为单位的五页签工作台，涵盖概览、需求、方案、报告与交付等功能域、
    - **概览**：考生画像、意向摘要、当前阶段待办、录取结果等
    - **需求**：AI需求量化并自动回写档案，支持人工修正
    - **方案**：候选池多维筛选、志愿表编辑、冲刺 / 稳妥 / 保底梯度条、AI 一键填报、自然语言全局指令、草稿自动保存与恢复、已存方案的版本快照与回滚、参考数据漂移提示、人工确认
    - **报告**：提供三类AIGC报告（方案解读、优化建议、确认话术），Markdown渲染，重新生成前二次确认
    - **交付**：PDF / Word / Excel 方案导出，服务进度时间线
- **产品管理**：咨询机构管理员和超级管理员维护服务产品
- **考情参数审定**：查看系统计算的考情参数并逐项审定

前端只负责展示与交互，所有检索、测算、方案生成与报告均由后端服务提供，二者同源部署、经Nginx反向代理连通。

## 界面预览

以下截图取自测试环境（数据为测试数据）。

| 考生管理 | 工作台 · 概览 |
| --- | --- |
| <img src="docs/screenshots/fe-student-list.png" alt="考生管理列表" width="420"> | <img src="docs/screenshots/fe-workbench-overview.png" alt="工作台概览：档案卡与七段服务阶段条" width="420"> |

| 工作台 · 需求 | 工作台 · 方案 |
| --- | --- |
| <img src="docs/screenshots/fe-workbench-demand.png" alt="需求页签：原始需求与AI量化" width="420"> | <img src="docs/screenshots/fe-workbench-plan.png" alt="方案页签：考生方案与全局指令" width="420"> |

| 工作台 · 报告 | 工作台 · 交付 |
| --- | --- |
| <img src="docs/screenshots/fe-workbench-report.png" alt="报告页签：AIGC报告渲染" width="420"> | <img src="docs/screenshots/fe-workbench-delivery.png" alt="交付页签：方案导出" width="420"> |

## 技术栈

| 类别    | 选型                                                    |
| ----- | ----------------------------------------------------- |
| 框架    | Vue 3.5、TypeScript 5.9                                |
| 基座    | Vue Vben Admin 5（monorepo：pnpm workspace + Turborepo） |
| 构建    | Vite 7                                                |
| UI    | Ant Design Vue 4、Tailwind CSS                         |
| 状态与路由 | Pinia、Vue Router                                      |
| 其他    | markdown-it（报告渲染）、dayjs                               |

## 快速开始

### 环境要求

- Node.js `>= 20.19.0`
- pnpm `>= 10`（仓库锁定 `pnpm@10.28.2`）

### 安装与启动

```bash
git clone https://github.com/Lzy20021010/lzygaokaohelper-v2-admin.git
# 国内网络可改用 Gitee 镜像：https://gitee.com/lzy20021010/lzygaokaohelper-v2-admin.git
cd lzygaokaohelper-v2-admin
corepack enable
pnpm install
pnpm dev:antd
```

> 开发态的后端地址配置在 `apps/web-antd/vite.config.mts` 的 `server.proxy` 中，本地联调时请改为你实际使用的后端地址。

## 构建与部署

```bash
pnpm build:antd
```

请使用根目录脚本 `pnpm build:antd`，产物位于 `apps/web-antd/dist`。

## 环境变量

配置位于 `apps/web-antd/` 下的 `.env`、`.env.development`、`.env.production`。

| 变量                          | 说明                                        |
| --------------------------- | ----------------------------------------- |
| `VITE_APP_TITLE`            | 站点标题                                      |
| `VITE_APP_NAMESPACE`        | 本地存储命名空间                                  |
| `VITE_APP_STORE_SECURE_KEY` | 本地存储混淆密钥，部署前请替换为自己的随机值                    |
| `VITE_PORT`                 | 开发服务器端口（默认 `5666`）                        |
| `VITE_GLOB_API_URL`         | 后端地址；留空表示同源（开发态走 Vite 代理，生产态走 Nginx 反向代理） |
| `VITE_NITRO_MOCK`           | 是否启用 Mock，本项目关闭                           |
| `VITE_ROUTER_HISTORY`       | 生产路由模式，默认 `hash`                          |

## 目录结构

```
lzygaokaohelper-v2-admin/
├── apps/
│   └── web-antd/           # 业务应用
│       ├── src/api/        # 后端接口封装（按模块分文件）
│       ├── src/router/     # 路由、守卫与访问控制
│       ├── src/store/      # Pinia 状态（登录态等）
│       ├── src/views/      # 页面：dashboard（仪表盘）、workflow（业务管理）
│       └── src/locales/    # 国际化文案
├── packages/               # Vben 通用包（@vben/*）
├── internal/               # Vben 内部构建工具链
├── playground/             # Vben 上游演示应用
├── docs/screenshots/       # README界面截图
└── pnpm-workspace.yaml     # 工作区定义与依赖版本目录（catalog）
```

## 相关仓库

- LzyGaokaoHelper-v2（后端）：[GitHub](https://github.com/Lzy20021010/lzygaokaohelper-v2) ｜ [Gitee](https://gitee.com/lzy20021010/lzygaokaohelper-v2)

## 致谢

本项目基于 [Vben Admin](https://github.com/vbenjs/vue-vben-admin) 二次开发，`packages/`、`internal/`、`playground/` 及工程化配置来自上游项目，特此致谢。Vben 官方文档与更新日志请参阅 [doc.vben.pro](https://doc.vben.pro/)。

## 上游版权声明

上述源自 Vue Vben Admin 的部分适用上游的 MIT 许可证，原文如下：

```text
MIT License

Copyright (c) 2024-present, Vben

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```
