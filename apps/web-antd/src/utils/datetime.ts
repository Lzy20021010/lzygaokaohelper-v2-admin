/**
 * 日期时间格式化（单一真源）
 * 🔴 后端时间字段（analysis_time / generated_at / created_at …）均为 Python
 *    isoformat，形如 `2026-10-27T16:51:48.502884`（无时区标记）。
 *    直接插值会在页面上暴露原始 ISO 串，必须统一经本函数格式化。
 */

/** 格式化为 `YYYY-MM-DD HH:mm`；null / 空串 / 解析失败 → `—` */
export function formatTime(value?: null | string): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(
    d.getDate(),
  )} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}