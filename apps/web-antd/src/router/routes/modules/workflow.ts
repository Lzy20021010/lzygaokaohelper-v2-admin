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
        meta: {
          icon: 'lucide:shopping-cart',
          title: '订单管理',
        },
        name: 'OrderManagement',
        path: 'orders',
        component: () => import('#/views/workflow/order/list.vue'),
        children: [
          {
            name: 'OrderDetail',
            path: ':id/detail',
            component: () => import('#/views/workflow/order/detail.vue'),
            meta: {
              icon: 'lucide:receipt',
              title: '订单详情',
              hideInMenu: true,
              activePath: '/workflow/orders', // 高亮"订单管理"菜单路径
            },
          },
        ],
      },
      {
        meta: {
          icon: 'lucide:trending-up',
          title: '服务进度',
        },
        name: 'ProgressTracking',
        path: 'progress',
        component: () => import('#/views/workflow/progress/track.vue'),
      },
      {
        meta: {
          icon: 'lucide:file-check',
          title: '志愿方案',
        },
        name: 'VolunteerPlan',
        path: 'plans',
        component: () => import('#/views/workflow/plan/list.vue'),
        children: [
          {
            name: 'PlanDetail',
            path: ':id/detail',
            component: () => import('#/views/workflow/plan/detail.vue'),
            meta: {
              icon: 'lucide:file-spreadsheet',
              title: '方案详情',
              hideInMenu: true,
              activePath: '/workflow/plans', // 高亮"志愿方案"菜单路径
            },
          },
          {
            name: 'PlanExport',
            path: ':id/export',
            component: () => import('#/views/workflow/plan/export.vue'),
            meta: {
              icon: 'lucide:download',
              title: '方案导出',
              hideInMenu: true,
              activePath: '/workflow/plans', // 高亮"志愿方案"菜单路径
            },
          },
        ],
      },
    ],
  },
];

export default routes;
