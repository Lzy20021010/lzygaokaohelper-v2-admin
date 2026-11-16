<script setup lang="ts">
import { ArrowLeft } from '@vben/icons';
import type { UserInfo } from '#/api/workflow/student';
import { getProfile, getUserRoles as readUserRoles } from '#/utils/user-profile';

import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';
import { useUserStore } from '@vben/stores';

import { Button as AButton, message } from 'ant-design-vue';
import dayjs from 'dayjs';

import { useVbenForm, z } from '#/adapter/form';
import {
  createStudent,
  EXAM_TYPE_OPTIONS,
  GENDER_OPTIONS,
  getCounselorList,
  getStudentDetail,
  updateStudent,
} from '#/api/workflow/student';

// 路由
const router = useRouter();
const route = useRoute();
const userStore = useUserStore();

// 表单状态
const isEdit = computed(() => !!route.params.id);
const submitting = ref(false);
const counselorOptions = ref<Array<{ label: string; value: number }>>([]);
const counselorDataLoaded = ref(false);
const userInfoLoaded = ref(false);

// 统一的角色判断工具函数（🔴 角色来自 profile.data.role，取值 CS/AS/IA/SA）
function getUserRoles(): string[] {
  return readUserRoles(userStore);
}

function isAdmin() {
  const roles = getUserRoles();
  return roles.some(
    (role: string) =>
      role === '机构管理员' ||
      role === 'IA' ||
      role === '超级管理员' ||
      role === 'SA',
  );
}

function isCounselor() {
  const roles = getUserRoles();
  return roles.some((role: string) => role === '高考咨询师' || role === 'CS');
}

// 控制咨询师字段是否显示
const shouldShowConsultantField = computed(() => {
  if (!userInfoLoaded.value || getUserRoles().length === 0) {
    return false;
  }
  // 高考咨询师不显示，只有机构管理员和超级管理员显示
  return !isCounselor() && isAdmin();
});

// 当前年份（用于招生年份选项）
const CURRENT_YEAR = new Date().getFullYear();

/**
 * 获取咨询师列表并转换为下拉选项
 */
async function loadCounselorOptions(forceLoad: boolean = false) {
  if (!userInfoLoaded.value && !forceLoad) {
    return;
  }

  // 只有机构管理员和超级管理员才需要加载咨询师列表
  if (!isAdmin() && !forceLoad) {
    counselorDataLoaded.value = true;
    return;
  }

  try {
    const response = await getCounselorList();
    const users = Array.isArray(response) ? response : response.data || [];

    // 权限控制：IA 不能设置 SA 为咨询师
    const userRoles = getUserRoles();
    const isIA = userRoles.includes('IA');

    let filteredUsers = users;
    if (isIA) {
      // 过滤掉 SA 和超级管理员
      filteredUsers = users.filter((user: UserInfo) => {
        const userRole = user.role || user.role_display;
        return userRole !== 'SA' && userRole !== '超级管理员';
      });
      console.warn('[咨询师] IA 用户已过滤掉 SA 和超级管理员');
    }

    counselorOptions.value = filteredUsers.map((user: UserInfo) => ({
      label: user.name ? `${user.name} (${user.username})` : user.username,
      value: user.id,
    }));
    counselorDataLoaded.value = true;
    console.warn(
      '[咨询师] 数据加载完成，选项数量:',
      counselorOptions.value.length,
    );
  } catch (error) {
    console.error('加载咨询师列表失败:', error);
    message.error('加载咨询师列表失败');
  }
}

// 生成招生年份选项（2022 年至当前年份 +1）
const ENROLLMENT_YEAR_OPTIONS = Array.from(
  { length: CURRENT_YEAR - 2022 + 2 },
  (_, i) => ({
    label: `${CURRENT_YEAR + 1 - i}`,
    value: CURRENT_YEAR + 1 - i,
  }),
);

// 再选科目选项（严格遵循后端 StudentModel 定义）
const OPTIONAL_SUBJECTS_OPTIONS = [
  { label: '化学', value: 'CH' },
  { label: '生物', value: 'BI' },
  { label: '政治', value: 'PO' },
  { label: '地理', value: 'GE' },
];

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

// 使用 Vben Form 规范创建表单
const [BaseForm, formApi] = useVbenForm({
  // 提交函数
  handleSubmit: onSubmit,
  // 布局方式
  layout: 'horizontal',
  // 表单项配置
  schema: [
    {
      component: 'Input',
      componentProps: {
        placeholder: '请输入姓名（可选）',
        maxlength: 50,
      },
      fieldName: 'name',
      label: '姓名',
      rules: z.any().refine(
        (val) => {
          // 非必填字段，空值通过验证
          if (!val && val !== '') return true;
          // 如果有值，检查长度
          const str = String(val);
          return str.length <= 50;
        },
        {
          message: '姓名长度应在 0-50 个字符之间',
        },
      ),
    },
    {
      component: 'Select',
      componentProps: {
        options: GENDER_OPTIONS,
        placeholder: '请选择考生性别',
        showSearch: true,
        allowClear: true,
        optionFilterProp: 'label',
        style: { width: '150px' },
        class: 'gender-select',
      },
      fieldName: 'gender',
      label: '性别',
      defaultValue: undefined, // 明确设置默认值为 undefined，确保 placeholder 显示
      rules: z.any().refine((val) => !!val, { message: '请选择考生性别' }),
    },
    {
      component: 'Input',
      componentProps: {
        placeholder: '请输入 11 位手机号（可选）',
        maxlength: 11,
      },
      fieldName: 'mobile',
      label: '手机号',
      rules: z.any().refine(
        (val) => {
          // 非必填字段，空值通过验证
          if (!val && val !== '') return true;
          // 如果有值，验证手机号格式
          const str = String(val);
          return /^1[3-9]\d{9}$/.test(str);
        },
        { message: '请输入正确的手机号' },
      ),
    },
    {
      component: 'Input',
      componentProps: {
        placeholder: '请输入微信号（必填）',
        maxlength: 50,
      },
      fieldName: 'wechat',
      label: '微信',
      rules: z.string().min(1, { message: '请输入微信号' }).max(50, {
        message: '微信号长度应在 1-50 个字符之间',
      }),
    },
    {
      component: 'Input',
      componentProps: {
        placeholder: '请输入考生生源地（可选）',
        maxlength: 50,
      },
      fieldName: 'origin_area',
      label: '生源地',
      rules: z.any().refine(
        (val) => {
          // 非必填字段，空值通过验证
          if (!val && val !== '') return true;
          const str = String(val);
          return str.length <= 50;
        },
        { message: '生源地长度应在 0-50 个字符之间' },
      ),
    },
    {
      component: 'Select',
      componentProps: {
        options: ENROLLMENT_YEAR_OPTIONS,
        placeholder: '请选择招生年份',
        showSearch: true,
        allowClear: true,
        optionFilterProp: 'label',
        style: { width: '150px' },
      },
      fieldName: 'admission_year', // 统一使用 admission_year
      label: '招生年份',
      defaultValue: undefined,
      rules: z.any().refine(
        (val) => {
          // 必填验证
          if (val === undefined || val === null) {
            return false;
          }
          const num = Number(val);
          // 范围验证
          if (num < 2022) {
            return false;
          }
          if (num > CURRENT_YEAR + 1) {
            return false;
          }
          return true;
        },
        {
          message: '请选择招生年份',
        },
      ),
    },
    {
      component: 'Select',
      componentProps: {
        options: EXAM_TYPE_OPTIONS,
        placeholder: '请选择考试类型',
        showSearch: true,
        allowClear: true,
        optionFilterProp: 'label',
        style: { width: '160px' },
      },
      fieldName: 'exam_type',
      label: '考试类型',
      defaultValue: 'GK', // 默认设置为普通高考
      rules: z.any().refine((val) => !!val, { message: '请选择考试类型' }),
      // UAT-A批：江苏只考普通高考 ⇒ 切换高考省份时「高职分类考试」选项不渲染（非置灰禁用）
      // 🔴 仅过滤下拉选项，不改写已有 exam_type 值（编辑模式存量 VE 记录原样保留）
      dependencies: {
        triggerFields: ['exam_province'],
        componentProps(values: any) {
          const province = values.exam_province as string | undefined;
          return {
            options:
              province === 'JS'
                ? EXAM_TYPE_OPTIONS.filter((item) => item.value !== 'VE')
                : EXAM_TYPE_OPTIONS,
          };
        },
      },
    },
    {
      component: 'Select',
      componentProps: {
        options: [],
        placeholder: '请先选择考试类型和招生年份',
        showSearch: true,
        allowClear: true,
        disabled: true,
        style: { width: '160px' }, // 适应考生类别内容宽度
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
            showSearch: true,
            allowClear: true,
            optionFilterProp: 'label',
            style: { width: '240px' }, // 适应考生类别内容宽度
          };
        },
        async rules(values: any) {
          const examType = values.exam_type as string | undefined;
          const admissionYear = values.admission_year as number | undefined; // 统一使用 admissionYear

          if (!examType || !admissionYear) {
            return z.any().optional();
          }

          return z.any().refine((val) => !!val, {
            message: '请选择考生类别（需先选择考试类型和招生年份）',
          });
        },
      },
      fieldName: 'candidate_type',
      label: '考生类别',
      // 添加 defaultValue 确保编辑模式下能正确显示
      defaultValue: undefined,
    },
    {
      component: 'Select',
      componentProps: {
        mode: 'multiple',
        maxTagCount: 4,
        showSearch: true,
        optionFilterProp: 'label',
        style: { width: '240px' }, // 适应多选内容宽度
        options: OPTIONAL_SUBJECTS_OPTIONS, // 在 dependencies 中动态控制
      },
      fieldName: 'optional_subjects',
      label: '再选科目',
      dependencies: {
        triggerFields: ['exam_type'],
        async componentProps(values: any) {
          const examType = values.exam_type as string | undefined;
          // 高职分类考试时禁用并提示
          if (examType === 'VE') {
            return {
              disabled: true,
              placeholder: '高职分类考试无需选择再选科目',
              maxTagCount: 4,
              showSearch: true,
              optionFilterProp: 'label',
            };
          }
          return {
            disabled: false,
            placeholder: '请选择 2 门再选科目',
            maxTagCount: 4,
            showSearch: true,
            optionFilterProp: 'label',
          };
        },
        rules(values: any) {
          const examType = values.exam_type as string | undefined;
          if (examType === 'GK') {
            // 普通高考：可选，但若填写必须恰好 2 门
            return z
              .array(z.string())
              .optional()
              .refine(
                (val) => {
                  // 空值或空数组通过验证（可选）
                  if (!val || val.length === 0) {
                    return true;
                  }
                  // 如果有值，必须恰好 2 门
                  return val.length === 2;
                },
                {
                  message: '普通高考若填写再选科目，必须选择 2 门',
                },
              );
          }
          // 高职分类考试或其他：不需要验证
          return z.any().optional();
        },
      },
    },
    {
      component: 'Input',
      componentProps: {
        placeholder: '请输入分数（0-750，必填）',
        maxlength: 10,
        type: 'number',
      },
      fieldName: 'score',
      label: '分数',
      rules: z.any().refine(
        (val) => {
          if (!val && val !== 0) return false;
          const num = Number(val);
          return !Number.isNaN(num) && num >= 0 && num <= 750;
        },
        { message: '请输入 0-750 之间的分数' },
      ),
    },
    {
      component: 'Input',
      componentProps: {
        placeholder: '请输入全省排名（普通高考必填）',
        maxlength: 10,
        type: 'number',
      },
      fieldName: 'rank',
      label: '位次',
      dependencies: {
        triggerFields: ['exam_type'],
        async componentProps(values) {
          const examType = values.exam_type as string | undefined;
          // 高职分类考试时提示位次可选
          if (examType === 'VE') {
            return {
              placeholder: '请输入全省排名（高职分类考试可选）',
              type: 'number',
              maxlength: 10,
            };
          }
          // 普通高考时提示必填
          return {
            placeholder: '请输入全省排名（普通高考必填）',
            type: 'number',
            maxlength: 10,
          };
        },
        rules(values) {
          const examType = values.exam_type as string | undefined;
          // 高职分类考试时位次可选
          if (examType === 'VE') {
            return z.any().optional();
          }
          // 普通高考或其他情况时位次必填
          return z.any().refine(
            (val) => {
              if (!val && val !== 0) return false;
              const num = Number(val);
              return !Number.isNaN(num) && num >= 1;
            },
            { message: '请输入大于 0 的位次' },
          );
        },
      },
    },
    {
      component: 'Input',
      componentProps: {
        placeholder: '请输入考生体检受限情况（如色盲、色弱等）',
        maxlength: 500,
      },
      fieldName: 'health_restrictions',
      label: '体检情况',
      rules: z.any().refine(
        (val) => {
          // 必填验证
          if (!val && val !== '') return false;
          const str = String(val);
          return str.length > 0 && str.length <= 500;
        },
        { message: '请输入考生体检受限情况' },
      ),
    },
    {
      component: 'DatePicker',
      componentProps: {
        placeholder: '请选择接单日期',
        style: { width: '240px' },
        format: 'YYYY-MM-DD', // 显示格式
        valueFormat: 'YYYY-MM-DD', // 值格式为字符串
      },
      fieldName: 'order_date',
      label: '接单时间',
      rules: z.any().refine(
        (val) => {
          // 必填验证
          if (!val) return false;
          return true;
        },
        { message: '请选择接单时间' },
      ),
    },
    {
      component: 'Input',
      componentProps: {
        maxlength: 100,
        placeholder: '如：学业桥 / 学校推荐 / 自主上门',
      },
      fieldName: 'source_platform',
      label: '来源平台',
    },
    {
      component: 'Select',
      componentProps: {
        options: [
          { label: '福建', value: 'FJ' },
          { label: '江苏', value: 'JS' },
        ],
        placeholder: '请选择高考省份',
      },
      fieldName: 'exam_province',
      label: '高考省份',
      rules: z.any().refine((val) => !!val, { message: '请选择高考省份' }),
    },
    {
      component: 'Input',
      componentProps: {
        maxlength: 100,
        placeholder: '请输入毕业学校名称',
      },
      fieldName: 'high_school',
      label: '毕业学校',
    },
    {
      component: 'Select',
      fieldName: 'consultant',
      label: '咨询师',
      hide: !shouldShowConsultantField.value,
      defaultValue: undefined, // 明确设置默认值为 undefined，防止显示 "1"
      dependencies: {
        triggerFields: ['exam_type'],
        async componentProps(_values, _formApi) {
          if (!counselorDataLoaded.value) {
            return {
              placeholder: '正在加载咨询师列表...',
              options: [],
              loading: true,
            };
          }

          if (counselorOptions.value.length === 0) {
            return {
              placeholder: '暂无可用咨询师',
              options: [],
            };
          }

          return {
            placeholder: '请选择咨询师',
            options: counselorOptions.value,
            showSearch: true,
            allowClear: true,
            optionFilterProp: 'label',
            style: { width: '240px' },
            onChange: () => {
              hasUserInteracted.value = true;
            },
          };
        },
      },
      rules: z.any().refine(
        (val) => {
          if (val === null || val === undefined || val === '') {
            return true;
          }
          const num = Number(val);
          return !Number.isNaN(num) && num > 0;
        },
        { message: '请选择咨询师' },
      ),
    },
  ],
  // 表单项排列方式
  wrapperClass: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3',
});

// 监听考试类型和招生年份变化，处理联动逻辑
watch(
  async () => {
    const values = await formApi.getValues();
    return {
      exam_type: values.exam_type,
      admission_year: values.admission_year,
    };
  },
  async (newValue) => {
    const newValueResolved = newValue as unknown as {
      admission_year: number | undefined;
      exam_type: string | undefined;
    };

    const examType = newValueResolved.exam_type;
    const admissionYear = newValueResolved.admission_year; // 统一使用 admissionYear

    if (!examType || !admissionYear) return;

    const values = await formApi.getValues();
    const currentSubjects = values.optional_subjects as string[] | undefined;

    // 如果是高职分类考试，清空再选科目、位次，但保留分数
    if (examType === 'VE') {
      if (currentSubjects && currentSubjects.length > 0) {
        formApi.setFieldValue('optional_subjects', []);
        message.info('高职分类考试无需选择再选科目');
      }
      formApi.setFieldValue('rank', undefined);
      message.info('高职分类考试必须填写分数，可不填写位次');
    } else if (
      examType === 'GK' &&
      currentSubjects &&
      currentSubjects.length > 2
    ) {
      // 如果是普通高考，且已选科目超过 2 门，保留前 2 门
      formApi.setFieldValue('optional_subjects', currentSubjects.slice(0, 2));
      message.warning('普通高考只需选择 2 门科目，已自动保留前两门');
    }
  },
);

// 提交表单
async function onSubmit(values: Record<string, any>) {
  if (submitting.value) return;

  try {
    submitting.value = true;

    const submitData: any = { ...values };

    // 处理再选科目：数组转字符串
    submitData.optional_subjects =
      submitData.optional_subjects &&
      Array.isArray(submitData.optional_subjects)
        ? submitData.optional_subjects.join(',')
        : '';

    // 处理日期格式：将 Date 对象转换为 YYYY-MM-DD 字符串
    if (submitData.order_date) {
      const date = new Date(submitData.order_date);
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      submitData.order_date = `${year}-${month}-${day}`;
      console.warn('✅ order_date 已转换:', submitData.order_date);
    } else {
      console.error('❌ order_date 为空或未选择！');
    }

    console.warn('📤 最终提交的完整数据:', JSON.stringify(submitData, null, 2));

    // 处理咨询师字段：前端使用 consultant，后端需要 consultant_id
    if (submitData.consultant) {
      submitData.consultant_id = submitData.consultant;
      delete submitData.consultant; // 删除前端字段，只保留后端字段
      console.warn(
        '✅ consultant 已转换为 consultant_id:',
        submitData.consultant_id,
      );
    } else if ((isCounselor() || isAdmin()) && getProfile(userStore).id) {
      // 如果是新建且用户是咨询师或管理员，自动设置为当前用户
      submitData.consultant_id = getProfile(userStore).id;
      console.warn(
        '✅ 自动设置 consultant_id 为当前用户:',
        submitData.consultant_id,
      );
    }

    // 处理高职分类考试，清空位次但保留分数
    if (submitData.exam_type === 'VE') {
      submitData.rank = null;
    }

    if (isEdit.value) {
      await updateStudent(Number(route.params.id), submitData);
      message.success('更新成功');
      // 编辑模式下返回到列表页
      router.push('/workflow/students');
    } else {
      const result = await createStudent(submitData);
      message.success('创建成功');
      if (result && result.id) {
        router.push(`/workflow/students/${result.id}/detail`);
      } else {
        router.push('/workflow/students');
      }
    }
  } catch (error: any) {
    const errorMsg =
      error?.message ||
      error?.response?.data?.message ||
      (isEdit.value ? '更新失败' : '创建失败');
    message.error(errorMsg);
  } finally {
    submitting.value = false;
  }
}

// 返回考生详情页面
function handleBackToDetail() {
  if (isEdit.value) {
    router.push(`/workflow/students/${route.params.id}/detail`);
  }
}

// onMounted - 初始化用户信息
onMounted(async () => {
  console.warn('[表单页面] onMounted 开始执行，当前路由 ID:', route.params.id);
  console.warn('[表单页面] isEdit:', isEdit.value);
  console.warn('[表单页面] userStore.userInfo:', userStore.userInfo);

  if (userStore.userInfo) {
    userInfoLoaded.value = true;
    console.warn('[表单页面] userInfoLoaded 设置为 true');

    if (isEdit.value) {
      console.warn('[表单页面] 进入编辑模式，开始加载考生详情...');
      try {
        const response = await getStudentDetail(Number(route.params.id));

        // 关键修复：后端返回的是 { success: true, data: {...} } 格式
        // 需要提取 response.data 才是真正的考生数据
        const studentData = response.data || response;

        // 直接打印原始数据到控制台，方便调试
        console.warn('===== 后端返回的原始数据 =====', response);
        console.warn(
          '===== 提取后的考生数据 =====',
          structuredClone(studentData),
        );

        const formData: any = { ...studentData };

        // 处理再选科目：字符串转数组
        if (formData.optional_subjects) {
          console.warn(
            '[表单页面] 原始 optional_subjects:',
            formData.optional_subjects,
          );
          formData.optional_subjects = String(formData.optional_subjects)
            .split(',')
            .filter(Boolean);
          console.warn(
            '[表单页面] 转换后的 optional_subjects:',
            formData.optional_subjects,
          );
        } else {
          formData.optional_subjects = [];
        }

        // 处理咨询师字段：后端返回 consultant_id，前端使用 consultant
        if (formData.consultant_id) {
          console.warn(
            '[表单页面] 原始 consultant_id:',
            formData.consultant_id,
          );
          formData.consultant = formData.consultant_id;
          console.warn('[表单页面] 已转换为 consultant:', formData.consultant);
        }

        // 接单时间字段处理
        if (formData.order_date) {
          console.warn(
            '[表单页面] 原始 order_date:',
            formData.order_date,
            '类型:',
            typeof formData.order_date,
          );

          // 使用 dayjs 处理日期，适配 Ant Design Vue DatePicker
          const dateStr = String(formData.order_date);

          // 如果是 "2025-04-11" 格式，直接使用 dayjs 解析
          if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
            formData.order_date = dayjs(dateStr);
            console.warn(
              '[表单页面] 检测到日期格式为 YYYY-MM-DD，已使用 dayjs 解析',
            );
          } else {
            formData.order_date = dayjs(dateStr);
          }

          console.warn(
            '[表单页面] 转换后的 order_date (dayjs 对象):',
            formData.order_date,
            '格式化后:',
            formData.order_date.format('YYYY-MM-DD'),
          );
        }

        console.warn(
          '[表单页面] 准备调用 formApi.setValues',
          structuredClone(formData),
        );

        // 分两步设置表单值，确保联动逻辑正常工作
        setTimeout(() => {
          // 第一步：先设置考试类型和招生年份，触发考生类别选项更新
          if (formData.exam_type && formData.admission_year) {
            formApi.setValues({
              exam_type: formData.exam_type,
              admission_year: formData.admission_year,
            });
            console.warn('[表单页面] 已设置 exam_type 和 admission_year');
          }

          // 第二步：延迟后设置其他所有字段（包括考生类别和接单时间）
          setTimeout(() => {
            const remainingFields: any = {};
            Object.keys(formData).forEach((key) => {
              if (key !== 'exam_type' && key !== 'admission_year') {
                remainingFields[key] = formData[key];
              }
            });

            if (Object.keys(remainingFields).length > 0) {
              console.warn(
                '[表单页面] 准备设置的剩余字段:',
                JSON.stringify(remainingFields, null, 2),
              );
              formApi.setValues(remainingFields);
              console.warn('[表单页面] 已设置其他字段');
            }

            // 验证是否设置成功
            setTimeout(async () => {
              const currentValues = await formApi.getValues();
              console.warn('[表单页面] 验证当前表单值:', currentValues);
              console.warn(
                '===== 最终表单值字符串化 =====',
                JSON.stringify(currentValues, null, 2),
              );

              // 特别检查 order_date 字段
              console.warn(
                '[表单页面] order_date 字段检查:',
                currentValues.order_date,
                '类型:',
                typeof currentValues.order_date,
              );
            }, 300);
          }, 200);
        }, 100);
      } catch (error) {
        console.error('[表单页面] 加载考生信息失败:', error);
        message.error('加载考生信息失败');
      }
    }

    if (shouldShowConsultantField.value) {
      console.warn('[表单页面] 需要显示咨询师字段，开始加载选项...');
      await loadCounselorOptions(true);
    }
  } else {
    console.warn(
      '[表单页面] userStore.userInfo 不存在，设置 userInfoLoaded 为 true',
    );
    userInfoLoaded.value = true;
  }
});

// 监听用户信息变化（优先监听 groups 字段），确保能正确触发字段显示更新
watch(
  () => getUserRoles(),
  (newGroups) => {
    if (newGroups && newGroups.length > 0) {
      userInfoLoaded.value = true;

      // 如果是机构管理员或超级管理员且咨询师数据未加载，则触发加载
      if (isAdmin() && !counselorDataLoaded.value) {
        loadCounselorOptions(true);
      }
    }
  },
  { immediate: true },
);

// 监听咨询师字段显示状态和数据加载完成，强制更新表单
const formRefreshKey = ref(0); // 用于强制刷新表单的 key
const hasUserInteracted = ref(false); // 标记用户是否已与咨询师字段交互
const defaultSetRef = ref(false); // 标记是否已经设置过默认值
const initialLoadDone = ref(false); // 标记首次加载是否已完成

watch(
  () => ({
    show: shouldShowConsultantField.value,
    loaded: counselorDataLoaded.value,
    optionsCount: counselorOptions.value.length,
  }),
  async ({ show, loaded, optionsCount }) => {
    if (show && loaded && optionsCount > 0) {
      if (!initialLoadDone.value) {
        formRefreshKey.value++;
        initialLoadDone.value = true;
      }

      setTimeout(async () => {
        if (defaultSetRef.value) {
          return;
        }

        formApi.updateSchema([
          {
            fieldName: 'consultant',
            hide: false,
            componentProps: {
              options: counselorOptions.value,
            },
          },
        ]);

        if (!defaultSetRef.value) {
          setTimeout(async () => {
            if (defaultSetRef.value) {
              return;
            }

            const values = await formApi.getValues();
            const currentValue = (values as any)?.consultant;

            if (
              !isEdit.value &&
              !hasUserInteracted.value &&
              getProfile(userStore).id
            ) {
              if (currentValue === null || currentValue === undefined) {
                formApi.setFieldValue('consultant', getProfile(userStore).id);
                defaultSetRef.value = true;
              } else {
                defaultSetRef.value = true;
              }
            }
          }, 100);
        }
      }, 50);
    } else if (!show) {
      formApi.updateSchema([
        {
          fieldName: 'consultant',
          hide: true,
        },
      ]);
    }
  },
  { immediate: true, deep: true },
);
</script>

<template>
  <Page content-class="p-6" :title="isEdit ? '编辑考生' : '创建考生'">
    <template #extra>
      <!-- 右上角返回按钮（仅编辑模式显示） -->
      <div v-if="isEdit" class="flex gap-2">
        <AButton @click="handleBackToDetail">
          <ArrowLeft :size="14" />
          返回考生详情
        </AButton>
      </div>
    </template>

    <!-- 表单区域 -->
    <div class="rounded-lg border border-border bg-card p-6">
      <BaseForm :disabled="submitting" :key="formRefreshKey" />
    </div>
  </Page>
</template>
