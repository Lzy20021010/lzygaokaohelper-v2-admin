import type { RouteRecordRaw } from 'vue-router';

const routes: RouteRecordRaw[] = [
  {
    meta: {
      icon: 'lucide:briefcase',
      order: 10,
      title: '业务管理',
    },
    name: 'Workflow',
    path: '/workflow',
    children: [
      {
        meta: {
          icon: 'lucide:users',
          title: '考生管理',
        },
        name: 'StudentManagement',
        path: 'students',
        component: () => import('#/views/workflow/student/list.vue'),
      },
      {
        meta: {
          hideInMenu: true,          // FE-W9：菜单撤下，路由保留（旧链接可直达并重定向）
          icon: 'lucide:clipboard-list',
          order: 15,
          title: '填报工作台',
        },
        name: 'PlanWorkbench',
        path: 'plan-workbench',
        // FE-W7：旧填报工作台重定向到考生列表（新工作台需 studentId，重定向时拿不到）；
        // 页面文件 views/workflow/plan-workbench/index.vue 保留未删，去向待 Lzy 最终确认。
        redirect: '/workflow/students',
      },
      {
        meta: {
          icon: 'lucide:sliders-horizontal',
          order: 20,
          title: '考情参数审定',
        },
        name: 'ExamYearParamReview',
        path: 'exam-params',
        component: () => import('#/views/workflow/exam-param/list.vue'),
      },
      {
        name: 'StudentCreate',
        path: 'students/create',
        component: () => import('#/views/workflow/student/form.vue'),
        meta: {
          icon: 'lucide:user-plus',
          title: '创建考生',
          hideInMenu: true,
          activePath: '/workflow/students', // 高亮"考生管理"菜单路径
        },
      },
      {
        name: 'StudentDetail',
        path: 'students/:id/detail',
        component: () => import('#/views/workflow/student/detail.vue'),
        meta: {
          icon: 'lucide:user',
          title: '考生详情',
          hideInMenu: true,
          activePath: '/workflow/students', // 高亮"考生管理"菜单路径
        },
      },
      {
        name: 'StudentEdit',
        path: 'students/:id/edit',
        component: () => import('#/views/workflow/student/form.vue'),
        meta: {
          icon: 'lucide:edit',
          title: '编辑考生',
          hideInMenu: true,
          activePath: '/workflow/students', // 高亮"考生管理"菜单路径
        },
      },
      {
        name: 'StudentProfile',
        path: 'students/:id/profile',
        component: () => import('#/views/workflow/student/profile.vue'),
        meta: {
          icon: 'lucide:file-text',
          title: '档案管理',
          hideInMenu: true,
          activePath: '/workflow/students', // 高亮"考生管理"菜单路径
        },
      },
      {
        name: 'StudentWorkbench',
        path: 'students/:studentId/workbench',
        component: () => import('#/views/workflow/student/workbench/index.vue'),
        meta: {
          icon: 'lucide:layout-dashboard',
          title: '考生工作台',
          hideInMenu: true,
          activePath: '/workflow/students', // 高亮"考生管理"菜单路径
        },
      },
      // ===== FE-A1（QA-1 方案 B）：考生中心化路由 =====
      // 订单/进度/方案 6 条业务路由全部平级挂在 /workflow 的 children 下，
      // 不再使用「父路由带 component + children」形式（消除 P-5：父组件模板
      // 无 <router-view /> 导致 :id/detail 子路由渲染不出来）。
      // 参数名固定 studentId / orderId / planId，与后端 /students/{student_pk}/... 对齐（消除 P-2）。
      {
        name: 'StudentOrders',
        path: 'students/:studentId/orders',
        component: () => import('#/views/workflow/order/list.vue'),
        meta: {
          icon: 'lucide:shopping-cart',
          title: '订单管理',
          hideInMenu: true,
          activePath: '/workflow/students', // 高亮"考生管理"菜单路径
        },
      },
      {
        name: 'StudentOrderDetail',
        path: 'students/:studentId/orders/:orderId/detail',
        component: () => import('#/views/workflow/order/detail.vue'),
        meta: {
          icon: 'lucide:receipt',
          title: '订单详情',
          hideInMenu: true,
          activePath: '/workflow/students', // 高亮"考生管理"菜单路径
        },
      },
      {
        name: 'StudentProgress',
        path: 'students/:studentId/progress',
        component: () => import('#/views/workflow/progress/track.vue'),
        meta: {
          icon: 'lucide:trending-up',
          title: '服务进度',
          hideInMenu: true,
          activePath: '/workflow/students', // 高亮"考生管理"菜单路径
        },
      },
      {
        name: 'StudentPlans',
        path: 'students/:studentId/plans',
        component: () => import('#/views/workflow/plan/list.vue'),
        meta: {
          icon: 'lucide:file-check',
          title: '志愿方案',
          hideInMenu: true,
          activePath: '/workflow/students', // 高亮"考生管理"菜单路径
        },
      },
      {
        name: 'StudentPlanDetail',
        path: 'students/:studentId/plans/:planId/detail',
        component: () => import('#/views/workflow/plan/detail.vue'),
        meta: {
          icon: 'lucide:file-spreadsheet',
          title: '方案详情',
          hideInMenu: true,
          activePath: '/workflow/students', // 高亮"考生管理"菜单路径
        },
      },
      {
        name: 'StudentPlanExport',
        path: 'students/:studentId/plans/:planId/export',
        component: () => import('#/views/workflow/plan/export.vue'),
        meta: {
          icon: 'lucide:download',
          title: '方案导出',
          hideInMenu: true,
          activePath: '/workflow/students', // 高亮"考生管理"菜单路径
        },
      },
    ],
  },
];

export default routes;
