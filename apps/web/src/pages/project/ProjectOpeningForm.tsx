import { randomId } from "../../shared/randomId.js";
import { ProjectBusinessRevisionV1Schema } from "@riskflow/contracts/engineering-workspace";
import "./ProjectWorkspace.css";

export interface ProjectOpeningAccountOptionV1 {
  readonly accountRef: { readonly entityId: string; readonly versionId: string };
  readonly displayName: string;
  readonly loginName: string;
  readonly status: string;
}

export interface ProjectOpeningInputV1 {
  readonly projectId: string;
  readonly name: string;
  readonly initialRiskManagerAccountId: string;
}

export interface ProjectOpeningFormPropsV1 {
  readonly accounts: readonly ProjectOpeningAccountOptionV1[];
  readonly disabled?: boolean;
  readonly disabledHint?: string | undefined;
  readonly draft: ProjectOpeningInputV1;
  readonly onDraftChange: (draft: ProjectOpeningInputV1) => void;
  readonly onSubmit: (input: ProjectOpeningInputV1) => void;
}

export const newProjectDraft = (): ProjectOpeningInputV1 => ({
  projectId: `project-${randomId()}`,
  name: "",
  initialRiskManagerAccountId: "",
});

export function ProjectOpeningForm({
  accounts,
  disabled = false,
  disabledHint,
  draft,
  onDraftChange,
  onSubmit,
}: ProjectOpeningFormPropsV1) {
  const active = accounts.filter((account) => account.status === "active");
  const manager = active.find(
    (account) => account.accountRef.entityId === draft.initialRiskManagerAccountId,
  );
  return (
    <div className="pjwf-form">
      <div className="pjwf-field">
        <label htmlFor="pjwf-opening-name">工程名称</label>
        <input
          id="pjwf-opening-name"
          required
          maxLength={ProjectBusinessRevisionV1Schema.shape.name.maxLength ?? undefined}
          value={draft.name}
          onChange={(event) => onDraftChange({ ...draft, name: event.target.value })}
        />
      </div>
      <div className="pjwf-field">
        <label htmlFor="pjwf-initial-manager">初始工程风险负责人</label>
        <select
          id="pjwf-initial-manager"
          value={manager?.accountRef.entityId ?? ""}
          onChange={(event) =>
            onDraftChange({
              ...draft,
              initialRiskManagerAccountId: event.target.value,
            })
          }
        >
          <option value="">请选择系统账号</option>
          {active.map((account) => (
            <option key={account.accountRef.entityId} value={account.accountRef.entityId}>
              {account.displayName}（{account.loginName}）
            </option>
          ))}
        </select>
        {active.length === 0 ? (
          <p className="pjwf-note" role="status">
            尚无可用负责人账号。请先在上方“创建账号”登记负责人；本表单已填写的工程名称会保留，创建完成后回到这里选择负责人。
          </p>
        ) : manager === undefined ? (
          <p className="pjwf-note" role="status">
            请选择初始工程风险负责人后再开通；开通后可继续添加其他成员。
          </p>
        ) : null}
      </div>
      <button
        type="button"
        className="pjwf-primary"
        disabled={disabled || !draft.name.trim() || !manager}
        title={disabled ? disabledHint : undefined}
        onClick={() => onSubmit({ ...draft, name: draft.name.trim() })}
      >
        开通工程
      </button>
    </div>
  );
}
