/**
 * 服务进度状态枚举（FE-4 页面与 B2 弹窗子组件共用）
 * 字面值与后端 `workflow/models/ServiceProgressModel.py` 的 status choices 逐字一致。
 * 说明：本批把原先内联在 `progress/track.vue` 的常量抽出，避免弹窗抽离后同一枚举双份维护。
 */
import type { ProgressStatus } from '#/api/workflow/progress';

export const STATUS_SEQUENCE: ProgressStatus[] = [
  'IN',
  'PA',
  'AN',
  'DR',
  'FI',
  'CO',
  'AR',
];

export const STATUS_LABELS: Record<ProgressStatus, string> = {
  AN: '分析中',
  AR: '已归档',
  CO: '已完成',
  DR: '方案初稿',
  FI: '方案终稿',
  IN: '待咨询',
  PA: '已付费',
};

export const STATUS_OPTIONS = STATUS_SEQUENCE.map((value) => ({
  label: STATUS_LABELS[value],
  value,
}));
