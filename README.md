# 🎓 LzyGaokaoHelper-admin - 高考志愿辅助系统管理后台

> 基于 Vue Vben Admin 5.0 + Ant Design Vue 构建的高考志愿智能辅助系统

[![Vue](https://img.shields.io/badge/Vue-3.x-green.svg)](https://vuejs.org/)
[![Vite](https://img.shields.io/badge/Vite-5.x-purple.svg)](https://vitejs.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue.svg)](https://www.typescriptlang.org/)
[![Ant Design Vue](https://img.shields.io/badge/Ant%20Design%20Vue-4.x-blue.svg)](https://antdv.com/)

---

## 📖 项目简介

**LzyGaokaoHelper-admin** 是一个专为高考志愿填报设计的智能辅助系统管理后台，提供从考生管理、订单跟踪到 AI 智能分析的全流程解决方案。

### ✨ 核心特性

#### 🔵 Workflow 模块（机构工作流）
- **考生列表**: 完整的考生信息 CRUD，支持多维度搜索过滤
- **考生详情**: 学生基本信息展示（档案管理、订单、进度等功能的入口）
  - **档案管理**: JSON 结构化档案，支持原始需求和偏好设置 ⚠️ 二级菜单
  - **订单管理**: 订单与支付记录管理，自动计算支付状态 ⚠️ 二级菜单
  - **服务进度**: 时间轴展示服务进度，7 种状态流转跟踪 ⚠️ 二级菜单
  - **志愿方案**: 方案创建、版本管理、多格式导出 ⚠️ 二级菜单
- **方案导出**: Excel/PDF/Word 多格式支持 ⚠️ 二级菜单

#### 🟣 AI Analysis 模块（智能分析）
- **需求量化**: AI 文本分析，自动提取考生偏好
- **录取预测**: 单专业/批量预测，冲稳保梯度分析
- **方案生成**: 基于风险偏好的智能志愿方案生成
- **AIGC 报告**: 自动生成解读、建议、话术报告 ⚠️ 隐藏路由
- **分析记录**: 完整的分析记录追踪

> ⚠️ **二级菜单说明**: 标记为"二级菜单"的功能不会在侧边栏独立显示，需要进入具体考生的详情页后，通过页内标签或按钮访问。
