import { z } from "@riskflow/core/model";

import {
  DOCUMENT_CONVERSION_MAX_BLOCKS,
  ParsedDocumentV1Schema,
  type DocumentInputKindV1,
  type DraftParsedDocumentBodyV1,
  type ParsedDocumentV1,
} from "@riskflow/core/engineering-data/document-conversion";
import type {
  MaterialDocumentConversionInputV1,
  SourceProcessingInputV1,
} from "@riskflow/core/engineering-data/context-source";
import type { ArtifactRefV1 } from "@riskflow/core/artifacts";
import type { JsonValue } from "@riskflow/core/persistence";
import type { ContentArtifactRefV1 } from "@riskflow/contracts/ports";

const positiveSafeInteger = z.number().int().positive().safe();

export const DocumentConversionResourcePolicyV1Schema = z
  .strictObject({
    schemaVersion: z.literal("1"),
    policyRef: z.strictObject({ entityId: z.string().min(1), versionId: z.string().min(1) }),
    maxInputBytes: positiveSafeInteger,
    maxZipEntries: positiveSafeInteger,
    maxZipUncompressedBytes: positiveSafeInteger,
    maxZipCompressionRatio: z.number().finite().positive(),
    maxXmlBytes: positiveSafeInteger,
    maxPdfPages: positiveSafeInteger,
    maxPdfTextItems: positiveSafeInteger,
    maxSheets: positiveSafeInteger,
    maxCells: positiveSafeInteger,
    maxCsvRecords: positiveSafeInteger,
    maxCsvFields: positiveSafeInteger,
    maxOutputBlocks: positiveSafeInteger,
  })
  .superRefine((policy, context) => {
    if (policy.maxZipCompressionRatio < 1) {
      context.addIssue({
        code: "custom",
        path: ["maxZipCompressionRatio"],
        message: "zip compression ratio must be at least one",
      });
    }
    if (policy.maxOutputBlocks > DOCUMENT_CONVERSION_MAX_BLOCKS) {
      context.addIssue({
        code: "custom",
        path: ["maxOutputBlocks"],
        message: "output block limit exceeds the core document limit",
      });
    }
  });
export type DocumentConversionResourcePolicyV1 = z.infer<
  typeof DocumentConversionResourcePolicyV1Schema
>;

export const DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1 = Object.freeze(
  DocumentConversionResourcePolicyV1Schema.parse({
    schemaVersion: "1",
    policyRef: { entityId: "document-conversion-policy", versionId: "1" },
    maxInputBytes: 100 * 1024 * 1024,
    maxZipEntries: 4_096,
    maxZipUncompressedBytes: 400 * 1024 * 1024,
    maxZipCompressionRatio: 200,
    maxXmlBytes: 50 * 1024 * 1024,
    maxPdfPages: 10_000,
    maxPdfTextItems: 1_000_000,
    maxSheets: 256,
    maxCells: 1_000_000,
    maxCsvRecords: 1_000_000,
    maxCsvFields: 10_000,
    maxOutputBlocks: DOCUMENT_CONVERSION_MAX_BLOCKS,
  }),
);

export type DocumentParserInputV1 = {
  readonly inputKind: DocumentInputKindV1;
  readonly mediaType: string;
  readonly format?: "plain" | "markdown";
};

export type DocumentParserContextV1 = DocumentParserInputV1 & {
  readonly source: SourceProcessingInputV1;
};

export type DraftDocumentParserContextV1 = DocumentParserInputV1 & {
  readonly draftRef: Readonly<{ batchId: string; itemId: string }>;
  readonly projectId: string;
  readonly sourceArtifactRef: ContentArtifactRefV1;
  readonly fileName: string;
};

export interface DocumentServiceRawHttpResponseV1 {
  readonly attempt: number;
  readonly httpStatus: number;
  readonly maxBytes: number;
  readonly bytes: Uint8Array;
  readonly trace: JsonValue;
}

export interface PersistedDocumentServiceRawResponseV1 {
  readonly artifactRef: ArtifactRefV1;
  readonly bytes: Uint8Array;
}

export type PersistDocumentServiceRawResponseV1 = (
  response: DocumentServiceRawHttpResponseV1,
) => Promise<PersistedDocumentServiceRawResponseV1>;

export interface DraftDocumentServiceParserRequestV1 {
  readonly kind: "draft";
  readonly draftRef: Readonly<{ batchId: string; itemId: string }>;
  readonly projectId: string;
  readonly sourceArtifactRef: ContentArtifactRefV1;
  readonly inputKind: DraftParsedDocumentBodyV1["inputKind"];
  readonly mediaType: string;
  readonly fileName: string;
  readonly bytes: Uint8Array;
  readonly deadlineAt: string;
  readonly resourcePolicy: DocumentConversionResourcePolicyV1;
  readonly signal: AbortSignal | undefined;
  readonly persistRawResponse: PersistDocumentServiceRawResponseV1;
}

export interface DraftDocumentServiceParserOutcomeV1 {
  readonly parsedBody: DraftParsedDocumentBodyV1;
  readonly additionalParentArtifactRefs: readonly ArtifactRefV1[];
  readonly diagnostic: JsonValue;
}

export interface DraftDocumentServiceParserV1 {
  parseDraft(
    request: DraftDocumentServiceParserRequestV1,
  ): Promise<DraftDocumentServiceParserOutcomeV1>;
}

/** 公共资料的真实绑定解析请求；不携带草稿批次或工程来源身份。 */
export interface MaterialDocumentServiceParserRequestV1 {
  readonly kind: "material";
  readonly binding: MaterialDocumentConversionInputV1;
  readonly inputKind: DraftParsedDocumentBodyV1["inputKind"];
  readonly mediaType: string;
  readonly fileName: string;
  readonly bytes: Uint8Array;
  readonly deadlineAt: string;
  readonly resourcePolicy: DocumentConversionResourcePolicyV1;
  readonly signal: AbortSignal | undefined;
  readonly persistRawResponse: PersistDocumentServiceRawResponseV1;
}

export interface MaterialDocumentServiceParserV1 {
  parseMaterial(
    request: MaterialDocumentServiceParserRequestV1,
  ): Promise<DraftDocumentServiceParserOutcomeV1>;
}

export interface ParseDraftDocumentInputV1 {
  readonly draftRef: Readonly<{ batchId: string; itemId: string }>;
  readonly projectId: string;
  readonly sourceArtifactRef: ContentArtifactRefV1;
  readonly bytes: Uint8Array;
  readonly mediaType: string;
  readonly fileName: string;
  readonly resourcePolicy?: DocumentConversionResourcePolicyV1;
  readonly documentServiceParser?: DraftDocumentServiceParserV1;
  readonly signal?: AbortSignal;
  readonly persistRawResponse?: PersistDocumentServiceRawResponseV1;
}

export interface ParseMaterialDocumentInputV1 {
  readonly binding: MaterialDocumentConversionInputV1;
  readonly bytes: Uint8Array;
  readonly mediaType: string;
  readonly fileName: string;
  readonly resourcePolicy?: DocumentConversionResourcePolicyV1 | undefined;
  readonly timeoutMs?: number | undefined;
  readonly documentServiceParser?:
    DraftDocumentServiceParserV1 | MaterialDocumentServiceParserV1 | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly persistRawResponse?: PersistDocumentServiceRawResponseV1 | undefined;
}

export class DocumentParserError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  readonly sourceSegmentId: string | undefined;
  readonly observedBytes: number | undefined;

  constructor(
    code: string,
    message: string,
    retryable = false,
    sourceSegmentId?: string,
    observedBytes?: number,
  ) {
    super(message);
    this.name = "DocumentParserError";
    this.code = code;
    this.retryable = retryable;
    this.sourceSegmentId = sourceSegmentId;
    this.observedBytes = observedBytes;
  }
}

export const parseResourcePolicy = (
  policy: unknown = DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1,
): DocumentConversionResourcePolicyV1 => DocumentConversionResourcePolicyV1Schema.parse(policy);

export const validateParsedDocument = (value: unknown): ParsedDocumentV1 =>
  ParsedDocumentV1Schema.parse(value);
