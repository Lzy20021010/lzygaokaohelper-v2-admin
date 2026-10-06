# 🔧 环境配置指南

本文档详细说明 LzyGaokaoHelper-admin 项目的环境配置。

## 📋 目录

- [开发环境配置](#开发环境配置)
- [生产环境配置](#生产环境配置)
- [环境变量说明](#环境变量说明)
- [Vite 代理配置](#vite-代理配置)
- [常见问题排查](#常见问题排查)

---

## 开发环境配置

### 系统要求

- **Node.js**: >= 20.19.0
- **pnpm**: >= 10.0.0
- **操作系统**: Windows / macOS / Linux

### 配置文件位置

```
apps/web-antd/
├── .env                    # 通用环境变量
├── .env.development        # 开发环境配置
├── .env.production         # 生产环境配置
└── vite.config.mts         # Vite 构建配置
```

### .env.development 配置

```bash
# 应用标题
VITE_APP_TITLE=LzyGaokaoHelper

# 禁用 Mock 服务（使用真实后端）
VITE_NITRO_MOCK=false

# API 基础路径（通常为空，由 Vite 代理处理）
VITE_API_BASE_PATH=/api

# 是否启用多语言
VITE_USE_I18N=true

# 默认语言
VITE_DEFAULT_LANG=zh-CN
```

### vite.config.mts 配置要点

```typescript
import { defineConfig } from '@vben/vite-config';

export default defineConfig(async () => ({
  application: {},
  vite: {
    server: {
      // 开发服务器主机名
      host: 'www.lzygaokaohelper.com',
      // 开发服务器端口
      port: 5666,
      // 代理配置
      proxy: {
        '/workflow': {
          changeOrigin: true,
          target: 'http://www.lzygaokaohelper.com:8000/workflow',
          ws: true,
        },
        '/ai_analysis': {
          changeOrigin: true,
          target: 'http://www.lzygaokaohelper.com:8000/ai_analysis',
          ws: true,
        },
        '/user_role': {
          changeOrigin: true,
          target: 'http://www.lzygaokaohelper.com:8000/user_role',
          ws: true,
        },
      },
    },
  },
}));
```

---

## 生产环境配置

### .env.production 配置

```bash
# 应用标题
VITE_APP_TITLE=LzyGaokaoHelper

# 生产环境 API 地址（根据实际部署情况配置）
VITE_API_URL=http://www.lzygaokaohelper.com:8000/api

# 是否启用 CDN
VITE_USE_CDN=false

# 是否启用 Gzip 压缩
VITE_BUILD_GZIP=true

# 是否删除 console.log
VITE_DROP_CONSOLE=true
```

### 构建命令

```bash
# 完整构建
pnpm build

# 仅构建 Ant Design 版本
pnpm build:antd

# 分析打包体积
pnpm build -- --mode analyze
```

---

## 环境变量说明

### 核心变量

| 变量名 | 说明 | 开发环境 | 生产环境 |
|--------|------|----------|----------|
| `VITE_APP_TITLE` | 应用标题 | LzyGaokaoHelper | LzyGaokaoHelper |
| `VITE_NITRO_MOCK` | 是否启用 Mock | false | false |
| `VITE_API_URL` | API 地址 | (由代理处理) | http://www.lzygaokaohelper.com:8000/api |
| `VITE_USE_I18N` | 是否启用多语言 | true | true |
| `VITE_DEFAULT_LANG` | 默认语言 | zh-CN | zh-CN |

### 构建相关变量

| 变量名 | 说明 | 推荐值 |
|--------|------|--------|
| `VITE_BUILD_GZIP` | 启用 Gzip 压缩 | true |
| `VITE_DROP_CONSOLE` | 删除 console.log | true (生产) / false (开发) |
| `VITE_USE_CDN` | 启用 CDN 加速 | false |

---

## Vite 代理配置详解

### 为什么需要代理？

由于浏览器的同源策略限制，前端无法直接请求不同源的 API。通过 Vite 代理，可以将 API 请求转发到后端服务器，避免跨域问题。

### 代理规则

```typescript
proxy: {
  // 规则 1: Workflow 模块
  '/workflow': {
    changeOrigin: true,        // 修改请求头中的 Origin
    target: 'http://www.lzygaokaohelper.com:8000/workflow',  // 目标地址
    ws: true,                  // 支持 WebSocket
    // rewrite: (path) => path.replace(/^\/workflow/, '')  // 可选：重写路径
  },
  
  // 规则 2: AI Analysis 模块
  '/ai_analysis': {
    changeOrigin: true,
    target: 'http://www.lzygaokaohelper.com:8000/ai_analysis',
    ws: true,
  },
  
  // 规则 3: User Role 模块
  '/user_role': {
    changeOrigin: true,
    target: 'http://www.lzygaokaohelper.com:8000/user_role',
    ws: true,
  },
}
```

### 代理工作流程

```mermaid
graph LR
    A[浏览器] -->|请求 /workflow/students/| B[Vite 代理]
    B -->|转发 | C[Django 后端]
    C -->|响应 | B
    B -->|返回 | A
```

**示例**:
```
前端请求：http://www.lzygaokaohelper.com:5666/workflow/students/
代理转发：http://www.lzygaokaohelper.com:8000/workflow/students/
```

### 注意事项

1. **命名一致性**: 代理路径必须与 Django 后端模块命名一致（使用下划线）
   - ✅ `/ai_analysis` (正确)
   - ❌ `/ai-analysis` (错误)

2. **changeOrigin**: 必须设置为 `true`，否则可能被后端拒绝

3. **WebSocket 支持**: 如果需要实时通信，设置 `ws: true`

4. **路径重写**: 某些情况下需要使用 `rewrite` 选项去除前缀

---

## 本地 hosts 配置

### Windows 系统

编辑文件：`C:\Windows\System32\drivers\etc\hosts`

添加内容：
```
127.0.0.1    www.lzygaokaohelper.com
```

### macOS / Linux 系统

编辑文件：`/etc/hosts`

添加内容：
```
127.0.0.1    www.lzygaokaohelper.com
```

### 验证配置

```bash
# ping 测试
ping www.lzygaokaohelper.com

# 应该解析到 127.0.0.1
```

---

## 常见问题排查

### 问题 1: 无法访问开发服务器

**现象**: 浏览器访问 `http://www.lzygaokaohelper.com:5666` 失败

**排查步骤**:

1. 检查 hosts 配置是否正确
2. 确认端口 5666 未被占用
3. 检查防火墙设置

**解决方案**:

```bash
# 查看端口占用
netstat -ano | findstr :5666

# 如果端口被占用，可以：
# 1. 关闭占用端口的程序
# 或 2. 修改 vite.config.mts 中的 port
```

### 问题 2: API 请求跨域错误

**现象**: 控制台出现 CORS error

**排查步骤**:

1. 检查 Vite 代理配置是否正确
2. 确认后端 CORS 配置
3. 检查请求路径是否匹配代理规则

**后端 Django 配置**:

```python
# settings.py
INSTALLED_APPS += ['corsheaders']
MIDDLEWARE.insert(0, 'corsheaders.middleware.CorsMiddleware')

CORS_ALLOWED_ORIGINS = [
    "http://www.lzygaokaohelper.com:5666",
]

# 或者允许所有来源（仅限开发环境）
# CORS_ALLOW_ALL_ORIGINS = True
```

### 问题 3: 代理不生效

**现象**: 请求未转发到后端，直接返回 404

**排查步骤**:

1. 检查 `vite.config.mts` 中的 proxy 配置
2. 确认请求路径以代理前缀开头（如 `/workflow`）
3. 重启开发服务器

**调试方法**:

```typescript
// 在 vite.config.mts 中添加日志
proxy: {
  '/workflow': {
    target: 'http://www.lzygaokaohelper.com:8000/workflow',
    changeOrigin: true,
    ws: true,
    configure: (proxy, options) => {
      proxy.on('proxyReq', (proxyReq, req, res) => {
        console.log('Proxying:', req.method, req.url);
      });
    },
  },
}
```

### 问题 4: 环境变量不生效

**现象**: 修改 `.env` 文件后配置未更新

**解决方案**:

1. 完全停止开发服务器
2. 清理缓存
3. 重新启动

```bash
# 停止服务
Ctrl + C

# 清理 node_modules/.vite 缓存
rm -rf node_modules/.vite

# 重新启动
pnpm dev:antd
```

### 问题 5: TypeScript 报错"无法找到模块"

**现象**: IDE 提示找不到模块或类型错误

**解决方案**:

```bash
# 重新生成类型声明
pnpm typecheck

# 如果是 vite.config.mts 报错，确保配置为异步函数形式
export default defineConfig(async () => ({
  // ...
}));
```

---

## Docker 环境配置

### Dockerfile 配置

```dockerfile
FROM node:20-alpine AS builder

WORKDIR /app

# 安装 pnpm
RUN npm i -g corepack && corepack enable

# 复制依赖配置
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

# 安装依赖
RUN pnpm install --frozen-lockfile

# 复制源代码
COPY . .

# 生产构建
RUN pnpm build:antd

# Nginx 运行阶段
FROM nginx:alpine

# 复制构建产物
COPY --from=builder /app/apps/web-antd/dist /usr/share/nginx/html

# 复制 Nginx 配置
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
```

### docker-compose.yml

```yaml
version: '3.8'

services:
  frontend:
    build: .
    ports:
      - "80:80"
    depends_on:
      - backend
    environment:
      - API_URL=http://backend:8000

  backend:
    image: django:latest
    ports:
      - "8000:8000"
    # ... 后端配置
```

---

## 性能优化建议

### 开发环境

1. **使用 SSD 硬盘**: 提升依赖安装和构建速度
2. **增加 Node.js 内存**: `NODE_OPTIONS="--max-old-space-size=4096"`
3. **禁用不必要的插件**: 减少 IDE 资源占用

### 生产环境

1. **启用 Gzip 压缩**: 减少传输体积
2. **配置 CDN**: 加速静态资源加载
3. **代码分割**: 按需加载路由组件
4. **Tree Shaking**: 移除未使用代码

---

## 相关文档

- [README.zh-CN.md](./README.zh-CN.md) - 项目总览
- [QUICKSTART.md](./QUICKSTART.md) - 快速启动指南
- [README.DEV.md](./README.DEV.md) - 开发进度

---

**最后更新**: 2026-03-25

**维护者**: LzyGaokaoHelper Team
