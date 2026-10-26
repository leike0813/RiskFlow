import { useEngineering } from "../api/engineering";
import type { KindRef } from "../api/operations";
import { TechnicalDetails } from "../components/TechnicalDetails";

export const DOCUMENT_DELIVERY_LABEL: Record<string, string> = {
  "file-upload": "文件上传",
  "database-snapshot": "数据库快照",
  "api-snapshot": "接口快照",
};

export const documentCategory = (value: string | undefined): string =>
  value === "engineering-document"
    ? "工程资料"
    : value === "monitoring-snapshot"
      ? "监测快照"
      : (value ?? "未登记");

export const documentTime = (value: string | undefined): string =>
  value === undefined ? "未登记" : `${value.slice(0, 19).replace("T", " ")} UTC`;

/** 名称只匹配已读取上下文的精确空间版本。 */
export function DocumentCoverage({ refs }: { refs: readonly KindRef[] | undefined }) {
  const { state } = useEngineering();
  if (refs === undefined || refs.length === 0) return <>覆盖区段未登记</>;
  return (
    <>
      {refs
        .map((ref) =>
          state.kind === "ready"
            ? (state.value.spatialScopes.find(
                (scope) =>
                  scope.spatialScopeRef.reference.entityId === ref.reference.entityId &&
                  scope.spatialScopeRef.reference.versionId === ref.reference.versionId,
              )?.name ?? "名称未登记")
            : "名称未登记",
        )
        .join("、")}
      <TechnicalDetails
        items={refs.map((ref) => ({
          label: "覆盖区段",
          value: `${ref.reference.entityId}@${ref.reference.versionId}`,
        }))}
      />
    </>
  );
}
