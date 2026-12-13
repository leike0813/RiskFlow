import { createElement, lazy, type ComponentType } from "react";
import {
  createWebRouteRegistry,
  pageViewActions,
  type WebRouteContributionV1,
  type WebRouteRegistryV1,
} from "./routes.js";
import { pages } from "./pageAddressTable.js";

type Target = Pick<
  WebRouteContributionV1,
  "routeId" | "path" | "title" | "section" | "contextRequirement"
>;
const route = (
  target: Target,
  load: () => Promise<{ default: ComponentType }>,
): WebRouteContributionV1 => {
  const Component = lazy(load);
  return {
    ...target,
    regions: [{ key: "main", kind: "detail" }],
    requiredViewActions: pageViewActions(target.routeId),
    render: () => createElement(Component),
  };
};
const session = [
  route(
    {
      routeId: "session.login",
      path: "/login",
      title: "登录",
      section: null,
      contextRequirement: "none",
    },
    () => import("../pages/LoginPage.js"),
  ),
  route(
    {
      routeId: "session.change-password",
      path: "/change-password",
      title: "修改密码",
      section: null,
      contextRequirement: "none",
    },
    () => import("../pages/ChangePasswordPage.js"),
  ),
];
const business = Object.values(pages).flatMap((page) => {
  const { routeId, path, title, section, contextRequirement } = page;
  const targets = page.load
    ? [route({ routeId, path, title, section, contextRequirement }, page.load)]
    : [];
  for (const child of page.children) {
    targets.push(
      route(
        {
          routeId: child.routeId,
          path: path + child.suffix,
          title: child.title,
          section,
          contextRequirement,
        },
        child.load,
      ),
    );
  }
  return targets;
});
export const BUSINESS_ROUTE_PATHS_V1 = business.map((entry) => entry.path);
export const createBusinessRouteRegistryV1 = (
  extra: readonly WebRouteContributionV1[] = [],
): WebRouteRegistryV1 => createWebRouteRegistry([...session, ...business, ...extra]);
export const BUSINESS_ROUTE_REGISTRY_V1 = createBusinessRouteRegistryV1();
