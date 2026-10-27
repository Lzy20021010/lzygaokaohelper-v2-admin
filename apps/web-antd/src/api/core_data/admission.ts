import { requestClient } from '#/api/request';

export interface AdmissionCode {
  id: number;
  project_code: string;
  project_name: string;
  university_id: number;
}

export interface AdmissionMajor {
  id: number;
  major_code: null | string;
  major_name: null | string;
  major_id: number;
  major_direction: null | string;
  target_region: null | string;
  candidate_type: string;
  candidate_type_display: string;
}

// 🔴 本接口返回【裸数组】，无 success 包装
export async function getAdmissionCodes(params: {
  admission_year: number | string;
  exam_type: string;
}): Promise<AdmissionCode[]> {
  return requestClient.get<AdmissionCode[]>('/core_data/api/admission-codes/', {
    params,
  });
}

// 🔴 本接口返回 { success, count, data }，须取 .data
export async function getAdmissionMajors(params: {
  admission_code_id: number;
  limit?: number;
  search?: string;
}): Promise<AdmissionMajor[]> {
  const res = await requestClient.get<any>(
    '/core_data/api/admission-majors/',
    { params },
  );
  return Array.isArray(res?.data) ? res.data : [];
}