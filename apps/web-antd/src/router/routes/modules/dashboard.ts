import type { RouteRecordRaw } from 'vue-router';

import { $t } from '#/locales';
// TODO 菜单优化及相关页面实际内容填充
const routes: RouteRecordRaw[] = [
  {
    name: 'Dashboard',
    path: '/dashboard',
    component: () => import('#/views/dashboard/index.vue'),
    meta: {
      icon: 'lucide:layout-dashboard',
      order: -1,
      title: $t('page.dashboard.title'),
    },
  },
];

export default routes;
