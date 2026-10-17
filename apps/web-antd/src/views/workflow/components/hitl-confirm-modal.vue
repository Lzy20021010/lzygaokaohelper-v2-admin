<script setup lang="ts">
/**
 * FE 归一化 B2 · 通用「二次确认」弹窗（HITL 铁律载体）
 * 用途：替代 FE-3 / FE-4 中的 antd 命令式确认框（原 `Modal.confirm`），改为 `useVbenModal` 的 api 驱动。
 * 打开方：`confirmApi.setData({ title, content, okText, onOk }).open()`
 * 与改造前等价的语义：
 *  - 「确认」→ 执行 `onOk`（异步期间确认按钮 loading），其完成后才关本框；
 *  - 「取消」→ 仅关本框，上层业务弹窗与其已填数据保持不变。
 */
import { ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

defineOptions({
  name: 'HitlConfirmModal',
});

interface ConfirmPayload {
  cancelText?: string;
  content?: string;
  okText?: string;
  onOk?: () => Promise<void> | void;
  title?: string;
}

const confirmContent = ref('');

const [Modal, modalApi] = useVbenModal({
  onCancel() {
    modalApi.close();
  },
  async onConfirm() {
    const { onOk } = modalApi.getData<ConfirmPayload>();
    if (!onOk) {
      modalApi.close();
      return;
    }
    modalApi.setState({ confirmLoading: true });
    try {
      await onOk();
    } finally {
      modalApi.setState({ confirmLoading: false });
    }
    modalApi.close();
  },
  onOpenChange(isOpen: boolean) {
    if (!isOpen) {
      return;
    }
    const data = modalApi.getData<ConfirmPayload>();
    confirmContent.value = data?.content ?? '';
    modalApi.setState({
      cancelText: data?.cancelText ?? '取消',
      confirmText: data?.okText,
      title: data?.title,
    });
  },
});
</script>

<template>
  <Modal>
    <p class="py-2 leading-6">{{ confirmContent }}</p>
  </Modal>
</template>
