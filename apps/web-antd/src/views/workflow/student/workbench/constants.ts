/**
 * W14-2：候选池与志愿表共用常量。
 * 学费高亮阈值（元/年）：公办 ≥ 8000、非公办 ≥ 20000 视为高价。
 * 🔴 两个表格必须引用同一份常量，禁止在组件内各写一遍数字。
 */
export const TUITION_ALERT = {
  privateMax: 20000,
  publicMax: 8000,
} as const;

/** 学费原文可能是「9000」「¥9,000」「待定」「免费」等文本，非数值一律不高亮 */
export function isHighTuition(
  tuition: null | string | undefined,
  schoolNature: null | string | undefined,
): boolean {
  const fee = Number(String(tuition ?? '').replace(/[^\d.]/g, ''));
  if (!Number.isFinite(fee) || fee <= 0) return false;
  const limit = schoolNature === 'PU' ? TUITION_ALERT.publicMax : TUITION_ALERT.privateMax;
  return fee >= limit;
}
