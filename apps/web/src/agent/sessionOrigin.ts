/**
 * S06 D-11：会话级原位置状态。
 *
 * 原位置是「进入助手会话前的业务位置」：精确路由、查询串与当时的工程上下文。
 * 它是会话级视图状态——切工程或注销即清空，不写 `WebContextV1`，
 * 也不在服务端任务上伪造锚点字段（B7 由后端单列 change 承接）。
 */

/** 助手会话承载：停靠、工作台与任务详情都属于会话内。 */
export const ASSISTANT_SESSION_PATH_PREFIX_V1 = "/agent";

/** 登录与改密不是业务位置：注销后原位置立即清空，下一场会话不再回显。 */
const AUTH_PATHS_V1: ReadonlySet<string> = new Set(["/login", "/change-password"]);

export interface SessionOriginLocationV1 {
  readonly pathname: string;
  readonly search: string;
  readonly hash: string;
}

export interface SessionOriginV1 {
  readonly pathname: string;
  readonly search: string;
  readonly hash: string;
  /** 记录原位置时的工程上下文；工程变了，原位置属于旧工程，立即失效。 */
  readonly projectId: string | null;
}

/** 路径是否属于助手会话承载。 */
export const isAssistantSessionPathV1 = (pathname: string): boolean =>
  pathname === ASSISTANT_SESSION_PATH_PREFIX_V1 ||
  pathname.startsWith(`${ASSISTANT_SESSION_PATH_PREFIX_V1}/`);

/**
 * 原位置的下一步状态。
 *
 * - 登录与改密不是业务位置：原位置立即清空。
 * - 会话内路由不改写原位置；只有工程确实变了，原位置才因属于旧工程而失效。
 * - 其它业务位置：记录精确路由、查询串与当时的工程上下文。
 */
export const sessionOriginNextV1 = (
  current: SessionOriginV1 | undefined,
  location: SessionOriginLocationV1,
  projectId: string | null,
): SessionOriginV1 | undefined => {
  if (AUTH_PATHS_V1.has(location.pathname)) return undefined;
  if (isAssistantSessionPathV1(location.pathname))
    return current !== undefined && current.projectId !== projectId ? undefined : current;
  return {
    pathname: location.pathname,
    search: location.search,
    hash: location.hash,
    projectId,
  };
};

/**
 * 原位置判定用的工程标识：以当前工程上下文为准。
 *
 * 工程按标识进入时 URL 不带工程参数，只看 URL 会把切工程误判成同一工程，
 * 旧位置因此在新工程里继续可返回。
 */
export const sessionOriginProjectV1 = (
  contextProjectId: string | undefined,
  locationProjectId: string | null,
): string | null => contextProjectId ?? locationProjectId;

/** 返回目标：复用原位置的精确引用与查询串，工程上下文随原 URL 一起恢复。 */
export const sessionOriginTargetV1 = (origin: SessionOriginV1): string =>
  `${origin.pathname}${origin.search}${origin.hash}`;

/**
 * 返回入口是否呈现。
 *
 * 没有原位置时不呈现；原位置就是当前所在位置时同样不呈现——
 * 停靠助手不改变路由，业务页面就在眼前，没有可返回的位置。
 */
export const sessionOriginReturnVisibleV1 = (
  origin: SessionOriginV1 | undefined,
  location: SessionOriginLocationV1,
): boolean =>
  origin !== undefined &&
  sessionOriginTargetV1(origin) !== `${location.pathname}${location.search}${location.hash}`;
