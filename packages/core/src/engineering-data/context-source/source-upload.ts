import type { SourceFileUploadRequestV1 } from "@riskflow/contracts/engineering-workspace";
import type { EngineeringDataApplyResultV1 } from "@riskflow/contracts/ports";

export interface SourceFileUploadPortV1 {
  upload(
    request: SourceFileUploadRequestV1 & {
      readonly projectId: string;
      readonly sessionToken: string;
    },
  ): Promise<EngineeringDataApplyResultV1>;
}
