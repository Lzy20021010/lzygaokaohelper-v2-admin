/**
 * core_data 偏好录入选项（UAT-R3[一4]）：专业名 + 省份 + 省→市映射
 * GET /core_data/api/preference-options/；响应 {success,data} 壳 ⇒ unwrap()
 */
import { requestClient } from '#/api/request';

import { unwrap } from '#/api/workflow/unwrap';

export interface MajorSubNode {
  majors: string[];
  name: string;
}

export interface MajorTreeNode {
  name: string;
  subs: MajorSubNode[];
}

export interface PreferenceOptions {
  majors: string[];
  major_tree: MajorTreeNode[];
  provinces: string[];
  cities_by_province: Record<string, string[]>;
}

const EMPTY: PreferenceOptions = { majors: [], major_tree: [], provinces: [], cities_by_province: {} };

export async function getPreferenceOptions(): Promise<PreferenceOptions> {
  const response = await requestClient.get<any>('/core_data/api/preference-options/');
  return unwrap<PreferenceOptions>(response) ?? EMPTY;
}