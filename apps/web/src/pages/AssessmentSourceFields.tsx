import { randomId } from "../shared/randomId.js";
import { useState } from "react";
import {
  AssessmentSourceFieldFactsV1Schema,
  type RiskInputFactFieldV1,
} from "@riskflow/contracts/ports";
import type { EvidenceReference } from "@riskflow/contracts/common";
import { usePageQuery, useProjectPath } from "../api/engineering";
import {
  listSourceCatalog,
  readSourceSegments,
  type KindRef,
  type SourceCatalogItemView,
} from "../api/operations";
import { Card } from "../components/Card";
import { PageStateView } from "../components/PageStateView";
import { NextPageButton } from "./assessmentResponseShared";

export default function AssessmentSourceFields({
  scope,
  fields,
  onChange,
  onDraftChange,
  evidenceReferences = [],
  onEvidenceChange,
}: {
  readonly scope: KindRef;
  readonly fields: readonly RiskInputFactFieldV1[];
  readonly onChange: (fields: readonly RiskInputFactFieldV1[]) => void;
  readonly onDraftChange: (draft: string) => void;
  readonly evidenceReferences?: readonly EvidenceReference[];
  readonly onEvidenceChange?: (references: readonly EvidenceReference[]) => void;
}) {
  const projectPath = useProjectPath();
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState<string>();
  const [source, setSource] = useState<SourceCatalogItemView | null>(null);
  const [path, setPath] = useState("");
  const [value, setValue] = useState("");
  const [valueType, setValueType] = useState("number");
  const [segmentId, setSegmentId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const directory = usePageQuery(
    (projectId, signal) =>
      open
        ? listSourceCatalog(projectId, { ...(cursor === undefined ? {} : { cursor }) }, signal)
        : Promise.resolve(null),
    [open, cursor],
  );
  const segments = usePageQuery(
    (projectId, signal) =>
      source?.sourceSegmentSetRef === undefined
        ? Promise.resolve(null)
        : readSourceSegments(
            projectId,
            source.sourceSegmentSetRef,
            source.sourceVersionRef,
            signal,
          ),
    [source],
  );
  const selectedSegment =
    segments.state.kind === "ready"
      ? segments.state.value?.segments.find(
          (item) =>
            item.sourceSegmentId === segmentId &&
            item.spatialScopeRefs?.some(
              (ref) => ref.reference.entityId === scope.reference.entityId,
            ),
        )
      : undefined;
  const clear = () => {
    setSource(null);
    setPath("");
    setValue("");
    setValueType("number");
    setSegmentId("");
    setError(null);
    onDraftChange("");
  };
  const edited = () => {
    setError(null);
    // 任一未保存编辑都使已打开的确认失效，包括从一个无效值改到另一个无效值。
    onDraftChange(randomId());
  };
  const add = () => {
    const candidate = {
      documentType: source?.documentType,
      fieldPath: path.split("."),
      value:
        valueType === "number"
          ? value.trim() === ""
            ? Number.NaN
            : Number(value)
          : valueType === "boolean"
            ? value === "true"
              ? true
              : value === "false"
                ? false
                : undefined
            : value,
      evidenceReferences: [
        {
          sourceVersion: source?.sourceVersionRef.reference,
          locator: { sourceSegmentId: selectedSegment?.sourceSegmentId },
        },
      ],
    };
    const parsed = AssessmentSourceFieldFactsV1Schema.safeParse([...fields, candidate]);
    if (!parsed.success || value.trim() === "") {
      setError("请核对字段路径、值类型和证据段；同一资料类型的字段路径不能重复。");
      return;
    }
    onChange(parsed.data);
    clear();
  };
  const addEvidence = () => {
    if (source === null || selectedSegment === undefined || onEvidenceChange === undefined) {
      setError("请选择当前工程空间内的资料段。");
      return;
    }
    const candidate = {
      sourceVersion: source.sourceVersionRef.reference,
      locator: { sourceSegmentId: selectedSegment.sourceSegmentId },
    };
    const duplicate = evidenceReferences.some(
      (reference) =>
        reference.sourceVersion.entityId === candidate.sourceVersion.entityId &&
        reference.sourceVersion.versionId === candidate.sourceVersion.versionId &&
        reference.locator.sourceSegmentId === candidate.locator.sourceSegmentId,
    );
    if (duplicate) {
      setError("该资料段已在评分依据中。");
      return;
    }
    onEvidenceChange([...evidenceReferences, candidate]);
    clear();
    setOpen(false);
  };
  return (
    <Card title="资料字段与评分依据" style={{ marginTop: 16 }}>
      <p className="ar-note">
        按评分配置选择资料中的字段。请查看原资料后填写实际值，资料类型、字段路径及单位应与配置一致；这里保存的是人工声明。
      </p>
      <ul className="ar-ref-list">
        {fields.map((field, index) => (
          <li key={JSON.stringify([field.documentType, field.fieldPath])}>
            {field.documentType} · {field.fieldPath.join(".")}：{String(field.value)}
            <p className="ar-note">
              证据段：
              {field.evidenceReferences.map((ref) => ref.locator.sourceSegmentId).join("、")}
            </p>
            {field.evidenceReferences.map((ref) => (
              <a
                key={JSON.stringify(ref)}
                className="ar-chip"
                target="_blank"
                rel="noreferrer"
                href={projectPath(
                  `projects/documents/${encodeURIComponent(ref.sourceVersion.entityId)}?version=${encodeURIComponent(ref.sourceVersion.versionId)}`,
                )}
              >
                查看证据资料 · v{ref.sourceVersion.versionId}
              </a>
            ))}
            <button
              type="button"
              className="ar-chip"
              onClick={() => onChange(fields.filter((_, i) => i !== index))}
            >
              移除资料字段
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="ar-chip" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "收起资料字段" : "添加资料字段"}
      </button>
      <section aria-label="评分依据">
        <p className="ar-note">
          可直接把本工程资料段加入评分依据，无需填写字段路径或值；评分由系统按正式规则判断。
        </p>
        {evidenceReferences.length === 0 ? (
          <p className="ar-note">尚未选择评分依据。</p>
        ) : (
          <ul className="ar-ref-list">
            {evidenceReferences.map((reference, index) => (
              <li
                key={JSON.stringify(reference)}
                data-supplementary-evidence="true"
                data-source-version={
                  reference.sourceVersion.entityId + "@" + reference.sourceVersion.versionId
                }
                data-segment-id={reference.locator.sourceSegmentId}
              >
                评分依据资料段 · {reference.locator.sourceSegmentId}
                <a
                  className="ar-chip"
                  target="_blank"
                  rel="noreferrer"
                  href={projectPath(
                    `projects/documents/${encodeURIComponent(reference.sourceVersion.entityId)}?version=${encodeURIComponent(reference.sourceVersion.versionId)}`,
                  )}
                >
                  查看资料 · v{reference.sourceVersion.versionId}
                </a>
                {onEvidenceChange !== undefined && (
                  <button
                    type="button"
                    className="ar-chip"
                    onClick={() =>
                      onEvidenceChange(evidenceReferences.filter((_, item) => item !== index))
                    }
                  >
                    移除评分依据
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          className="ar-chip"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? "收起资料选择" : "选择评分依据"}
        </button>
      </section>
      {open && (
        <>
          <PageStateView state={directory.state} title="资料目录" onRetry={directory.retry}>
            {(page) =>
              page === null ? null : (
                <>
                  <label className="ar-form-field">
                    资料版本
                    <select
                      aria-label="资料版本"
                      value={source === null ? "" : JSON.stringify(source.sourceVersionRef)}
                      onChange={(event) => {
                        const selected = page.items.find(
                          (item) => JSON.stringify(item.sourceVersionRef) === event.target.value,
                        );
                        setSource(selected ?? null);
                        setSegmentId("");
                        edited();
                      }}
                    >
                      <option value="">请选择已解析资料</option>
                      {page.items
                        .filter(
                          (item) =>
                            item.parseStatus === "parsed" &&
                            item.accessStatus === "ready" &&
                            item.documentType !== undefined &&
                            item.sourceSegmentSetRef !== undefined,
                        )
                        .map((item) => (
                          <option
                            key={JSON.stringify(item.sourceVersionRef)}
                            value={JSON.stringify(item.sourceVersionRef)}
                          >
                            {item.sourceName ?? item.sourceId} · {item.documentType} · v
                            {item.sourceVersionRef.reference.versionId}
                          </option>
                        ))}
                    </select>
                  </label>
                  <NextPageButton
                    nextCursor={page.nextCursor}
                    onContinue={(next) => {
                      clear();
                      setCursor(next);
                    }}
                  />
                </>
              )
            }
          </PageStateView>
          {source !== null && (
            <>
              <a
                className="ar-chip"
                target="_blank"
                rel="noreferrer"
                href={projectPath(
                  `projects/documents/${encodeURIComponent(source.sourceVersionRef.reference.entityId)}?version=${encodeURIComponent(source.sourceVersionRef.reference.versionId)}`,
                )}
              >
                查看所选资料
              </a>
              <PageStateView state={segments.state} title="资料证据段" onRetry={segments.retry}>
                {(set) =>
                  set === null ? null : (
                    <label className="ar-form-field">
                      证据段
                      <select
                        aria-label="证据段"
                        value={segmentId}
                        onChange={(event) => {
                          setSegmentId(event.target.value);
                          edited();
                        }}
                      >
                        <option value="">请选择当前空间的证据段</option>
                        {set.segments
                          .filter((item) =>
                            item.spatialScopeRefs?.some(
                              (ref) => ref.reference.entityId === scope.reference.entityId,
                            ),
                          )
                          .map((segment) => (
                            <option key={segment.sourceSegmentId} value={segment.sourceSegmentId}>
                              {segment.headingPath.join(" / ") || segment.segmentId}
                              {segment.pageNumber === undefined
                                ? ""
                                : ` · 第${segment.pageNumber}页`}{" "}
                              · {segment.sourceSegmentId}
                            </option>
                          ))}
                      </select>
                    </label>
                  )
                }
              </PageStateView>
              {onEvidenceChange !== undefined && (
                <>
                  <p className="ar-note">评分依据只需来源和当前空间内的资料段。</p>
                  <button
                    type="button"
                    className="ar-chip"
                    disabled={source === null || selectedSegment === undefined}
                    onClick={addEvidence}
                  >
                    加入评分依据
                  </button>
                </>
              )}
              <label className="ar-form-field">
                字段路径
                <input
                  value={path}
                  aria-describedby="source-field-help"
                  onChange={(event) => {
                    setPath(event.target.value);
                    edited();
                  }}
                />
              </label>
              <p id="source-field-help" className="ar-note">
                填写评分配置声明的路径，层级之间用英文句点分隔。
              </p>
              <label className="ar-form-field">
                值类型
                <select
                  aria-label="值类型"
                  value={valueType}
                  onChange={(event) => {
                    setValueType(event.target.value);
                    setValue("");
                    edited();
                  }}
                >
                  <option value="number">数值</option>
                  <option value="string">文本</option>
                  <option value="boolean">布尔值</option>
                </select>
              </label>
              <label className="ar-form-field">
                资料字段值
                {valueType === "boolean" ? (
                  <select
                    aria-label="资料字段值"
                    value={value}
                    onChange={(event) => {
                      setValue(event.target.value);
                      edited();
                    }}
                  >
                    <option value="">请选择</option>
                    <option value="true">是</option>
                    <option value="false">否</option>
                  </select>
                ) : (
                  <input
                    type={valueType === "number" ? "number" : "text"}
                    step="any"
                    value={value}
                    onChange={(event) => {
                      setValue(event.target.value);
                      edited();
                    }}
                  />
                )}
              </label>
              {error !== null && <p role="alert">{error}</p>}
              <button type="button" className="ar-chip" onClick={add}>
                保存资料字段
              </button>
            </>
          )}
          <button type="button" className="ar-chip" onClick={clear}>
            放弃本次字段编辑
          </button>
        </>
      )}
    </Card>
  );
}
