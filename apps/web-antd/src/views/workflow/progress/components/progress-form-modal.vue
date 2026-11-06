<script setup lang="ts">
/**
 * FE-4 · 创建 / 更新服务进度弹窗（B2 自 `progress/track.vue` 抽离，逻辑与文案逐字搬运）
 * 打开方：`api.setData({ mode, studentId, status, nextStep, onSaved }).open()`
 * 不变项（与 FE-4 验收口径一致）：
 *  - 创建走 **POST**（仅首次），更新一律 **PUT**（POST 重复会 400「进度记录已存在」）；
 *  - HITL 二次确认文案逐字保留（含「状态变更会自动追加历史记录」提示的条件分支）；
 *  - 失败（含 403 权限不足）由全局拦截器提示，保留弹窗数据便于重试。
 */
import type { ProgressStatus, StudentProgress } from '#/api/workflow/progress';

import { reactive, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import {
  Select as ASelect,
  Textarea as ATextarea,
  message,
} from 'ant-design-vue';

import {
  saveStudentProgress,
  updateStudentProgress,
} from '#/api/workflow/progress';

import HitlConfirmModal from '../../components/hitl-confirm-modal.vue';
import { STATUS_LABELS, STATUS_OPTIONS } from '../status';

defineOptions({
  name: 'ProgressFormModal',
});

interface OpenPayload {
  mode?: 'create' | 'update';
  nextStep?: string;
  onSaved?: () => Promise<void> | void;
  status?: ProgressStatus;
  studentId?: number;
}

const mode = ref<'create' | 'update'>('update');
const studentId = ref<number>(0);
const onSaved = ref<(() => Promise<void> | void) | null>(null);

const form = reactive({
  status: 'IN' as ProgressStatus,
  next_step: '',
});

const [ConfirmModal, confirmApi] = useVbenModal({
  connectedComponent: HitlConfirmModal,
});

const [Modal, modalApi] = useVbenModal({
  cancelText: '取消',
  onCancel() {
    modalApi.close();
  },
  onConfirm() {
    const actionText = mode.value === 'create' ? '创建' : '更新';
    const statusLabel = STATUS_LABELS[form.status];
    confirmApi
      .setData({
        content: `确认为该考生${actionText}服务进度：状态「${statusLabel}」${
          form.next_step ? `，下一步计划「${form.next_step.slice(0, 40)}」` : ''
        }？${
          mode.value === 'update'
            ? '（状态发生变更时后端将自动追加一条历史记录）'
            : ''
        }`,
        okText: `确认${actionText}`,
        onOk: doSubmit,
        title: `确认${actionText}服务进度`,
      })
      .open();
  },
  onOpenChange(isOpen: boolean) {
    if (!isOpen) {
      return;
    }
    const data = modalApi.getData<OpenPayload>();
    mode.value = data?.mode ?? 'update';
    studentId.value = Number(data?.studentId ?? 0);
    onSaved.value = data?.onSaved ?? null;
    form.status = data?.status ?? 'IN';
    form.next_step = data?.nextStep ?? '';
    // 动态标题与提交按钮文案（等价改造前的 :title / :ok-text 绑定）
    modalApi.setState({
      confirmText:
        mode.value === 'create'
          ? '提交创建（需二次确认）'
          : '提交更新（需二次确认）',
      title: mode.value === 'create' ? '创建服务进度' : '更新服务进度',
    });
  },
});

async function doSubmit() {
  modalApi.setState({ confirmLoading: true });
  try {
    const payload: Partial<StudentProgress> = {
      status: form.status,
      next_step: form.next_step || undefined,
    };
    if (mode.value === 'create') {
      // POST 仅首次创建
      await saveStudentProgress(studentId.value, payload);
      message.success('进度记录创建成功');
    } else {
      // 更新一律 PUT（POST 会 400）
      await updateStudentProgress(studentId.value, payload);
      message.success('进度更新成功');
    }
    await onSaved.value?.(); // 父页面 loadProgress()
    modalApi.close();
  } catch {
    // 失败提示（含 403 权限不足）由全局拦截器统一弹出；保持弹窗数据便于重试
  } finally {
    modalApi.setState({ confirmLoading: false });
  }
}
</script>

<template>
  <Modal>
    <div class="mt-4 space-y-4">
      <div>
        <div class="mb-1 font-medium">
          状态 <span class="text-destructive">*</span>
        </div>
        <ASelect
          v-model:value="form.status"
          :options="STATUS_OPTIONS"
          style="width: 100%"
        />
      </div>
      <div>
        <div class="mb-1 font-medium">下一步计划</div>
        <ATextarea
          v-model:value="form.next_step"
          :maxlength="1000"
          :rows="4"
          :show-count="true"
          placeholder="可选，最长 1000 字"
        />
      </div>
    </div>
    <ConfirmModal />
  </Modal>
</template>
