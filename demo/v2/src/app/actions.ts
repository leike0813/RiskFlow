// 动作三态：导航与动作按 allowed / denied / unknown 渲染。
// 判权单位是「动作」（contract-mirror 的 ACTIONS，27 项取值）；
// 一个入口或一个动作可声明多个所需动作，必须全部持有才放行。

import type { Action } from './contract-mirror';

export type ActionState = 'allowed' | 'denied' | 'unknown';

export function actionStateFor(
  requiredActions: readonly Action[] | null,
  granted: ReadonlySet<Action> | null,
): ActionState {
  if (requiredActions === null) return 'allowed';
  if (granted === null) return 'unknown';
  return requiredActions.every((action) => granted.has(action)) ? 'allowed' : 'denied';
}
