<script setup lang="ts">
import type {
  Student,
  StudentListParams,
  UserInfo,
} from '#/api/workflow/student';

import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';
import { useUserStore } from '@vben/stores';

import {
  Button as AButton,
  Popconfirm as APopconfirm,
  Table as ATable,
  message,
} from 'ant-design-vue';

import { useVbenForm } from '#/adapter/form';
import {
  deleteStudent,
  EXAM_TYPE_OPTIONS,
  getCounselorList,
  getStudentList,
} from '#/api/workflow/student';

// 路由和消息提示
const router = useRouter();
const userStore = useUserStore();

// 统一的角色判断工具函数
function getUserRoles() {
  return (userStore.userInfo as any)?.groups || userStore.userInfo?.roles || [];
}

function isIA() {
  const roles = getUserRoles();
  return roles.includes('IA');
}

// 数据状态
const students = ref<Student[]>([]);
const loading = ref(false);
const total = ref(0); // 总记录数
const searchParams = ref<StudentListParams>({
  page: 1,
  page_size: 20,
});

// 当前选中的考试类型和招生年份
const currentExamType = ref<'GK' | 'VE' | undefined>();
const currentAdmissionYear = ref<number>();

// 咨询师列表缓存（用于显示咨询师姓名）
const counselorMap = ref<Map<number, string>>(new Map());
const counselorLoaded = ref(false);

// 当前年份（用于招生年份选项）
const CURRENT_YEAR = new Date().getFullYear();

// 生成招生年份选项（2022 年至当前年份）
const ENROLLMENT_YEAR_OPTIONS = Array.from(
  { length: CURRENT_YEAR - 2022 + 1 },
  (_, i) => ({
    label: `${CURRENT_YEAR - i}`,
    value: CURRENT_YEAR - i,
  }),
);

/**
 * 获取考生类别选项（根据 Django 模型 get_candidate_type_choices 函数硬编码）
 * @param examType 考试类型
 * @param admissionYear 招生年份
 */
function getCandidateTypeOptions(
  examType?: 'GK' | 'VE',
  admissionYear?: number,
) {
  if (!examType) return [];

  // 普通高考（GK）- 所有年份通用
  if (examType === 'GK') {
    return [
      { label: '物理组', value: 'WL' },
      { label: '历史组', value: 'LS' },
    ];
  }

  // 高职分类考试（VE）- 根据招生年份区分
  if (examType === 'VE') {
    return (admissionYear ?? CURRENT_YEAR) <= 2026
      ? [
          { label: '面向高中生类', value: 'GS' },
          { label: '农林类', value: 'NL' },
          { label: '畜牧类', value: 'XM' },
          { label: '渔业类', value: 'FY' },
          { label: '土木工程类', value: 'TM' },
          { label: '制造类', value: 'ZZ' },
          { label: '电工类', value: 'DG' },
          { label: '电子类', value: 'DZ' },
          { label: '化工类', value: 'HG' },
          { label: '纺织类', value: 'MZ' },
          { label: '服装类', value: 'FZ' },
          { label: '食品类', value: 'SP' },
          { label: '汽车类', value: 'QC' },
          { label: '城市轨道交通类', value: 'GD' },
          { label: '铁道运输类', value: 'TD' },
          { label: '航运技术管理类', value: 'HY' },
          { label: '计算机类', value: 'CP' },
          { label: '医药卫生类', value: 'YW' },
          { label: '形象设计类', value: 'XS' },
          { label: '财经管理类', value: 'CJ' },
          { label: '商贸管理类', value: 'SM' },
          { label: '物流管理类', value: 'WG' },
          { label: '旅游服务类', value: 'LY' },
          { label: '餐饮类', value: 'CY' },
          { label: '美术与设计类', value: 'MS' },
          { label: '音乐与表演类', value: 'YY' },
          { label: '广播影视类', value: 'GB' },
          { label: '体育类', value: 'TY' },
          { label: '教育类', value: 'JY' },
          { label: '办公事务类', value: 'BG' },
          { label: '公共管理与服务类', value: 'GG' },
        ]
      : [
          { label: '面向高中生类', value: 'GS' },
          { label: '生物类', value: 'SW' },
          { label: '土建类', value: 'TJ' },
          { label: '化学类', value: 'HX' },
          { label: '机械类', value: 'JX' },
          { label: '电工类', value: 'DG' },
          { label: '美术类', value: 'MS' },
          { label: '信息类', value: 'XX' },
          { label: '医卫类', value: 'YW' },
          { label: '经管类', value: 'JG' },
          { label: '教育类', value: 'JY' },
          { label: '旅游类', value: 'LY' },
          { label: '表演类', value: 'BY' },
        ];
  }

  return [];
}

// 动态计算考生类别选项
const candidateTypeOptions = computed(() => {
  return getCandidateTypeOptions(
    currentExamType.value,
    currentAdmissionYear.value,
  );
});

/**
 * 加载咨询师列表并建立 ID 到姓名的映射
 */
async function loadCounselorMap() {
  if (counselorLoaded.value) {
    console.warn('咨询师列表已加载过，跳过');
    return;
  }

  try {
    console.warn('开始调用 getCounselorList API...');
    const counselors = await getCounselorList();
    console.warn('getCounselorList API 返回结果:', counselors);
    console.warn(
      '返回数据类型:',
      typeof counselors,
      '是否为数组:',
      Array.isArray(counselors),
    );

    const map = new Map<number, string>();
    if (Array.isArray(counselors) && counselors.length > 0) {
      counselors.forEach((counselor: UserInfo) => {
        // 显示格式：姓名 (用户名)，与 form.vue 保持一致
        const name = counselor.name
          ? `${counselor.name} (${counselor.username})`
          : counselor.username || `ID:${counselor.id}`;
        console.warn(`添加咨询师缓存 - ID: ${counselor.id}, name: ${name}`);
        map.set(counselor.id, name);
      });
    } else {
      console.warn('咨询师列表为空或非数组:', counselors);
    }

    counselorMap.value = map;
    counselorLoaded.value = true;
    console.warn('咨询师缓存 Map:', Object.fromEntries(map));
    console.warn('咨询师列表已加载:', map.size, '人');
  } catch (error) {
    console.error('加载咨询师列表失败，异常信息:', error);
    if (error instanceof Error) {
      console.error('错误堆栈:', error.stack);
    }
    // 不阻断页面加载，继续执行
  }
}

// 表格列配置
const columns = [
  {
    title: 'ID',
    dataIndex: 'id',
    width: 60,
    fixed: 'left' as const,
  },
  {
    title: '姓名',
    dataIndex: 'name',
    width: 100,
  },
  {
    title: '性别',
    dataIndex: 'gender',
    width: 80,
    customRender: ({ value }: { value: string }) =>
      value === 'M' ? '男' : '女',
  },
  {
    title: '招生年份',
    dataIndex: 'admission_year',
    width: 100,
    customRender: ({ value }: { value?: number }) => value ?? '-',
  },
  {
    title: '考试类型',
    dataIndex: 'exam_type',
    width: 120,
    customRender: ({ value }: { value: string }) =>
      value === 'GK' ? '普通高考' : '高职分类考试',
  },
  {
    title: '考生类别',
    dataIndex: 'candidate_type',
    width: 120,
    ellipsis: true,
    customRender: ({ record }: { record: Student }) => {
      // 根据考试类型、招生年份和考生类别代码显示中文
      const examType = record.exam_type;
      const admissionYear = record.admission_year;
      const candidateType = record.candidate_type;

      if (!examType || !candidateType) return candidateType || '-';

      // 传入招生年份以获取正确的选项
      const options = getCandidateTypeOptions(examType, admissionYear);
      const option = options.find((opt) => opt.value === candidateType);
      return option?.label || candidateType;
    },
  },
  {
    title: '再选科目',
    dataIndex: 'optional_subjects',
    width: 100,
    customRender: ({ record, value }: { record: Student; value?: string }) => {
      console.warn(
        `渲染再选科目列 - ID: ${record.id}, optional_subjects 值:`,
        value,
      );

      if (!value || value.trim() === '') return '-';
      // 将科目代码转换为中文显示 (严格遵循后端模型定义)
      const subjectMap: Record<string, string> = {
        CH: '化学',
        BI: '生物',
        PO: '政治',
        GE: '地理',
      };
      // 使用正则分割，自动处理逗号后的空格，避免产生多余空格
      const result = value
        .split(/,\s*/)
        .filter((code) => code.trim())
        .map((code) => {
          const trimmedCode = code.trim();
          return subjectMap[trimmedCode] || trimmedCode;
        })
        .join(', ');
      console.warn(`再选科目解析结果: "${value}" -> "${result}"`);
      return result;
    },
  },
  {
    title: '分数',
    dataIndex: 'score',
    width: 80,
    customRender: ({ value }: { value?: number }) => value ?? '-',
  },
  {
    title: '位次',
    dataIndex: 'rank',
    width: 80,
    customRender: ({ value }: { value?: number }) => value ?? '-',
  },
  {
    title: '手机号',
    dataIndex: 'mobile',
    width: 120,
  },
  {
    title: '微信',
    dataIndex: 'wechat',
    width: 120,
    customRender: ({ value }: { value?: string }) => value || '-',
  },
  {
    title: '咨询师',
    dataIndex: 'consultant',
    width: 100,
    customRender: ({ record, value }: { record: Student; value?: number }) => {
      console.warn(`渲染咨询师列 - ID: ${record.id}, consultant 值:`, value);
      console.warn('当前咨询师缓存:', Object.fromEntries(counselorMap.value));

      // 根据 consultant ID 从缓存中查找咨询师姓名
      if (!value) return '未分配';

      const name = counselorMap.value.get(value);
      console.warn(`查找 consultant ID ${value} 的结果:`, name);
      return name || `ID:${value}`;
    },
  },
  {
    title: '操作',
    dataIndex: 'action',
    width: 300,
    fixed: 'right' as const,
  },
];

// 使用 Vben Form 创建查询表单
const [QueryForm, formApi] = useVbenForm({
  // 默认展开
  collapsed: false,
  // 提交函数
  handleSubmit: onSubmit,
  // 布局方式
  layout: 'horizontal',
  schema: [
    {
      component: 'Input',
      componentProps: {
        placeholder: '请输入姓名、手机号或微信号', // 更新提示文本，包含微信号
      },
      fieldName: 'search',
      label: '搜索',
    },
    {
      component: 'Select',
      componentProps: {
        options: ENROLLMENT_YEAR_OPTIONS,
        placeholder: '请选择招生年份',
        allowClear: true,
      },
      fieldName: 'admission_year', // 统一使用 admission_year
      label: '招生年份',
    },
    {
      component: 'Select',
      componentProps: {
        options: EXAM_TYPE_OPTIONS,
        placeholder: '请选择考试类型',
        allowClear: true,
      },
      dependencies: {
        triggerFields: ['admission_year', 'exam_type'], // 更新依赖字段
        async trigger(values: any, actions: any) {
          // 当考试类型或招生年份变化时，清空考生类别
          const examType = values.exam_type;
          const admissionYear = values.admission_year; // 统一使用 admissionYear

          if (!examType || !admissionYear) {
            await actions.setFieldValue('candidate_type', undefined);
          }
        },
      },
      fieldName: 'exam_type',
      label: '考试类型',
    },
    {
      component: 'Select',
      componentProps: {
        options: candidateTypeOptions.value,
        placeholder: '请选择考生类别',
        allowClear: true,
        disabled: true,
      },
      dependencies: {
        triggerFields: ['admission_year', 'exam_type'], // 更新依赖字段
        async componentProps(values: any) {
          const examType = values.exam_type as 'GK' | 'VE' | undefined;
          const admissionYear = values.admission_year as number | undefined; // 统一使用 admissionYear

          const newOptions = getCandidateTypeOptions(examType, admissionYear);

          return {
            options: newOptions,
            placeholder: (() => {
              if (!examType || !admissionYear) {
                return '请先选择考试类型和招生年份';
              }
              if (newOptions.length > 0) {
                return '请选择考生类别';
              }
              return '暂无可选类别';
            })(),
            disabled: !examType || !admissionYear || newOptions.length === 0,
          };
        },
      },
      fieldName: 'candidate_type',
      label: '考生类别',
    },
  ],
  // 表单项排列方式
  wrapperClass: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-4',
});

// 监听考试类型和招生年份变化，更新考生类别选项
watch(
  [currentExamType, currentAdmissionYear],
  ([newExamType, newAdmissionYear]) => {
    // 清空考生类别选择
    if (!newExamType || !newAdmissionYear) {
      formApi.setFieldValue('candidate_type', undefined);
    }

    // 动态更新考生类别字段的选项
    const newOptions = getCandidateTypeOptions(newExamType, newAdmissionYear);

    formApi.updateSchema([
      {
        fieldName: 'candidate_type',
        componentProps: {
          options: newOptions,
          placeholder: (() => {
            if (!newExamType || !newAdmissionYear) {
              return '请先选择考试类型和招生年份';
            }
            if (newOptions.length > 0) {
              return '请选择考生类别';
            }
            return '暂无可选类别';
          })(),
          disabled:
            !newExamType || !newAdmissionYear || newOptions.length === 0,
        },
      },
    ]);
  },
  { immediate: true },
);

// 处理查询表单提交
async function onSubmit(values: Record<string, any>) {
  searchParams.value.page = 1;
  await loadStudents(values);
}

// 加载考生列表
async function loadStudents(searchData?: Record<string, any>) {
  loading.value = true;
  try {
    const params: StudentListParams = {
      ...searchParams.value,
      ...searchData,
      ordering: 'id', // 按 ID 升序排列
    };

    console.warn('[loadStudents] 请求参数:', params);

    const response = await getStudentList(params);

    console.warn('后端返回的原始数据:', response);

    // 处理后端返回的分页数据
    let dataList: Student[] = [];
    let totalCount = 0;

    if (Array.isArray(response)) {
      // 如果是数组，说明是非分页响应或自定义格式
      dataList = response;
      totalCount = response.length;
    } else if (response && typeof response === 'object') {
      // 情况 1: Django REST Framework 标准分页格式 {count, results, next, previous}
      const resp = response as any;
      if ('results' in resp && 'count' in resp) {
        dataList = resp.results || [];
        totalCount = resp.count || 0;
      }
      // 情况 2: 自定义分页格式 {success, data, count, has_more}
      else if ('data' in resp && 'count' in resp) {
        dataList = resp.data || [];
        totalCount = resp.count || 0;
      }
      // 情况 3: 简单对象但包含 data 字段
      else if ('data' in resp && Array.isArray(resp.data)) {
        dataList = resp.data;
        totalCount = resp.data.length;
      }
      // 其他情况
      else {
        dataList = [];
        totalCount = 0;
      }
    } else {
      dataList = [];
      totalCount = 0;
    }

    console.warn('解析后的数据列表:', dataList);
    console.warn('总数:', totalCount);

    // 关键修复：如果查询条件中有招生年份，但后端返回的数据不包含该年份
    // 说明后端可能没有正确过滤，前端进行二次过滤确保数据准确性
    const filterYear = params.admission_year;
    if (filterYear && dataList.length > 0) {
      const filteredByYear = dataList.filter(
        (student) => student.admission_year === filterYear,
      );
      console.warn(
        `[前端二次过滤] 招生年份 ${filterYear}, 原始数据 ${dataList.length} 条，过滤后 ${filteredByYear.length} 条`,
      );
      dataList = filteredByYear;
      totalCount = dataList.length;
    }

    // 权限控制：IA 不能看到 SA 带的考生
    if (isIA()) {
      const filteredData = dataList.filter((student: Student) => {
        // 如果咨询师是 SA 或超级管理员，过滤掉
        const consultantId = student.consultant;
        if (!consultantId) return true; // 未分配的显示

        const consultantName = counselorMap.value.get(consultantId) || '';
        // 检查咨询师名称中是否包含 SA 或超级管理员标识
        return (
          !consultantName.includes('SA') &&
          !consultantName.includes('超级管理员')
        );
      });

      console.warn(
        '[考生列表] IA 用户已过滤掉 SA 带的考生，原始数量:',
        dataList.length,
        '过滤后数量:',
        filteredData.length,
      );
      students.value = filteredData;
    } else {
      students.value = dataList;
    }

    total.value = students.value.length;

    console.warn(
      '[loadStudents] 最终显示数据:',
      students.value.length,
      '条',
      '总记录数:',
      total.value,
    );
  } catch (error) {
    console.error('加载考生列表失败:', error);
    message.error('加载数据失败');
    students.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

// 查看详情
function handleView(record: Student) {
  router.push(`/workflow/students/${record.id}/detail`);
}

// 编辑
function handleEdit(record: Student) {
  router.push(`/workflow/students/${record.id}/edit`);
}

// 查看档案
function handleProfile(record: Student) {
  router.push(`/workflow/students/${record.id}/profile`);
}

// 删除
async function handleDelete(record: Student) {
  try {
    await deleteStudent(record.id);
    message.success('删除成功');
    const currentValues = formApi.getValues();
    await loadStudents(currentValues);
  } catch (error) {
    console.error('删除失败:', error);
    message.error('删除失败');
  }
}

// 处理分页变化
function handleTableChange(pagination: any) {
  searchParams.value.page = pagination.current || 1;
  searchParams.value.page_size = pagination.pageSize || 20;
  const currentValues = formApi.getValues();
  loadStudents(currentValues);
}

// 创建考生
function handleCreate() {
  router.push('/workflow/students/create');
}

// onMounted - 初始化加载数据
onMounted(async () => {
  // 先加载咨询师列表缓存
  await loadCounselorMap();
  // 再加载考生列表
  await loadStudents();
});
</script>

<template>
  <Page
    content-class="p-6"
    description="管理名下考生档案，支持条件筛选与详情跳转"
    title="考生管理"
  >
    <!-- 搜索过滤 -->
    <div class="mb-6 rounded-lg bg-white shadow">
      <div class="border-b px-6 py-4">
        <h2 class="flex items-center text-lg font-semibold">
          <i class="lucide-search mr-2"></i>
          搜索过滤
        </h2>
      </div>
      <div class="p-6">
        <QueryForm />
      </div>
    </div>

    <!-- 考生列表 -->
    <div class="rounded-lg bg-white shadow">
      <div class="border-b px-6 py-4">
        <div class="flex items-center justify-between">
          <h2 class="flex items-center text-lg font-semibold">
            <i class="lucide-users mr-2"></i>
            考生列表
          </h2>
          <AButton type="primary" @click="handleCreate">
            <i class="lucide-plus"></i>
            创建考生
          </AButton>
        </div>
      </div>
      <div class="p-6">
        <ATable
          :columns="columns"
          :data-source="students"
          :loading="loading"
          :pagination="{
            pageSize: searchParams.page_size,
            current: searchParams.page,
            total,
            showSizeChanger: true,
            showQuickJumper: true,
            showTotal: (total: number) => `共 ${total} 条`,
          }"
          bordered
          :scroll="{ x: 1500 }"
          @change="handleTableChange"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.dataIndex === 'action'">
              <div class="flex flex-wrap items-center gap-2">
                <AButton
                  type="default"
                  size="small"
                  @click="handleView(record as Student)"
                >
                  <i class="lucide-eye"></i>
                  查看
                </AButton>
                <AButton
                  type="primary"
                  size="small"
                  @click="handleEdit(record as Student)"
                >
                  <i class="lucide-edit"></i>
                  编辑
                </AButton>
                <AButton
                  type="default"
                  size="small"
                  @click="handleProfile(record as Student)"
                >
                  <i class="lucide-file-text"></i>
                  档案
                </AButton>
                <APopconfirm
                  title="确认删除该考生吗？"
                  ok-text="确定"
                  cancel-text="取消"
                  @confirm="handleDelete(record as Student)"
                >
                  <AButton danger type="primary" size="small">
                    <i class="lucide-trash-2"></i>
                    删除
                  </AButton>
                </APopconfirm>
              </div>
            </template>
          </template>
        </ATable>
      </div>
    </div>
  </Page>
</template>
