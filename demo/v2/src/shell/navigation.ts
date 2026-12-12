// 七项主导航。标签逐字对齐生产 apps/web/src/shell/navigation.ts:15-65；
// 动作三态渲染（allowed / denied / unknown）语义对齐 navigationPermission：
// 必须持有全部所需动作才放行。

import type { NavigationId } from '../app/routes';
import type { IconName } from '../components/icons';
import type { Action } from '../app/contract-mirror';

export interface NavigationItem {
  readonly id: NavigationId;
  readonly label: string;
  readonly path: string;
  readonly requiredActions: readonly Action[];
  readonly icon: IconName;
}

export const NAVIGATION_ITEMS: readonly NavigationItem[] = [
  {
    id: 'overview',
    label: '风险态势',
    path: '/overview',
    requiredActions: ['read-project-business-facts'],
    icon: 'overview',
  },
  {
    id: 'projects',
    label: '工程项目',
    path: '/projects',
    requiredActions: ['read-project-business-facts'],
    icon: 'project',
  },
  {
    id: 'identification',
    label: '风险识别',
    path: '/identification',
    requiredActions: ['read-project-business-facts'],
    icon: 'identification',
  },
  {
    id: 'assessment',
    label: '风险评估',
    path: '/assessment',
    requiredActions: ['read-project-business-facts'],
    icon: 'assessment',
  },
  {
    id: 'warnings',
    label: '预警处置',
    path: '/warnings',
    requiredActions: ['read-project-business-facts'],
    icon: 'warnings',
  },
  {
    id: 'knowledge',
    label: '知识与规则',
    path: '/knowledge',
    requiredActions: ['read-project-business-facts'],
    icon: 'knowledge',
  },
  {
    id: 'review-audit',
    label: '复核与审计',
    path: '/review-audit',
    requiredActions: ['read-audit-and-trace'],
    icon: 'review',
  },
];
