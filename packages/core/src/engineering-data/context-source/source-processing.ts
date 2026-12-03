import type {
  SourceProcessingCommandV1,
  SourceProcessingCommandResultV1,
  SourceProcessingQueryV1,
  SourceProcessingViewV1,
} from "@riskflow/contracts/engineering-workspace";

type SessionScope = { readonly projectId: string; readonly sessionToken: string };
export interface SourceProcessingPortV1 {
  read(request: SourceProcessingQueryV1 & SessionScope): Promise<{
    readonly kind: "succeeded";
    readonly result: SourceProcessingViewV1;
  }>;
  execute(
    request: SourceProcessingCommandV1 & SessionScope,
  ): Promise<SourceProcessingCommandResultV1>;
}
