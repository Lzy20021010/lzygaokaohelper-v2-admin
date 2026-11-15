<script setup lang="ts">
/**
 * 录取结果录入弹窗。
 * 七段进度中只有「录取」需要人工录入，其余六段全部由业务数据派生。
 * 可从该考生已填志愿中选一条带出院校／专业，减少手打；带出后仍可自由改。
 * 写入走 patchStudent（PATCH /workflow/api/students/{id}/），不新增写接口。
 */
import type { Plan } from '#/api/workflow/plan';
import type { Student } from '#/api/workflow/student';

import { computed, reactive } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Input as AInput, Select as ASelect, message } from 'ant-design-vue';

import { patchStudent } from '#/api/workflow/student';

defineOptions({
  name: 'AdmissionModal',
});

interface OpenPayload {
  onSaved?: () => Promise<void> | void;
  plans?: Plan[];
  progress?: null | Student;
  studentId?: number;
}

const studentId = reactive({ value: 0 });
const plans = reactive<Plan[]>([]);
let onSaved: (() => Promise<void> | void) | null = null;

const form = reactive({
  final_admission_major_name: '',
  final_admission_school: '',
});

/** 已填志愿平铺：取每份方案 content.optimal_plan 的行，带 seq 便于辨识 */
const volunteerOptions = computed(() => {
  const out: { label: string; value: string }[] = [];
  const seen = new Set<string>();
  for (const plan of plans) {
    for (const row of (plan?.content?.optimal_plan ?? []) as any[]) {
      const school = String(row?.university_name ?? '').trim();
      const major = String(row?.major_name ?? '').trim();
      if (!school && !major) continue;
      const value = `${school}||${major}`;
      if (seen.has(value)) continue;
      seen.add(value);
      const seq = row?.seq == null ? '' : `第 ${row.seq} 志愿 · `;
      out.push({ label: `${seq}${school} · ${major}`, value });
    }
  }
  return out;
});

const [Modal, modalApi] = useVbenModal({
  cancelText: '取消',
  async onConfirm() {
    modalApi.setState({ confirmLoading: true });
    try {
      await patchStudent(studentId.value, {
        final_admission_major_name: form.final_admission_major_name.trim(),
        final_admission_school: form.final_admission_school.trim(),
      });
      message.success('录取结果已保存');
      await onSaved?.();
      modalApi.close();
    } catch {
      // 失败提示由全局拦截器统一弹出，保留弹窗数据便于重试
    } finally {
      modalApi.setState({ confirmLoading: false });
    }
  },
  onCancel() {
    modalApi.close();
  },
  onOpenChange(isOpen: boolean) {
    if (!isOpen) return;
    const data = modalApi.getData<OpenPayload>();
    studentId.value = Number(data?.studentId ?? 0);
    plans.length = 0;
    plans.push(...(Array.isArray(data?.plans) ? data.plans : []));
    onSaved = data?.onSaved ?? null;
    form.final_admission_school = data?.progress?.final_admission_school ?? '';
    form.final_admission_major_name =
      data?.progress?.final_admission_major_name ?? '';
    modalApi.setState({ title: '录入录取结果' });
  },
});

function applyVolunteer(value: any) {
  const raw = String(value ?? '');
  const idx = raw.indexOf('||');
  if (idx < 0) return;
  form.final_admission_school = raw.slice(0, idx);
  form.final_admission_major_name = raw.slice(idx + 2);
}
</script>

<template>
  <Modal>
    <div class="mt-4 space-y-4">
      <div>
        <div class="mb-1 font-medium">从已填志愿带出</div>
        <ASelect
          :options="volunteerOptions"
          allow-clear
          placeholder="可选，选中后自动填入下方两项"
          show-search
          style="width: 100%"
          :value="undefined"
          @change="applyVolunteer"
        />
      </div>
      <div>
        <div class="mb-1 font-medium">最终录取院校</div>
        <AInput
          v-model:value="form.final_admission_school"
          :maxlength="100"
          placeholder="以录取通知书为准"
        />
      </div>
      <div>
        <div class="mb-1 font-medium">最终录取专业</div>
        <AInput
          v-model:value="form.final_admission_major_name"
          :maxlength="100"
          placeholder="以录取通知书为准"
        />
      </div>
    </div>
  </Modal>
</template>
