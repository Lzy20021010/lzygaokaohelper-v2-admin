import { requestClient } from '#/api/request';

export interface DashboardStudent {
  id: number;
  name: string | null;
  exam_type: 'GK' | 'VE';
  stages: Array<{ key: string; label: string; done: boolean }>;
  next_label: string | null;
}
export interface DashboardSummary {
  available: boolean;
  metrics: { student_count: number; follow_up_count: number; final_plan_count: number };
  stage_overview: Array<{ key: string; label: string; count: number }>;
  students: DashboardStudent[];
  revenue: null | {
    order_count: number; paid_order_count: number;
    income_count: number; refund_count: number;
  };
  admissions: Array<{ student_id: number; student_name: string | null; school: string; major: string }>;
  recent_plans: Array<{
    id: number; student_id: number; student_name: string | null;
    type: string; is_final: boolean; exported: boolean; updated_at: string | null;
  }>;
}
export function getDashboardSummary(): Promise<DashboardSummary> {
  return requestClient.get<DashboardSummary>('/workflow/api/dashboard/summary/');
}
