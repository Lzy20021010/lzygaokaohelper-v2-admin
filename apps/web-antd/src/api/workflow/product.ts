/**
 * Workflow 模块 API - 服务产品（产品管理立项 2026-11-16）
 *
 * 字段契约与后端 workflow/serializers/ProductSerializers.py 对齐。
 * 后端响应为 { success, data, count? } 包装，统一经 unwrap 解包为裸数据。
 * 权限：与订单同域，仅 SA/IA/超管（CS 调用返回 403）。
 *
 * 🔴 省份一律用两位缩写（FJ／JS）：库里存代码，中文只用于界面展示（后端给
 *    `provinces_display`）。前端**不得**自建中文映射表，也不要把中文回传后端。
 */
import { requestClient } from '#/api/request';

import { unwrap } from './unwrap';

/** 适用考试类型：GK=普通高考，VE=高职分类考试（产品至少选一个，无「不限」） */
export type ProductExamType = 'GK' | 'VE';

/** 服务省份代码（入库值）：FJ=福建，JS=江苏 */
export type ProductProvinceCode = 'FJ' | 'JS';

/** 分档定价：省份与考试类型都必须有具体值，且覆盖 服务省份 × 适用考试类型 的全部组合 */
export interface ProductPriceRule {
  province: ProductProvinceCode;
  exam_type: ProductExamType;
  /** DecimalField 序列化为字符串 */
  price: string;
}

/** 服务产品（对应后端 ServiceProductSerializer） */
export interface ServiceProduct {
  id: number;
  /** 产品名称（同一年度内唯一；不同年度允许重名） */
  name: string;
  /** 有效招生年份（必填，单一年度，如 2027）；界面由列表顶部年份筛选决定，只读 */
  valid_year: number;
  /** 有效接单开始时间（YYYY-MM-DD，含首尾）；须落在该年度及其前一年之内 */
  order_start_date: string;
  /** 有效接单结束时间（YYYY-MM-DD，含首尾）；须落在该年度及其前一年之内 */
  order_end_date: string;
  /** 服务内容（HTML，富文本录入） */
  service_content: string;
  /** 服务省份代码，多选，非空 */
  provinces: ProductProvinceCode[];
  /** 服务省份中文名（后端只读反射，界面展示用它） */
  provinces_display?: string[];
  /** 适用考试类型（多选，非空，无「不限」） */
  exam_types: ProductExamType[];
  /** 适用考试类型中文名（只读反射，界面展示用它） */
  exam_types_display?: string[];
  /** 分档定价（省份 × 考试类型） */
  price_rules: ProductPriceRule[];
  /** 带 province／exam_type 查询时后端解析出的实际定价；产品管理页不带参数 ⇒ null */
  final_price?: null | string;
  /** 是否支持同一考生重复开单 */
  allow_repeat: boolean;
  /** 启用状态；停用不删除 */
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface ProductQuery {
  province?: string;
  exam_type?: string;
  /** 新建订单传考生招生年份，只回该年度的产品 */
  admission_year?: number;
  /** 新建订单传考生接单时间，只回处于有效接单区间内的产品 */
  order_date?: string;
  include_inactive?: boolean;
  keyword?: string;
}

/** 服务产品列表 */
export async function getProducts(params?: ProductQuery) {
  const response = await requestClient.get<any>('/workflow/api/products/', {
    params,
  });
  return unwrap<ServiceProduct[]>(response);
}

/** 产品详情 */
export async function getProduct(productId: number) {
  const response = await requestClient.get<any>(
    `/workflow/api/products/${productId}/`,
  );
  return unwrap<ServiceProduct>(response);
}

/** 新建产品 */
export async function createProduct(data: Partial<ServiceProduct>) {
  const response = await requestClient.post<any>(
    '/workflow/api/products/',
    data,
  );
  return unwrap<ServiceProduct>(response);
}

/** 更新产品（局部更新，含启用/停用） */
export async function updateProduct(
  productId: number,
  data: Partial<ServiceProduct>,
) {
  const response = await requestClient.patch<any>(
    `/workflow/api/products/${productId}/`,
    data,
  );
  return unwrap<ServiceProduct>(response);
}

/** 删除产品（后端对已有订单的产品返回 400，引导改为停用） */
export async function deleteProduct(productId: number) {
  const response = await requestClient.delete<any>(
    `/workflow/api/products/${productId}/`,
  );
  return unwrap<null>(response);
}
