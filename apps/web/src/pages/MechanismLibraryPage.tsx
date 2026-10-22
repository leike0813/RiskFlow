import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { clientError } from "../api/client";
import AppShell from "../components/AppShell";
import { AssociatedObjects } from "../components/AssociatedObjects";
import { Card } from "../components/Card";
import { DataTable, type DataTableColumn } from "../components/DataTable";
import { EvidenceLink } from "../components/EvidenceLink";
import { PageStateView } from "../components/PageStateView";
import { SectionTabs } from "../components/SectionTabs";
import { VersionTag } from "../components/VersionTag";
import { useEngineering, usePageQuery } from "../api/engineering";
import {
  type GovernanceBodyView,
  type GovernanceLifecycleStatus,
  type KindRef,
  type MechanismView,
} from "../api/operations";
import {
  KNOWLEDGE_ROUTE_TITLES_V1,
  LifecycleFilters,
  LifecycleTag,
  knowledgeTabs,
  lifecycleStatusOf,
  readGovernanceDetail,
  readEntryParam,
  readExactGovernanceBody,
  readExactSelection,
  useGovernanceCatalog,
} from "./knowledgeShared";
import "./MechanismLibraryPage.css";

const columns: DataTableColumn[] = [
  {
    key: "definitionRef",
    title: "定义标识",
    render: (row) => (
      <span className="mono">
        {(row.definitionRef as { reference: { entityId: string } }).reference.entityId}
      </span>
    ),
  },
  {
    key: "lifecycleStatus",
    title: "审核状态",
    width: 100,
    render: (row) => <LifecycleTag status={row.lifecycleStatus as GovernanceLifecycleStatus} />,
  },
  {
    key: "currentReleaseRef",
    title: "当前发布",
    width: 140,
    render: (row) => {
      const release = row.currentReleaseRef as
        { reference: { entityId: string; versionId: string } } | undefined;
      return release === undefined ? "—" : <VersionTag>{release.reference.versionId}</VersionTag>;
    },
  },
  { key: "updatedAt", title: "更新时间", width: 170 },
];

/** 机理详情的统一事实：正文、精确引用、治理状态与定义身份。 */
interface GovernanceDetailView {
  readonly body: GovernanceBodyView;
  readonly subjectRef: KindRef;
  readonly status: GovernanceLifecycleStatus;
  readonly definitionRef: KindRef;
}

interface ExplicitMechanismSelection {
  readonly release: GovernanceDetailView;
  readonly entryId?: string;
}

export default function MechanismLibraryPage() {
  const { selector } = useEngineering();
  const [searchParams] = useSearchParams();
  const releases = searchParams.getAll("release");
  const releaseVersions = searchParams.getAll("releaseVersion");
  const entryIds = searchParams.getAll("entry");
  // 任一同名参数出现即进入精确发布分支；参数不完整由该分支拒绝，不回退目录或当前发布。
  const explicit = releases.length > 0 || releaseVersions.length > 0 || entryIds.length > 0;

  return (
    <AppShell
      activeNav="knowledge"
      agentContext={selector.projectId === null ? [] : [selector.projectId]}
    >
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">{KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/mechanisms"]}</h1>
            <p className="page-subtitle">风险机理条目及其与工序、监测指标的关联（只读）</p>
          </div>
        </header>

        <SectionTabs items={knowledgeTabs} />

        {explicit ? (
          <ExplicitMechanismView
            releases={releases}
            releaseVersions={releaseVersions}
            entryIds={entryIds}
          />
        ) : (
          <MechanismCatalog />
        )}
      </div>
    </AppShell>
  );
}

/**
 * 精确发布选择：直接读取给定 `release/releaseVersion` 并定位 `entry`，
 * 不读定义目录或当前发布集合；缺项、重复、空值、错版和无权一律安全拒绝。
 */
function ExplicitMechanismView({
  releases,
  releaseVersions,
  entryIds,
}: {
  readonly releases: readonly string[];
  readonly releaseVersions: readonly string[];
  readonly entryIds: readonly string[];
}) {
  const [searchParams] = useSearchParams();
  const selectionKey = JSON.stringify([releases, releaseVersions, entryIds]);
  const { state, retry } = usePageQuery<ExplicitMechanismSelection>(
    async (projectId, signal) => {
      // 成套选择：发布与修订两套互斥，缺项、重复、空值与错版一律安全拒绝。
      const selection = readExactSelection(searchParams);
      const exact = await readExactGovernanceBody(projectId, selection, "risk-mechanism", signal);
      if (exact === null) throw clientError("NOT_FOUND");
      const body = exact.body;
      if (body.definitionType !== "risk-mechanism") throw clientError("NOT_FOUND");
      const entryId = readEntryParam(searchParams);
      const detail: GovernanceDetailView = {
        body: exact.body,
        subjectRef: exact.ref,
        status:
          exact.deactivatedAt === undefined ? ("published" as const) : ("deactivated" as const),
        definitionRef: {
          kind: "knowledge-definition",
          reference: {
            entityId: exact.ref.reference.entityId,
            versionId: exact.ref.reference.versionId,
          },
        },
      };
      if (entryId === undefined) return { release: detail };
      if (!body.mechanisms.some((mechanism) => mechanism.mechanismId === entryId)) {
        throw clientError("NOT_FOUND");
      }
      return { release: detail, entryId };
    },
    [selectionKey],
  );

  return (
    <PageStateView
      state={state}
      title="机理条目"
      emptyMessage="该发布版本不含机理条目"
      forbiddenHint="当前角色不具备该机理发布版本的读取权限，或该地址不是有效的机理选择"
      onRetry={retry}
    >
      {({ release, entryId }) => (
        <MechanismDetail detail={release} {...(entryId === undefined ? {} : { entry: entryId })} />
      )}
    </PageStateView>
  );
}

/** 无显式选择时的原有目录浏览：定义目录、当前发布版本与筛选保持不变。 */
function MechanismCatalog() {
  const [statusFilter, setStatusFilter] = useState<GovernanceLifecycleStatus | undefined>(
    undefined,
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const list = useGovernanceCatalog("risk-mechanism", statusFilter);

  const selectedItem =
    list.state.kind === "ready"
      ? (list.state.value.items.find(
          (item) => item.definitionRef.reference.entityId === selectedId,
        ) ?? list.state.value.items[0])
      : undefined;

  const detail = usePageQuery<GovernanceDetailView | null>(
    async (projectId, signal) => {
      if (selectedItem === undefined) return null;
      const value = await readGovernanceDetail(projectId, selectedItem, signal);
      if (value === null) return null;
      return {
        body: value.body,
        subjectRef: "releaseRef" in value ? value.releaseRef : value.revisionRef,
        status: lifecycleStatusOf(value),
        definitionRef: value.definitionRef,
      };
    },
    [
      selectedItem?.definitionRef.reference.entityId,
      selectedItem?.currentReleaseRef?.reference.versionId,
      selectedItem?.currentRevisionRef?.reference.versionId,
    ],
  );

  return (
    <>
      <LifecycleFilters value={statusFilter} onChange={setStatusFilter} className="kme-filters" />

      <PageStateView
        state={list.state}
        title="机理条目"
        emptyMessage="当前筛选下无机理条目"
        forbiddenHint="当前角色不具备知识库读取权限"
        onRetry={list.retry}
      >
        {(page) => (
          <div className="kme-layout">
            <Card title="机理条目" extra={`共 ${page.totalCount} 条`}>
              <DataTable
                columns={columns}
                rows={page.items.map((item) => ({ ...item }))}
                onRowClick={(row) =>
                  setSelectedId(
                    (row.definitionRef as { reference: { entityId: string } }).reference.entityId,
                  )
                }
              />
              {page.nextCursor !== undefined && (
                <div className="kme-pager">
                  <button
                    type="button"
                    className="kme-more"
                    onClick={() => list.setCursor(page.nextCursor)}
                  >
                    继续下一页
                  </button>
                </div>
              )}
            </Card>

            {selectedItem !== undefined && (
              <PageStateView
                state={detail.state}
                title="条目详情"
                emptyMessage="该定义暂无可读版本"
                onRetry={detail.retry}
              >
                {(value) =>
                  value === null ? (
                    <Card title="条目详情">
                      <div className="kme-empty">该定义暂无可读版本</div>
                    </Card>
                  ) : (
                    <MechanismDetail detail={value} />
                  )
                }
              </PageStateView>
            )}
          </div>
        )}
      </PageStateView>
    </>
  );
}

function MechanismDetail({
  detail,
  entry,
}: {
  readonly detail: GovernanceDetailView;
  readonly entry?: string;
}) {
  const versionRef = detail.subjectRef;
  const mechanisms = detail.body.definitionType === "risk-mechanism" ? detail.body.mechanisms : [];
  // 精确条目只展示该条目；无显式条目时保持原版本全部条目的浏览行为。
  const shown =
    entry === undefined
      ? mechanisms
      : mechanisms.filter((mechanism) => mechanism.mechanismId === entry);
  return (
    <>
      <Card
        title={`${detail.definitionRef.reference.entityId}`}
        extra={
          <>
            <LifecycleTag status={detail.status} />
            <VersionTag>{versionRef.reference.versionId}</VersionTag>
          </>
        }
      >
        {shown.length === 0 ? (
          <div className="kme-empty">该版本不含机理条目</div>
        ) : (
          shown.map((mechanism) => (
            <MechanismCard key={mechanism.mechanismId} mechanism={mechanism} />
          ))
        )}
      </Card>
      <AssociatedObjects subjectRef={versionRef} />
    </>
  );
}

function MechanismCard({ mechanism }: { mechanism: MechanismView }) {
  return (
    <div className="kme-detail-grid">
      <div className="kme-field">
        <div className="kme-field-label">机理条目</div>
        <div className="kme-field-value mono">{mechanism.mechanismId}</div>
      </div>
      <div className="kme-field">
        <div className="kme-field-label">机理类型</div>
        <div className="kme-field-value">{mechanism.mechanismType}</div>
      </div>
      <div className="kme-field">
        <div className="kme-field-label">适用工序</div>
        <div className="kme-tags">
          {mechanism.nodeIds.map((node) => (
            <span key={node} className="kme-tag">
              {node}
            </span>
          ))}
        </div>
      </div>
      <div className="kme-field">
        <div className="kme-field-label">地质水文适用</div>
        <div className="kme-field-value">{mechanism.applicability.stratumCondition.join("、")}</div>
      </div>
      <div className="kme-field kme-field--full">
        <div className="kme-field-label">触发条件</div>
        <div className="kme-field-value">
          {mechanism.triggeringFactors.join("；")}
          {mechanism.preconditions.length > 0 && `（前提：${mechanism.preconditions.join("；")}）`}
        </div>
      </div>
      <div className="kme-field">
        <div className="kme-field-label">监测征兆</div>
        <div className="kme-tags">
          {mechanism.monitoringIndicators.map((indicator) => (
            <span key={indicator} className="kme-tag">
              {indicator}
            </span>
          ))}
        </div>
      </div>
      <div className="kme-field">
        <div className="kme-field-label">风险事件表达</div>
        <div className="kme-field-value">{mechanism.consequences.join("；")}</div>
      </div>
      <div className="kme-field kme-field--full">
        <div className="kme-field-label">证据定位</div>
        <div className="kme-evidence-list">
          {mechanism.evidence.map((reference) => (
            <EvidenceLink
              key={reference.sourceSegmentId}
              segmentId={reference.sourceSegmentId}
              sourceVersionRef={reference.sourceVersionRef}
              referencedBy={mechanism.mechanismId}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
