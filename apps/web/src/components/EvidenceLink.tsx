import type {
  FileEvidenceReferenceV2,
  PersistedEvidenceReference,
} from "@riskflow/contracts/common";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useEngineering, useProjectPath } from "../api/engineering";
import { readSourceDocument } from "../api/documentWorkspace";
import { pages } from "../app/pageAddressTable";
import { TechnicalDetails } from "./TechnicalDetails";
import { Icon } from "./icons";
import { useEvidence, type EvidenceTarget } from "./EvidenceDrawer";
import "./EvidenceLink.css";

function ProjectFileLink({ evidence }: { evidence: FileEvidenceReferenceV2 }) {
  const {
    selector: { projectId },
  } = useEngineering();
  const path = useProjectPath();
  const navigate = useNavigate();
  const [status, setStatus] = useState<"idle" | "loading" | "failed">("idle");
  if (!projectId) return null;
  const open = async () => {
    setStatus("loading");
    const { originalRef, parseResultRef, locator } = evidence;
    try {
      const source = await readSourceDocument(projectId, {
        kind: "file-source",
        originalRef,
        parseResultRef,
      });
      if (source.kind !== "file-source") throw new Error();
      const { entityId, versionId } = source.sourceVersionRef.reference;
      const query = new URLSearchParams({
        version: versionId,
        view: "compare",
        segment: locator.sourceSegmentId,
        parseId: parseResultRef.reference.entityId,
        parseVersion: parseResultRef.reference.versionId,
      });
      if (locator.location.kind === "document" && locator.location.pageNumber)
        query.set("page", String(locator.location.pageNumber));
      navigate(path(pages.S2.path + "/" + encodeURIComponent(entityId) + "?" + query));
    } catch {
      setStatus("failed");
    }
  };
  return (
    <>
      <button
        className="evidence-link"
        type="button"
        disabled={status === "loading"}
        onClick={open}
      >
        查看原件与解析段落
      </button>
      {status === "failed" && (
        <span role="alert">无法打开该版本，请项目管理员核对来源及读取权限。</span>
      )}
    </>
  );
}

export function FrozenEvidenceLink({
  evidence,
  referencedBy,
}: {
  evidence: PersistedEvidenceReference;
  referencedBy?: string;
}) {
  if (!("kind" in evidence))
    return (
      <EvidenceLink
        segmentId={evidence.locator.sourceSegmentId}
        sourceVersionRef={evidence.sourceVersion}
        {...(referencedBy === undefined ? {} : { referencedBy })}
      />
    );
  if (evidence.kind === "project-rule-clause") return <span>条款 {evidence.clauseId}</span>;
  if (evidence.kind !== "file") {
    const delivery = evidence.deliveryRef.reference;
    return (
      <div>
        {evidence.kind === "manual" ? "手工记录" : "接口记录"} · {evidence.recordKey}
        <TechnicalDetails
          items={[{ label: "交付版本", value: `${delivery.entityId} · ${delivery.versionId}` }]}
        />
      </div>
    );
  }
  const { entityId, versionId } = evidence.originalRef.reference;
  const parse = evidence.parseResultRef.reference;
  const { location, sourceSegmentId } = evidence.locator;
  return (
    <div>
      {location.kind === "table" &&
        `${location.sheet} 第 ${location.rowRange.start}–${location.rowRange.end} 行，第 ${location.columnRange.start}–${location.columnRange.end} 列`}
      {location.kind === "document" &&
        (location.pageNumber
          ? `第 ${location.pageNumber} 页`
          : location.headingPath.join(" / ") || "文档段落")}
      {location.kind === "record" && `${location.dataset} · ${location.stableRecordKey}`}
      {location.kind === "text" &&
        `正文位置 ${location.offsetRange.start}–${location.offsetRange.end}`}
      <ProjectFileLink evidence={evidence} />
      <TechnicalDetails
        items={[
          { label: "原件版本", value: `${entityId} · ${versionId}` },
          { label: "解析版本", value: `${parse.entityId} · ${parse.versionId}` },
          { label: "资料段", value: sourceSegmentId },
        ]}
      />
    </div>
  );
}

/** 证据引用入口：文档图标 + 等宽资料段标识 + 名称，点击打开证据抽屉 */
export function EvidenceLink({
  segmentId,
  name,
  sourceVersionRef,
  referencedBy,
  onOpen,
}: {
  segmentId: string;
  name?: string;
  /** 提供后经真实 evidence-access 查询呈现定位；缺省为旧静态原型路径（C33–C35 域）。 */
  sourceVersionRef?: EvidenceTarget["sourceVersionRef"];
  referencedBy?: string;
  /**
   * 宿主自带依据抽屉时由宿主承载打开动作（如识别读面的侧滑依据抽屉）；
   * 缺省走全局证据抽屉。两条路径共用同一读取与脱敏两态。
   */
  onOpen?: (target: EvidenceTarget) => void;
}) {
  const { openEvidence } = useEvidence();
  return (
    <button
      type="button"
      className="evidence-link"
      data-evidence-link="true"
      onClick={() => {
        const target: EvidenceTarget = {
          segmentId,
          ...(name === undefined ? {} : { name }),
          ...(sourceVersionRef === undefined ? {} : { sourceVersionRef }),
          ...(referencedBy === undefined ? {} : { referencedBy }),
        };
        if (onOpen !== undefined) {
          onOpen(target);
          return;
        }
        openEvidence(target);
      }}
      title="查看证据定位"
    >
      <Icon name="doc" size={14} />
      <span className="evidence-link-name">{name ?? "查看资料证据"}</span>
    </button>
  );
}
