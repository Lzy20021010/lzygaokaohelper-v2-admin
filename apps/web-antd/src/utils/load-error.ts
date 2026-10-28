/**
 * B 方案：把请求异常转成一句**页面内持久展示**的可读说明。
 * 不弹 toast —— 全局 errorMessageResponseInterceptor 已经弹过一次，此处只做留痕。
 * 依赖 request.ts 盖在响应体上的 __httpStatus（W-6）。
 */
export function describeLoadError(e: any, what: string): string {
  const status: number | undefined = e?.__httpStatus;
  if (status === 403) return `${what}：无权访问`;
  const detail = String(e?.message ?? e?.detail ?? '')
    .trim()
    .slice(0, 60);
  const head = status ? `${what}加载失败（${status}）` : `${what}加载失败`;
  return detail ? `${head}：${detail}` : head;
}