import type { RouteRecordRaw } from 'vue-router';

const routes: RouteRecordRaw[] = [
  {
    meta: {
      icon: 'lucide:brain',
      order: 20,
      title: '智能分析',
    },
    name: 'AIAnalysis',
    path: '/ai_analysis',
    children: [
      {
        name: 'DemandAnalysis',
        path: 'demand',
        component: () => import('#/views/ai_analysis/demand/index.vue'),
        meta: {
          icon: 'lucide:search',
          title: '需求量化分析',
          hideInMenu: true, // FE-W7：已并入工作台需求 Tab，仅隐藏菜单（path/component 不动，URL 直达仍可用）
        },
      },
      {
        name: 'AdmissionPrediction',
        path: 'prediction',
        component: () => import('#/views/ai_analysis/prediction/single.vue'),
        meta: {
          icon: 'lucide:target',
          title: '录取梯度预测',
          hideInMenu: true, // FE-W7：已并入工作台方案 Tab，仅隐藏菜单
        },
      },
      {
        name: 'BatchPrediction',
        path: 'batch-prediction',
        component: () => import('#/views/ai_analysis/prediction/batch.vue'),
        meta: {
          icon: 'lucide:layers',
          title: '批量梯度预测',
          // FE-W7 保留顶层入口：跨考生批量工具，无单一 studentId 上下文，工作台无法承载
        },
      },
      {
        name: 'PlanGeneration',
        path: 'plan-generation',
        component: () => import('#/views/ai_analysis/plan/generate.vue'),
        meta: {
          icon: 'lucide:magic-wand',
          title: '志愿方案生成',
          hideInMenu: true, // FE-W7：已并入工作台方案 Tab，仅隐藏菜单
        },
      },
      {
        name: 'PlanComparison',
        path: 'plan-comparison',
        component: () => import('#/views/ai_analysis/plan/compare.vue'),
        meta: {
          icon: 'lucide:git-compare',
          title: '方案对比',
          hideInMenu: true, // FE-W7：对比入口随工作台方案 Tab 演进，仅隐藏菜单
        },
      },
      {
        name: 'ReportGeneration',
        path: 'report/:planId',
        component: () => import('#/views/ai_analysis/report/view.vue'),
        meta: {
          icon: 'lucide:file-check',
          title: 'AIGC 报告',
          hideInMenu: true, // 从方案详情页跳转，不显示在菜单
          activePath: '/ai_analysis/plan-generation', // 高亮"志愿方案生成"菜单路径
        },
      },
      {
        name: 'AnalysisRecords',
        path: 'records',
        component: () => import('#/views/ai_analysis/records/history.vue'),
        meta: {
          icon: 'lucide:history',
          title: '分析记录',
          // FE-W7 保留顶层入口：跨考生分析记录，无单一 studentId 上下文，必须留独立入口
        },
      },
    ],
  },
];

export default routes;
