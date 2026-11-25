export type OpenApiMethodV1 = "GET" | "POST";

export type OpenApiRouteKeyV1 = Readonly<{
  method: OpenApiMethodV1;
  normalizedPath: string;
}>;

export type OpenApiAvailabilityV1 = Readonly<{
  routes: readonly OpenApiRouteKeyV1[];
}>;

/** 服务端 OpenAPI 中明确不存在的路由。对象 404 与无权仍沿 C09HttpError 处理。 */
export class C09RouteUnavailableError extends Error {
  readonly code = "ROUTE_UNAVAILABLE" as const;

  constructor(
    readonly method: OpenApiMethodV1,
    readonly path: string,
  ) {
    super("ROUTE_UNAVAILABLE");
    this.name = "C09RouteUnavailableError";
  }
}

type OpenApiOperationLikeV1 = Readonly<{
  method: OpenApiMethodV1;
  path: string;
}>;

type C09OperationRegistryLikeV1 = Readonly<{
  operations: readonly OpenApiOperationLikeV1[];
}>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const safePath = (value: unknown): string | undefined => {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.includes("://") ||
    value.includes("\\") ||
    value.includes("%") ||
    value.includes("?") ||
    value.includes("#") ||
    value.includes("//") ||
    value.includes("..")
  )
    return undefined;
  const normalized = value.replaceAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, ":$1");
  if (normalized.includes("{") || normalized.includes("}")) return undefined;
  const segments = normalized.split("/").slice(1);
  if (
    segments.some(
      (segment) => segment === "" || !/^(?::[A-Za-z][A-Za-z0-9_]*|[A-Za-z0-9._-]+)$/.test(segment),
    )
  )
    return undefined;
  return normalized;
};

export const normalizeOpenApiPath = (value: unknown): string | undefined => safePath(value);

export const deriveOpenApiAvailability = (document: unknown): OpenApiAvailabilityV1 => {
  if (!isRecord(document) || !isRecord(document.paths)) return Object.freeze({ routes: [] });
  const routes: OpenApiRouteKeyV1[] = [];
  const seen = new Set<string>();
  for (const [path, operations] of Object.entries(document.paths)) {
    const normalizedPath = safePath(path);
    if (normalizedPath === undefined || !isRecord(operations)) continue;
    for (const method of ["get", "post"] as const) {
      if (!Object.hasOwn(operations, method)) continue;
      const key = `${method.toUpperCase()} ${normalizedPath}`;
      if (seen.has(key)) continue;
      seen.add(key);
      routes.push(
        Object.freeze({ method: method.toUpperCase() as OpenApiMethodV1, normalizedPath }),
      );
    }
  }
  return Object.freeze({ routes: Object.freeze(routes) });
};

export const hasOpenApiRoute = (
  availability: OpenApiAvailabilityV1,
  method: OpenApiMethodV1,
  path: string,
): boolean =>
  availability.routes.some((route) => route.method === method && route.normalizedPath === path);

export const isOperationAvailable = (
  operation: OpenApiOperationLikeV1,
  availability: OpenApiAvailabilityV1,
): boolean => hasOpenApiRoute(availability, operation.method, operation.path);

export const intersectOperationAvailability = <TOperation extends OpenApiOperationLikeV1>(
  operations: C09OperationRegistryLikeV1 | readonly TOperation[],
  availability: OpenApiAvailabilityV1,
): readonly TOperation[] => {
  const values: readonly TOperation[] =
    "operations" in operations
      ? (operations.operations as unknown as readonly TOperation[])
      : operations;
  return Object.freeze(values.filter((operation) => isOperationAvailable(operation, availability)));
};

export const openApiRouteKey = (route: OpenApiRouteKeyV1): string =>
  `${route.method} ${route.normalizedPath}`;

const pathMatchesTemplate = (template: string, path: string): boolean => {
  const templateParts = template.split("/");
  const pathParts = path.split(/[?#]/u, 1)[0]!.split("/");
  return (
    templateParts.length === pathParts.length &&
    templateParts.every((part, index) =>
      part.startsWith(":") ? (pathParts[index]?.length ?? 0) > 0 : part === pathParts[index],
    )
  );
};

/** 只在服务返回 404 后读取同源 OpenAPI；读取失败保留原 404，不据此推断权限。 */
export const isRouteUnavailableResponse = async (input: {
  readonly status: number;
  readonly method: OpenApiMethodV1;
  readonly path: string;
  readonly fetcher: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  readonly signal?: AbortSignal;
}): Promise<boolean> => {
  if (input.status !== 404 || input.path === "/api/v1/openapi.json") return false;
  try {
    const response = await input.fetcher("/api/v1/openapi.json", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: { accept: "application/json" },
      ...(input.signal === undefined ? {} : { signal: input.signal }),
    });
    if (!response.ok) return false;
    const routes = deriveOpenApiAvailability(await response.json()).routes;
    return (
      routes.length > 0 &&
      !routes.some(
        (route) =>
          route.method === input.method && pathMatchesTemplate(route.normalizedPath, input.path),
      )
    );
  } catch {
    return false;
  }
};
