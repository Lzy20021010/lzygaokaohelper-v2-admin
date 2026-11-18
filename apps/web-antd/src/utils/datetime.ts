/**
 * 日期时间格式化（单一真源）
 * 🔴 后端时间字段有两种形态：DRF 序列化器出口为 `2026-11-17T22:21:16+08:00`（带 Asia/Shanghai 偏移）；
 *    模型层手写的 `str(datetime)` 原先为 `2026-11-17 14:21:16+00:00`（UTC，已统一为 localtime）。
 *    本函数用 Date 解析，两种都能正确换算到本地。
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

/** 本地日期 `YYYY-MM-DD`。禁用 `new Date().toISOString()` —— 那是 UTC，东八区 00:00–08:00 会差一天。 */
export function todayLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 本地时间 `YYYY-MM-DD HH:mm`（同口径）。 */
export function nowLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}
