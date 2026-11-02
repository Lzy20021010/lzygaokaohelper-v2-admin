import { defineOverridesPreferences } from '@vben/preferences';

/**
 * @description 项目配置文件
 * 只需要覆盖项目中的一部分配置，不需要的配置不用覆盖，会自动使用默认配置
 * !!! 更改配置后请清空缓存，否则可能不生效
 */
export const overridesPreferences = defineOverridesPreferences({
  app: {
    name: import.meta.env.VITE_APP_TITLE,
    layout: 'header-sidebar-nav',
    enableCheckUpdates: false,
    enablePreferences: false,
    defaultHomePath: '/workspace',
  },
  breadcrumb: {
    showHome: true,
  },
  copyright: {
    companyName: 'Lzy20021010',
    companySiteLink: 'https://www.lzy20021010.com',
    date: '2026',
    enable: true,
  },
  footer: {
    enable: true,
  },
  logo: {
    enable: true,
    fit: 'contain',
    source: '/logo.png',
  },
  sidebar: {
    collapsed: false,
    expandOnHover: true,
  },
  tabbar: {
    enable: false,
  },
  theme: {
    mode: 'light',
    radius: '0.25',
  },
  widget: {
    globalSearch: false,
    languageToggle: false,
    notification: false,
    themeToggle: false,
    timezone: false,
  },
});
