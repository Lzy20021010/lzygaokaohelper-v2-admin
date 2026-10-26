/**
 * AI Analysis 模块 API - 统一解包工具（M4-FE-1 自建，禁跨模块 import workflow 的 unwrap）
 * 背景：后端 ai_analysis 全部返回 { success: True, data: ... } 包装，而 request 层
 *       responseReturn:'body' 不会自动解包 ⇒ 每个 api 函数手动解包。
 * 只导出两个函数：unwrap / unwrapPage。
 */
/** 取响应对象的 .data；无 data 键时原样返回（兼容裸响应）。对 null/undefined/非对象安全。 */
export function unwrap<T>(response: any): T {
  if (response && typeof response === 'object' && 'data' in response) {
    return response.data as T;
  }
  return response as T;
}

/**
 * DRF 分页壳（{ count, next, previous, results }）套 { success, data } 的三层结构：
 *   { count, results: { success, data: [...] } }
 * total 取自 count（缺失则 0），rows 取自 results?.data ?? []。对空响安全。
 */
export function unwrapPage<T>(response: any): { total: number; rows: T[] } {
  if (!response || typeof response !== 'object') {
    return { total: 0, rows: [] };
  }
  const rows: T[] = response.results?.data ?? [];
  return { total: response.count ?? 0, rows };
}