<script lang="ts" setup>
import type { BreadcrumbStyleType } from '@vben/types';

import type { IBreadcrumb } from '@vben-core/shadcn-ui';

import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { $t } from '@vben/locales';

import { VbenBreadcrumbView } from '@vben-core/shadcn-ui';

interface Props {
  hideWhenOnlyOne?: boolean;
  showHome?: boolean;
  showIcon?: boolean;
  type?: BreadcrumbStyleType;
}

const props = withDefaults(defineProps<Props>(), {
  showHome: false,
  showIcon: false,
  type: 'normal',
});

const route = useRoute();
const router = useRouter();

const breadcrumbs = computed((): IBreadcrumb[] => {
  const matched = route.matched;
  const resultBreadcrumb: IBreadcrumb[] = [];

  for (let i = 0; i < matched.length; i++) {
    const match = matched[i];
    if (!match) continue;

    const { meta, path, children } = match;
    const { hideInBreadcrumb, icon, name, title, activePath } = meta || {};

    // 跳过在面包屑中隐藏的路由
    if (hideInBreadcrumb || !path) {
      continue;
    }

    // 处理最后一级路由（当前页面）
    const isLast = i === matched.length - 1;

    // 如果是最后一级且设置了 activePath，显示三级导航
    if (isLast && activePath) {
      const parentMatch = findRouteByPath(router.getRoutes(), activePath);
      if (parentMatch) {
        const parentMeta = parentMatch.meta || {};
        const hasValidChildren = Boolean(
          parentMatch.children && parentMatch.children.length > 0,
        );

        let parentTargetPath = parentMatch.path;
        // 如果父级有有效子路由，跳转到第一个子页面
        if (hasValidChildren) {
          const firstChildPath = getFirstValidChildPath(
            parentMatch.children,
            parentMatch.path,
          );
          if (firstChildPath) {
            parentTargetPath = firstChildPath;
          }
        }

        // 添加直接父级面包屑（第二级）- 可点击
        resultBreadcrumb.push({
          icon: parentMeta.icon,
          path: parentTargetPath,
          title: parentMeta.title
            ? $t((parentMeta.title || parentMeta.name) as string)
            : '',
        });
      }

      // 添加当前页面（第三级）- 可点击跳转到列表页
      resultBreadcrumb.push({
        icon,
        path: activePath,
        title: title ? $t((title || name) as string) : '',
      });
    } else {
      // 非最后一级或没有 activePath，按正常逻辑处理
      let targetPath = path;

      // 如果不是最后一级且有有效的子路由，跳转到第一个有效子页面
      const hasValidChildren = Boolean(children && children.length > 0);
      if (hasValidChildren && !isLast) {
        const firstChildPath = getFirstValidChildPath(children, path);
        if (firstChildPath) {
          targetPath = firstChildPath;
        }
      }

      // 添加当前层级的面包屑
      resultBreadcrumb.push({
        icon,
        path: targetPath,
        title: title ? $t((title || name) as string) : '',
      });
    }
  }

  // 如果是三级导航，将第一级的 path 设为空字符串（不可点击）
  if (resultBreadcrumb.length >= 3) {
    const firstItem = resultBreadcrumb[0];
    // 检查第一级和第二级是否指向同一个页面
    const secondItem = resultBreadcrumb[1];
    if (firstItem && secondItem && firstItem.path === secondItem.path) {
      // 如果相同，将第一级设为不可点击（移除 path）
      firstItem.path = undefined;
    }
  }

  if (props.showHome) {
    resultBreadcrumb.unshift({
      icon: 'mdi:home-outline',
      isHome: true,
      path: '/',
    });
  }
  if (props.hideWhenOnlyOne && resultBreadcrumb.length === 1) {
    return [];
  }

  return resultBreadcrumb;
});

// 从完整路由表中查找指定路径的路由
function findRouteByPath(routes: any[], targetPath: string): any | null {
  for (const route of routes) {
    if (!route) continue;
    if (route.path === targetPath) {
      return route;
    }
    // 递归查找子路由
    if (route.children && route.children.length > 0) {
      const found = findRouteByPath(route.children, targetPath);
      if (found) {
        return found;
      }
    }
  }
  return null;
}

// 递归查找第一个有效的子路由路径
function getFirstValidChildPath(
  children: any[],
  parentPath: string,
): string | undefined {
  for (const child of children) {
    // 跳过在菜单和面包屑中隐藏的路由
    if (child.meta?.hideInMenu || child.meta?.hideInBreadcrumb) {
      continue;
    }
    // 如果有组件，说明是有效页面
    if (child.component) {
      return child.path.startsWith('/')
        ? child.path
        : `${parentPath}/${child.path}`;
    }
    // 如果是嵌套的子路由，继续递归查找
    if (child.children && child.children.length > 0) {
      const childPath = child.path.startsWith('/')
        ? child.path
        : `${parentPath}/${child.path}`;
      const nestedPath = getFirstValidChildPath(child.children, childPath);
      if (nestedPath) {
        return nestedPath;
      }
    }
  }
  return undefined;
}

function handleSelect(path: string) {
  if (path) {
    router.push(path);
  }
}
</script>
<template>
  <VbenBreadcrumbView
    :breadcrumbs="breadcrumbs"
    :show-icon="showIcon"
    :style-type="type"
    class="ml-2"
    @select="handleSelect"
  />
</template>
