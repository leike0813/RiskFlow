import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  readViewModePreference,
  saveViewModePreference,
  useViewMode,
  ViewModeProvider,
} from "../src/app/viewMode.js";
import { TechnicalDetails } from "../src/components/TechnicalDetails.js";
import { DataTable } from "../src/components/DataTable.js";
import { App } from "../src/app/App.js";
import type { ActionV1 } from "@riskflow/contracts/vocabulary";

afterEach(() => vi.unstubAllGlobals());

function Mode() {
  return <output>{useViewMode().mode}</output>;
}

const memoryStorage = () => {
  const entries = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => entries.set(key, value),
    },
  });
  return entries;
};

describe("账号视图偏好", () => {
  it.each([true, false, undefined])("仅已确认管理员默认完整：%s", (administrator) => {
    const output = renderToStaticMarkup(
      <ViewModeProvider accountId="member" systemAdministrator={administrator}>
        <Mode />
      </ViewModeProvider>,
    );
    expect(output).toContain(administrator === true ? "full" : "simple");
  });

  it("项目管理员默认完整，撤权后即便本机保存了完整偏好也只能使用简洁视图", () => {
    memoryStorage();
    const render = (admin: boolean) =>
      renderToStaticMarkup(
        <ViewModeProvider accountId="member" projectAdministrator={admin}>
          <Mode />
        </ViewModeProvider>,
      );
    expect(render(true)).toContain("full");
    saveViewModePreference("member", "full");
    expect(render(false)).toContain("simple");
  });

  it("手动选择覆盖角色默认且按稳定账号隔离", () => {
    memoryStorage();
    saveViewModePreference("member", "full");
    saveViewModePreference("administrator", "simple");
    expect(readViewModePreference("member")).toBe("full");
    expect(readViewModePreference("administrator")).toBe("simple");
    expect(readViewModePreference("another")).toBeNull();
    expect(
      renderToStaticMarkup(
        <ViewModeProvider accountId="administrator" systemAdministrator>
          <Mode />
        </ViewModeProvider>,
      ),
    ).toContain("simple");
  });

  it("忽略无效偏好，匿名不读写账号设置", () => {
    const entries = memoryStorage();
    entries.set("riskflow:view-mode:v1:member", "invalid");
    expect(readViewModePreference("member")).toBeNull();
    saveViewModePreference(null, "simple");
    expect(entries.size).toBe(1);
    expect(readViewModePreference(null)).toBeNull();
  });

  it("存储禁用不会阻断界面", () => {
    vi.stubGlobal("window", {
      get localStorage() {
        throw new Error("storage unavailable");
      },
    });
    expect(readViewModePreference("member")).toBeNull();
    expect(() => saveViewModePreference("member", "full")).not.toThrow();
  });
});

describe("简洁信息层级", () => {
  it("显示调用者提供的业务列", () => {
    const output = renderToStaticMarkup(
      <ViewModeProvider accountId="member">
        <DataTable
          columns={[
            { key: "name", title: "事项" },
            { key: "status", title: "状态" },
            { key: "confidence", title: "置信度" },
          ]}
          rows={[{ name: "风险A", status: "已取代", confidence: "0.91" }]}
        />
      </ViewModeProvider>,
    );
    expect(output).toContain("已取代");
    expect(output).toContain("0.91");
  });

  it("简洁视图保留依据与出错的输入，隐藏技术编号", () => {
    const output = renderToStaticMarkup(
      <ViewModeProvider accountId="member">
        <TechnicalDetails items={[{ label: "版本", value: "private-id" }]} />
        <TechnicalDetails title="依据" open>
          <input defaultValue="草稿" required />
        </TechnicalDetails>
      </ViewModeProvider>,
    );
    expect(output).toContain('value="草稿"');
    expect(output).toMatch(/<details[^>]+open/);
    expect(output).not.toContain("private-id");
  });
});

describe("简洁视图停靠默认", () => {
  const metadata = {
    schemaVersion: "1" as const,
    sessionRef: { entityId: "session-1", versionId: "v1" },
    accountRef: { entityId: "account-1", versionId: "v1" },
    passwordChangeRequired: false,
    restricted: false,
    expiresAt: "2026-01-01T00:00:00.000Z",
  };
  const context = {
    revision: 1,
    projectId: "project-1",
    spatialScopeRef: null,
    engineeringProcessRef: undefined,
  } as const;

  const renderShell = (actions: readonly ActionV1[]): string =>
    renderToStaticMarkup(
      <ViewModeProvider accountId="member">
        <App
          pathname="/overview"
          session={{ kind: "authenticated", metadata }}
          context={context}
          actions={actions}
        />
      </ViewModeProvider>,
    );

  it("默认展开并选中首个获权页签，两类入口权都被拒时整体收起", () => {
    // 有助手读权：默认选中助手页签。
    expect(renderShell(["read-project-business-facts", "read-audit-and-trace"])).toContain(
      'data-panel="agent"',
    );
    // 无助手读权：默认选中待办页签，不渲染助手页签。
    const todoOnly = renderShell(["read-audit-and-trace"]);
    expect(todoOnly).toContain('data-panel="todo"');
    expect(todoOnly).not.toContain('data-dock-tab="agent"');
    // 两类入口权都被拒：停靠区整体收起。
    expect(renderShell([])).toContain('data-panel="closed"');
  });
});
