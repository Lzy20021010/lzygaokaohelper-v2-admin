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
        },
      },
      {
        name: 'AdmissionPrediction',
        path: 'prediction',
        component: () => import('#/views/ai_analysis/prediction/single.vue'),
        meta: {
          icon: 'lucide:target',
          title: '录取概率预测',
        },
      },
      {
        name: 'BatchPrediction',
        path: 'batch-prediction',
        component: () => import('#/views/ai_analysis/prediction/batch.vue'),
        meta: {
          icon: 'lucide:layers',
          title: '批量预测（冲稳保）',
        },
      },
      {
        name: 'PlanGeneration',
        path: 'plan-generation',
        component: () => import('#/views/ai_analysis/plan/generate.vue'),
        meta: {
          icon: 'lucide:magic-wand',
          title: '志愿方案生成',
        },
      },
      {
        name: 'PlanComparison',
        path: 'plan-comparison',
        component: () => import('#/views/ai_analysis/plan/compare.vue'),
        meta: {
          icon: 'lucide:git-compare',
          title: '方案对比',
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
        },
      },
    ],
  },
];

export default routes;
