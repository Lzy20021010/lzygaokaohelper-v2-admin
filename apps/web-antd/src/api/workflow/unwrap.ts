/**
 * Workflow 模块 API - 统一响应解包工具
 *
 * 背景：src/api/request.ts 的 requestClient 配置了 responseReturn: 'body'，
 * @vben/request 的 defaultResponseInterceptor 在该模式下直接返回整个响应体，
 * 不会按 codeField/dataField 解包。后端 workflow 模块所有视图均返回
 * { success: true, data: ..., count?: n, from_cache?: bool } 包装结构，
 * 因此各 api 函数需手动解包（与 student.ts 既定做法一致）。
 */

/**
 * 统一解包函数：从 { success, data } 包装响应中提取裸数据。
 * - 若响应对象含 data 字段，返回 response.data；
 * - 否则原样返回（兼容裸对象/数组响应）。
 */
export function unwrap<T>(response: any): T {
  if (response && typeof response === 'object' && 'data' in response) {
    return response.data as T;
  }
  return response as T;
}
