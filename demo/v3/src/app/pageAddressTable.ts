import type { RouteId, ViewMode } from "../domain/types";

export interface PageNavEntry {
  readonly id: RouteId;
  readonly code: string;
  readonly path: string;
  readonly title: string;
  readonly group: "daily" | "governance";
  readonly modes: readonly ViewMode[];
  readonly scopeGated: boolean;
}

/**
 * 对齐生产 apps/web/src/app/pageAddressTable.ts（06-migrate-pages-to-new-paradigm 规范地址表）
 */
export const PAGE_ADDRESS_TABLE: readonly PageNavEntry[] = [
  {
    id: "overview",
    code: "S1",
    path: "/overview",
    title: "工程全局看板",
    group: "daily",
    modes: ["simple", "full"],
    scopeGated: false,
  },
  {
    id: "materials",
    code: "S2",
    path: "/projects/documents",
    title: "资料与监测",
    group: "daily",
    modes: ["simple", "full"],
    scopeGated: true,
  },
  {
    id: "identification",
    code: "S3",
    path: "/identification",
    title: "风险识别",
    group: "daily",
    modes: ["simple", "full"],
    scopeGated: true,
  },
  {
    id: "assessment",
    code: "S4",
    path: "/assessment",
    title: "风险评估",
    group: "daily",
    modes: ["simple", "full"],
    scopeGated: true,
  },
  {
    id: "response",
    code: "S5",
    path: "/warnings",
    title: "处置与预警",
    group: "daily",
    modes: ["simple", "full"],
    scopeGated: true,
  },
  {
    id: "decisions",
    code: "F1",
    path: "/decisions",
    title: "决定队列",
    group: "governance",
    modes: ["full"],
    scopeGated: false,
  },
  {
    id: "trace",
    code: "F5",
    path: "/trace",
    title: "风险详情与追溯",
    group: "governance",
    modes: ["full"],
    scopeGated: false,
  },
  {
    id: "quality",
    code: "F7",
    path: "/assessment/quality",
    title: "质量评估摘要",
    group: "governance",
    modes: ["full"],
    scopeGated: false,
  },
];

export function resolveRouteFromHash(hash: string): {
  routeId: RouteId;
  params: URLSearchParams;
} {
  const cleaned = hash.replace(/^#/, "") || "/overview";
  const [rawPath, rawQuery = ""] = cleaned.split("?");
  const params = new URLSearchParams(rawQuery);
  const normalized = rawPath.startsWith("/trace/") ? "/trace" : rawPath;
  const matched = PAGE_ADDRESS_TABLE.find((entry) => entry.path === normalized);
  return {
    routeId: matched ? matched.id : "overview",
    params,
  };
}

export function buildHashUrl(
  routeId: RouteId,
  opts: {
    spatialUnitId?: string | null;
    engineeringProcessId?: string | null;
    viewMode?: ViewMode;
    dockOpen?: boolean;
    capture?: boolean;
    recordId?: string;
  },
): string {
  const entry = PAGE_ADDRESS_TABLE.find((e) => e.id === routeId) ?? PAGE_ADDRESS_TABLE[0];
  const basePath =
    routeId === "trace" && opts.recordId ? `/trace/${encodeURIComponent(opts.recordId)}` : entry.path;
  const params = new URLSearchParams();
  if (opts.spatialUnitId) params.set("unit", opts.spatialUnitId);
  if (opts.engineeringProcessId) params.set("proc", opts.engineeringProcessId);
  if (opts.viewMode) params.set("mode", opts.viewMode);
  if (opts.dockOpen === false) params.set("dock", "0");
  if (opts.capture) params.set("capture", "1");
  const qs = params.toString();
  return `#${basePath}${qs ? `?${qs}` : ""}`;
}
