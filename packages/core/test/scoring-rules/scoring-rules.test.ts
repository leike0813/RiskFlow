import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import type { KnowledgeReleaseRefV1, KnowledgeRevisionRefV1 } from "@riskflow/contracts/ports";

import {
  ASSESSMENT_CONFIGURATION_DEFINITION_TYPES_V1,
  type AssessmentConfigurationDefinitionTypeV1,
} from "../../src/assessment-config/index.js";
import {
  AssessmentBasisReleaseSetMembersV1Schema,
  AssessmentBasisReleaseSetReadResultV1Schema,
  ReadAssessmentBasisReleaseSetV1Schema,
  ScoringRuleAuthoringCandidateV1Schema,
  ScoringRuleConfigurationPackageV1Schema,
  StructuredScoringRuleDocumentV1Schema,
  applicableRuleSetDocumentDigest,
  assembleApplicableRuleSet,
  assertScoringRuleMembersMatchApplicableRuleSet,
  bindScoringRuleRelationsToRevision,
  buildAssessmentBasisMembers,
  detectRuleRelations,
  evaluateScoringRule,
  materializeScoringRuleDocument,
  normalizeGradeIntervals,
  normalizeScoringThresholds,
  projectApplicableRuleSetMembers,
  structuredScoringRuleDocumentDigest,
  validateScoringRuleOperations,
  validateScoringRuleConfigurationPackage,
  validateProjectCompiledScoringRules,
  validateProjectScoringCandidates,
  scoringRuleFailureFrom,
  scoringRuleRelationCandidate,
  type ApplicableRuleSetDocumentV1,
  type AssessmentBasisReleaseSetMemberV1,
  type ScoringRuleRelationCandidateV1,
  type StructuredScoringRuleDocumentV1,
} from "../../src/scoring-rules/index.js";
import {
  REAL_STANDARD_SEGMENT_ID,
  REAL_STANDARD_SOURCE_VERSION,
  SCORING_RULES_FIXTURE_CONFIGURATION_SET_REF,
  SCORING_RULES_FIXTURE_INDICATOR_IDS,
  SCORING_RULES_FIXTURE_PROJECT_REVISION,
  SECOND_STANDARD_SOURCE_VERSION,
  makeApplicabilityConditions,
  makeScoringRule,
  makeScoringRuleCandidate,
  makeScoringRuleDocument,
  makeScoringRuleSourceBinding,
  makeScoringRulesFixtureManifest,
  makeScoringRulesFixturePolicy,
  scoringRulesFixtureAgentTaskRef,
} from "./fixture.js";
import {
  GB50911_CLAUSE_SEGMENT_ID,
  GB50911_CLAUSES,
  GB50911_CONTROL_VALUES,
  GB50911_EXCEPTIONS,
  GB50911_FIXTURE,
  GB50911_INDICATOR_ITEMS,
  GB50911_SOFT_SOIL_BANDS,
  GB50911_SOURCE_METADATA,
  GB50911_STANDARD,
  GB50911_STIFF_SOIL_BANDS,
} from "./standard-fixture.js";
import {
  RuleClauseInventoryV1Schema,
  RuleCompilationManifestV1Schema,
} from "@riskflow/contracts/project-rules";

describe("工程编制评分的真实条款来源", () => {
  const ref = (entityId: string) => ({ entityId, versionId: "1" });
  const artifact = (id: string) => ({ kind: "content-artifact" as const, reference: ref(id) });
  const source = {
    kind: "user-supplement" as const,
    sourceId: "user-rule",
    proposedBy: "owner",
    content: "合成补充要求，待甲方复核",
    confirmed: true,
    recordedAt: "2030-01-01T00:00:00Z",
  };
  const inventory = RuleClauseInventoryV1Schema.parse({
    schemaVersion: "1",
    reference: ref("inventory"),
    projectId: "project",
    projectRevisionRef: SCORING_RULES_FIXTURE_PROJECT_REVISION,
    applicabilitySnapshotRef: {
      kind: "applicability-metadata-snapshot",
      reference: ref("applicability"),
    },
    sources: [source],
    clauses: [
      {
        clauseId: "A",
        sourceId: source.sourceId,
        chapter: "A",
        requirement: source.content,
        evidence: [],
        scopeIds: ["A"],
        mandatory: false,
        applicability: { status: "applicable" },
      },
    ],
    changes: [],
  });
  const manifest = RuleCompilationManifestV1Schema.parse({
    projectRevisionRef: inventory.projectRevisionRef,
    applicabilitySnapshotRef: inventory.applicabilitySnapshotRef,
    sources: inventory.sources,
    scopes: [
      {
        scopeId: "A",
        processNodeIds: ["process"],
        spatialScopeRefs: [{ kind: "spatial-scope", reference: ref("scope") }],
        purposes: ["objective-scoring"],
      },
    ],
    selection: {
      spatialScopeRefs: [{ kind: "spatial-scope", reference: ref("scope") }],
      materialRoles: ["project-fact"],
      selectedMaterialIds: [],
      catalogRevision: 1,
    },
  });
  const locator = {
    kind: "project-rule-clause" as const,
    clauseInventoryRef: inventory.reference,
    clauseId: "A",
  };
  const compilation = {
    kind: "project-rule-compilation" as const,
    sessionRef: { kind: "rule-compilation-session" as const, reference: ref("session") },
    draftRef: { kind: "project-rule-draft" as const, reference: ref("draft") },
    clauseInventoryRef: inventory.reference,
    clauseInventoryArtifactRef: artifact("inventory-body"),
    inputManifestRef: artifact("manifest"),
    agentTaskRef: {
      ...scoringRulesFixtureAgentTaskRef,
      taskType: "project-rule-compilation" as const,
    },
    validationArtifactRef: artifact("validation"),
  };
  const rule = makeScoringRule({ evidenceLocator: locator });
  const document = StructuredScoringRuleDocumentV1Schema.parse({
    schemaVersion: "2",
    projectRevisionRef: inventory.projectRevisionRef,
    configurationSetRef: SCORING_RULES_FIXTURE_CONFIGURATION_SET_REF,
    compatibilityRef: ref("compatibility"),
    scoringPolicyRef: ref("scoring-policy"),
    compilation,
    members: [
      {
        rule,
        binding: {
          ...compilation,
          sourceIds: [source.sourceId],
          sources: [source],
          evidenceReferences: [locator],
        },
      },
    ],
  });
  const baseDocument = makeScoringRuleDocument({
    members: [
      {
        rule: makeScoringRule({ ruleId: "rule-retained-a" }),
        binding: makeScoringRuleSourceBinding(),
      },
      {
        rule: makeScoringRule({ ruleId: "rule-retained-b" }),
        binding: makeScoringRuleSourceBinding(),
      },
    ],
  });
  const candidate = {
    rule,
    sourceIds: [source.sourceId],
    clauseId: "A",
  };
  const reasonCodeFor = (run: () => unknown) => {
    try {
      run();
    } catch (error) {
      return scoringRuleFailureFrom(error)?.reasonCode;
    }
    return undefined;
  };
  const validateCompiled = (
    currentDocument: StructuredScoringRuleDocumentV1,
    baselineDocument: StructuredScoringRuleDocumentV1,
  ) =>
    validateProjectCompiledScoringRules({
      document: currentDocument,
      inventory,
      manifest,
      indicatorIds: SCORING_RULES_FIXTURE_INDICATOR_IDS,
      baseDocument: baselineDocument,
    });
  const compiledWith = (members: StructuredScoringRuleDocumentV1["members"]) =>
    StructuredScoringRuleDocumentV1Schema.parse({ ...document, members });
  it("无发布引用即可校验评分候选并返回精确正文", () => {
    const result = validateProjectScoringCandidates({
      candidates: [candidate],
      inventory,
      manifest,
      indicatorIds: SCORING_RULES_FIXTURE_INDICATOR_IDS,
    });
    expect(result.get(JSON.stringify([rule.ruleId, rule.ruleVersion.versionId]))).toEqual(rule);
  });
  it("候选拒绝错条款版本、未确认补充、未知指标与重叠等级", () => {
    const validate = (overrides: {
      rule?: typeof rule;
      inventory?: typeof inventory;
      manifest?: typeof manifest;
    }) =>
      validateProjectScoringCandidates({
        candidates: [{ ...candidate, rule: overrides.rule ?? rule }],
        inventory: overrides.inventory ?? inventory,
        manifest: overrides.manifest ?? manifest,
        indicatorIds: SCORING_RULES_FIXTURE_INDICATOR_IDS,
      });
    const unconfirmed = { ...source, confirmed: false };
    expect(
      reasonCodeFor(() =>
        validate({
          inventory: { ...inventory, reference: { ...inventory.reference, versionId: "2" } },
        }),
      ),
    ).toBe("scoring-rule-evidence-unverified");
    expect(
      reasonCodeFor(() =>
        validate({
          inventory: { ...inventory, sources: [unconfirmed] },
          manifest: { ...manifest, sources: [unconfirmed] },
        }),
      ),
    ).toBe("scoring-rule-source-excluded");
    expect(
      reasonCodeFor(() => validate({ rule: { ...rule, indicatorItem: "indicator-unknown" } })),
    ).toBe("scoring-rule-indicator-unknown");
    expect(
      reasonCodeFor(() =>
        validate({
          rule: {
            ...rule,
            gradeIntervals: [
              { grade: "grade-low", lowerBound: 0, upperBound: 2.5 },
              { grade: "grade-high", lowerBound: 2, upperBound: 5 },
            ],
          },
        }),
      ),
    ).toBe("scoring-rule-grade-invalid");
  });
  it("文本依据不伪造文件定位，评分沿用原求值", () => {
    expect(() =>
      validateProjectCompiledScoringRules({
        document,
        inventory,
        manifest,
        indicatorIds: SCORING_RULES_FIXTURE_INDICATOR_IDS,
      }),
    ).not.toThrow();
    expect(document.members[0]!.binding).not.toHaveProperty("sourceVersionRef");
    expect(document.members[0]!.rule.evidenceLocator).not.toHaveProperty("sourceSegmentId");
    expect(evaluateScoringRule(document.members[0]!.rule, 25)).toEqual(
      evaluateScoringRule(makeScoringRule(), 25),
    );
  });
  it("完整保留基线成员并按本次编制接收同 ID 的新正文", () => {
    const currentMember = document.members[0]!;
    const preserved = compiledWith([...document.members, ...baseDocument.members]);
    expect(() => validateCompiled(preserved, baseDocument)).not.toThrow();

    const replacement = compiledWith([
      {
        rule: makeScoringRule({
          ruleId: "rule-retained-a",
          indicatorItem: SCORING_RULES_FIXTURE_INDICATOR_IDS[1]!,
          evidenceLocator: locator,
        }),
        binding: currentMember.binding,
      },
      baseDocument.members[1]!,
    ]);
    expect(() => validateCompiled(replacement, baseDocument)).not.toThrow();
  });
  it("保留成员仍须属于本次冻结指标集合", () => {
    expect(
      reasonCodeFor(() =>
        validateProjectCompiledScoringRules({
          document: compiledWith([...document.members, ...baseDocument.members]),
          inventory,
          manifest,
          indicatorIds: [],
          baseDocument,
          baseRules: baseDocument.members.map((member) => member.rule),
        }),
      ),
    ).toBe("scoring-rule-indicator-unknown");
  });
  it.each([
    {
      name: "缺少基线成员",
      members: [document.members[0]!, baseDocument.members[0]!],
      reasonCode: "scoring-rule-content-invalid",
    },
    {
      name: "伪造保留成员的来源",
      members: [
        document.members[0]!,
        {
          ...baseDocument.members[0]!,
          binding: {
            ...baseDocument.members[0]!.binding,
            cleaningResultArtifactRef: artifact("other-cleaning"),
          },
        },
        baseDocument.members[1]!,
      ],
      reasonCode: "scoring-rule-evidence-unverified",
    },
    {
      name: "伪造保留成员的正文",
      members: [
        document.members[0]!,
        {
          ...baseDocument.members[0]!,
          rule: {
            ...baseDocument.members[0]!.rule,
            applicabilityConditions: makeApplicabilityConditions({
              engineeringStage: ["other-stage"],
            }),
          },
        },
        baseDocument.members[1]!,
      ],
      reasonCode: "scoring-rule-evidence-unverified",
    },
    {
      name: "漂移本次编制来源",
      members: [
        {
          ...document.members[0]!,
          binding: {
            ...document.members[0]!.binding,
            validationArtifactRef: artifact("other-validation"),
          },
        },
        ...baseDocument.members,
      ],
      reasonCode: "scoring-rule-artifact-mismatch",
    },
  ])("基线成员仅按完整深等价保留：$name", ({ members, reasonCode }) => {
    const compiled = compiledWith([...members]);
    expect(reasonCodeFor(() => validateCompiled(compiled, baseDocument))).toBe(reasonCode);
  });
  it("文件依据固定真实原件与解析，重复或错配来源不能替代条款证据", () => {
    const fileSource = {
      kind: "project-fact" as const,
      sourceId: "file-rule",
      metadataRevision: 1,
      originalRef: { kind: "material-original" as const, reference: ref("original") },
      parseResultRef: { kind: "material-parse-result" as const, reference: ref("parse") },
      evidence: [],
    };
    const evidence = {
      kind: "file" as const,
      originalRef: fileSource.originalRef,
      parseResultRef: fileSource.parseResultRef,
      locator: {
        sourceSegmentId: "real-segment",
        location: { kind: "document" as const, headingPath: ["A"] },
      },
    };
    const frozenSource = { ...fileSource, evidence: [evidence] };
    const frozenInventory = {
      ...inventory,
      sources: [frozenSource],
      clauses: inventory.clauses.map((clause) => ({
        ...clause,
        sourceId: frozenSource.sourceId,
        evidence: [evidence],
      })),
    };
    const frozenManifest = { ...manifest, sources: [frozenSource] };
    const compiled = StructuredScoringRuleDocumentV1Schema.parse({
      ...document,
      members: [
        {
          rule,
          binding: {
            ...compilation,
            sourceIds: [frozenSource.sourceId],
            sources: [frozenSource],
            evidenceReferences: [locator, evidence],
          },
        },
      ],
    });
    const validate = (currentInventory = frozenInventory) =>
      validateProjectCompiledScoringRules({
        document: compiled,
        inventory: currentInventory,
        manifest: frozenManifest,
        indicatorIds: SCORING_RULES_FIXTURE_INDICATOR_IDS,
      });
    expect(() => validate()).not.toThrow();
    expect(() =>
      validate({
        ...frozenInventory,
        clauses: frozenInventory.clauses.map((clause) => ({
          ...clause,
          evidence: [
            {
              ...evidence,
              parseResultRef: { ...evidence.parseResultRef, reference: ref("other-parse") },
            },
          ],
        })),
      }),
    ).toThrow();
    expect(() =>
      validate({
        ...frozenInventory,
        clauses: [...frozenInventory.clauses, frozenInventory.clauses[0]!],
      }),
    ).toThrow();
  });
  it("不能提升未确认补充或引用别的条款版本，冲突沿真实来源比较", () => {
    for (const changed of [
      {
        ...document,
        members: [
          {
            ...document.members[0]!,
            rule: { ...rule, evidenceLocator: { ...locator, clauseId: "missing" } },
          },
        ],
      },
      {
        ...document,
        members: [
          {
            ...document.members[0]!,
            binding: {
              ...document.members[0]!.binding,
              sources: [{ ...source, confirmed: false }],
            },
          },
        ],
      },
    ])
      expect(() =>
        validateProjectCompiledScoringRules({
          document: changed as typeof document,
          inventory,
          manifest,
          indicatorIds: SCORING_RULES_FIXTURE_INDICATOR_IDS,
        }),
      ).toThrow();
    const other = {
      ...document.members[0]!,
      rule: makeScoringRule({ ruleId: "other-rule", evidenceLocator: locator }),
    };
    const result = detectRuleRelations({
      policyRef: ref("conflicts"),
      candidateContentDigest: "a".repeat(64),
      candidates: [document.members[0]!, other].map(scoringRuleRelationCandidate),
    });
    expect(result.relations.length).toBeGreaterThan(0);
    expect(result.relations[0]!.evidenceReferences).toContainEqual(locator);
  });
});

const baseInput = () => ({
  manifest: makeScoringRulesFixtureManifest(),
  policy: makeScoringRulesFixturePolicy(),
  agentTaskRef: scoringRulesFixtureAgentTaskRef,
  indicatorIds: [...SCORING_RULES_FIXTURE_INDICATOR_IDS],
  configurationSetRef: SCORING_RULES_FIXTURE_CONFIGURATION_SET_REF,
  compatibilityRef: { entityId: "compatibility-fixture", versionId: "1" },
});

const judgmentRubric = (instruction = "根据现场渗漏迹象判断风险程度") => ({
  instruction,
  allowNumericEstimation: true,
  requireReview: false,
  evidenceRequirements: ["渗漏位置", "渗漏速率"],
  levels: [
    { levelId: "controlled", description: "轻微渗水且可控制", minScore: 1, maxScore: 1 },
    { levelId: "severe", description: "明显涌水或带砂", minScore: 4, maxScore: 5 },
  ],
});

const releaseFor = (ruleId: string): KnowledgeReleaseRefV1 => ({
  kind: "knowledge-release",
  reference: { entityId: `release-${ruleId}`, versionId: "1" },
});

const revisionFor = (ruleId: string): KnowledgeRevisionRefV1 => ({
  kind: "knowledge-revision",
  reference: { entityId: `revision-${ruleId}`, versionId: "1" },
});

describe("C19 结构化评分规则与适用规则集", () => {
  describe("评分规则配置包", () => {
    const artifactRef = {
      kind: "content-artifact" as const,
      reference: {
        entityId: "configuration-package-fixture",
        versionId: `sha256:${"d".repeat(64)}`,
      },
    };
    const sourceVersionRef = REAL_STANDARD_SOURCE_VERSION;
    const rule = makeScoringRule();
    const evidenceReferences = [
      {
        locator: { sourceSegmentId: rule.evidenceLocator.sourceSegmentId },
        sourceVersion: sourceVersionRef.reference,
      },
    ];
    const packageValue = () =>
      ScoringRuleConfigurationPackageV1Schema.parse({
        schemaVersion: "1",
        projectId: "scoring-rules-project",
        projectRevisionRef: SCORING_RULES_FIXTURE_PROJECT_REVISION,
        configurationSetRef: SCORING_RULES_FIXTURE_CONFIGURATION_SET_REF,
        compatibilityRef: { entityId: "compatibility-fixture", versionId: "1" },
        scoringPolicyRef: makeScoringRulesFixturePolicy().policyRef,
        sources: [
          {
            sourceVersionRef,
            standardKind: "国家规范",
            segments: [{ sourceSegmentId: rule.evidenceLocator.sourceSegmentId, text: "受控证据" }],
          },
        ],
        members: [{ rule, binding: { sourceVersionRef, evidenceReferences } }],
      });

    it("接受旧 Agent 与新配置包正文，拒绝字段混用和包引用漂移", () => {
      expect(
        StructuredScoringRuleDocumentV1Schema.safeParse(makeScoringRuleDocument()).success,
      ).toBe(true);
      const pkg = packageValue();
      const document = {
        schemaVersion: "1",
        projectRevisionRef: pkg.projectRevisionRef,
        configurationSetRef: pkg.configurationSetRef,
        compatibilityRef: pkg.compatibilityRef,
        scoringPolicyRef: pkg.scoringPolicyRef,
        configurationPackageArtifactRef: artifactRef,
        members: [
          {
            rule,
            binding: {
              sourceVersionRef,
              evidenceReferences,
              configurationPackageArtifactRef: artifactRef,
            },
          },
        ],
      };
      expect(StructuredScoringRuleDocumentV1Schema.safeParse(document).success).toBe(true);
      const agentDocument = makeScoringRuleDocument();
      expect(
        StructuredScoringRuleDocumentV1Schema.safeParse({
          ...agentDocument,
          members: [
            {
              rule,
              binding: {
                sourceVersionRef,
                evidenceReferences,
                configurationPackageArtifactRef: artifactRef,
              },
            },
          ],
        }).success,
      ).toBe(false);
      expect(
        StructuredScoringRuleDocumentV1Schema.safeParse({
          ...document,
          agentTaskRef: scoringRulesFixtureAgentTaskRef,
        }).success,
      ).toBe(false);
      expect(
        StructuredScoringRuleDocumentV1Schema.safeParse({
          ...document,
          members: [{ ...document.members[0]!, binding: makeScoringRuleSourceBinding() }],
        }).success,
      ).toBe(false);
      expect(
        StructuredScoringRuleDocumentV1Schema.safeParse({
          ...document,
          members: [
            {
              ...document.members[0]!,
              binding: {
                ...document.members[0]!.binding,
                configurationPackageArtifactRef: {
                  ...artifactRef,
                  reference: { ...artifactRef.reference, entityId: "other-package" },
                },
              },
            },
          ],
        }).success,
      ).toBe(false);
    });

    it("按策略和包内来源段校验规则，拒绝悬空证据、指标和无效阈值", () => {
      const input = {
        package: packageValue(),
        policy: makeScoringRulesFixturePolicy(),
        indicatorIds: SCORING_RULES_FIXTURE_INDICATOR_IDS,
      };
      expect(() => validateScoringRuleConfigurationPackage(input)).not.toThrow();
      expect(() =>
        validateScoringRuleConfigurationPackage({
          ...input,
          policy: makeScoringRulesFixturePolicy({
            policyRef: { entityId: "drifted-policy", versionId: "1" },
          }),
        }),
      ).toThrowError(
        expect.objectContaining({
          failure: expect.objectContaining({ reasonCode: "scoring-rule-policy-mismatch" }),
        }),
      );
      expect(() =>
        validateScoringRuleConfigurationPackage({
          ...input,
          package: ScoringRuleConfigurationPackageV1Schema.parse({
            ...packageValue(),
            members: [
              {
                rule,
                binding: {
                  sourceVersionRef,
                  evidenceReferences: [
                    {
                      locator: { sourceSegmentId: "missing-segment" },
                      sourceVersion: sourceVersionRef.reference,
                    },
                  ],
                },
              },
            ],
          }),
        }),
      ).toThrowError(
        expect.objectContaining({
          failure: expect.objectContaining({ reasonCode: "scoring-rule-evidence-unverified" }),
        }),
      );
      expect(() =>
        validateScoringRuleConfigurationPackage({
          ...input,
          indicatorIds: [],
        }),
      ).toThrowError(
        expect.objectContaining({
          failure: expect.objectContaining({ reasonCode: "scoring-rule-indicator-unknown" }),
        }),
      );
      expect(() =>
        validateScoringRuleConfigurationPackage({
          ...input,
          package: {
            ...packageValue(),
            members: [
              {
                rule: {
                  ...rule,
                  scoringThresholds: [...rule.scoringThresholds, rule.scoringThresholds[0]!],
                },
                binding: { sourceVersionRef, evidenceReferences },
              },
            ],
          },
        }),
      ).toThrow(
        expect.objectContaining({
          failure: expect.objectContaining({ reasonCode: "scoring-rule-threshold-invalid" }),
        }),
      );
    });

    it("按 UTF-8 字节限制证据段文本", () => {
      const pkg = packageValue();
      expect(
        ScoringRuleConfigurationPackageV1Schema.safeParse({
          ...pkg,
          sources: [
            {
              ...pkg.sources[0]!,
              segments: [{ sourceSegmentId: "utf8-boundary", text: "界".repeat(5462) }],
            },
          ],
        }).success,
      ).toBe(false);
    });

    it("配置包接受只有判断准则的指标规则", () => {
      const rubricRule = makeScoringRule({
        scoringThresholds: [],
        gradeIntervals: [],
        judgmentRubric: judgmentRubric(),
      });
      const pkg = ScoringRuleConfigurationPackageV1Schema.parse({
        ...packageValue(),
        members: [{ rule: rubricRule, binding: { sourceVersionRef, evidenceReferences } }],
      });
      expect(() =>
        validateScoringRuleConfigurationPackage({
          package: pkg,
          policy: makeScoringRulesFixturePolicy(),
          indicatorIds: SCORING_RULES_FIXTURE_INDICATOR_IDS,
        }),
      ).not.toThrow();
    });
  });

  describe("真实规范夹具（GB 50911-2013）", () => {
    it("夹具锚定仓库内公开来源原件，章节号与页映射逐条一致", () => {
      const artifact = readFileSync(
        new URL(`../../../../${GB50911_SOURCE_METADATA.repositoryArtifact}`, import.meta.url),
      );
      expect(artifact.byteLength).toBe(GB50911_SOURCE_METADATA.artifactBytes);
      expect(createHash("sha256").update(artifact).digest("hex")).toBe(
        GB50911_SOURCE_METADATA.sha256,
      );
      expect(GB50911_SOURCE_METADATA.sha256).toBe(
        "1328780ab4d16871187a791262b6e6e31777bfb1cc34a22d3972c228449e4795",
      );
      expect(GB50911_STANDARD.code).toBe("GB 50911-2013");
      expect(GB50911_STANDARD.standardKind).toBe("国家规范");
      expect(GB50911_STANDARD.mandatoryClauses).toEqual(["3.1.1", "9.1.1", "9.1.5"]);
      expect(GB50911_FIXTURE.reviewNotice).toBe(GB50911_SOURCE_METADATA.reviewNotice);
      expect(GB50911_FIXTURE.reviewNotice).toContain("非甲方审核资料");
      for (const clause of GB50911_CLAUSES) {
        expect(GB50911_SOURCE_METADATA.clausePageMap[clause.clauseNumber]).toBe(clause.pdfPage);
      }
      expect(GB50911_CLAUSES.map((clause) => clause.clauseNumber)).toEqual([
        "3.1.1",
        "3.2.5",
        "3.3.5",
        "4.2.2",
        "9.1.1",
        "9.1.3",
        "9.1.5",
        "9.2.2",
      ]);
      expect(
        GB50911_CLAUSES.filter((clause) => clause.mandatory).map((clause) => clause.clauseNumber),
      ).toEqual(GB50911_STANDARD.mandatoryClauses);
      expect(GB50911_CLAUSE_SEGMENT_ID).toEqual({
        mandatoryMonitoring: "GB 50911-2013/3.1.1",
        indicatorItems: "GB 50911-2013/4.2.2/表 4.2.2",
        controlValues: "GB 50911-2013/9.2.2/表 9.2.2-2",
        mandatoryWarning: "GB 50911-2013/9.1.5",
      });
      expect(REAL_STANDARD_SEGMENT_ID).toBe(GB50911_CLAUSE_SEGMENT_ID.controlValues);
    });

    it("表 9.2.2-2 控制值、变化速率与例外条款按原文数值登记", () => {
      expect(GB50911_CONTROL_VALUES.tableNumber).toBe("表 9.2.2-2");
      expect(GB50911_CONTROL_VALUES.pdfPage).toBe(65);
      expect(
        GB50911_SOFT_SOIL_BANDS.map((band) => [band.grade, band.cumulative, band.rate]),
      ).toEqual([
        ["一级", [15, 25], 3],
        ["二级", [25, 35], 4],
        ["三级", [35, 45], 5],
      ]);
      expect(
        GB50911_STIFF_SOIL_BANDS.map((band) => [band.grade, band.cumulative, band.rate]),
      ).toEqual([
        ["一级", [10, 20], 3],
        ["二级", [20, 30], 4],
        ["三级", [30, 40], 4],
      ]);
      expect(GB50911_CONTROL_VALUES.upliftBand).toMatchObject({
        monitoringItem: "地表隆起",
        cumulative: 10,
        rate: 3,
      });
      expect(GB50911_CONTROL_VALUES.notes).toEqual(["本表主要适用于标准断面的盾构法隧道工程。"]);
      expect(
        GB50911_INDICATOR_ITEMS.find((item) => item.indicatorItem === "地表沉降"),
      ).toMatchObject({
        clauseNumber: "4.2.2",
        requiredByGrade: { 一级: true, 二级: true, 三级: true },
      });
      expect(GB50911_EXCEPTIONS.map((exception) => exception.clauseNumber)).toEqual([
        "9.2.2",
        "表 9.2.2-2 注",
        "9.1.2 第 4 款",
        "9.1.2 第 6 款",
        "3.2.4",
      ]);
    });

    it("由真实控制值派生的规则证据反查到同一条文段定位", () => {
      const rule = makeScoringRule();
      expect(rule.evidenceLocator.sourceSegmentId).toBe("GB 50911-2013/9.2.2/表 9.2.2-2");
      expect(rule.scoringThresholds.map((threshold) => threshold.thresholdId)).toEqual([
        "gb50911-monitoring-grade-1-cumulative",
        "gb50911-monitoring-grade-2-cumulative",
        "gb50911-monitoring-grade-3-cumulative",
        "gb50911-over-control-value",
      ]);
      const member = validateScoringRuleOperations({
        ...baseInput(),
        candidate: makeScoringRuleCandidate(),
      }).acceptedMembers[0]!;
      expect(member.binding.evidenceReferences.map((reference) => reference.locator)).toEqual([
        { sourceSegmentId: "GB 50911-2013/9.2.2/表 9.2.2-2" },
      ]);
      expect(member.binding.sourceVersionRef.reference).toEqual({
        entityId: "GB 50911-2013",
        versionId: "2014-05-01",
      });
    });
  });

  describe("内容校验", () => {
    it("完整规则通过内容校验并记录内容摘要、兼容集合与精确证据引用", () => {
      const outcome = validateScoringRuleOperations({
        ...baseInput(),
        candidate: makeScoringRuleCandidate(),
      });

      expect(outcome.disposition).toBe("accepted");
      expect(outcome.acceptedMembers).toHaveLength(1);
      const member = outcome.acceptedMembers[0]!;
      expect(member.rule.reviewStatus).toBe("pending");
      expect(member.rule.evidenceLocator.sourceSegmentId).toBe(REAL_STANDARD_SEGMENT_ID);
      expect(member.binding.sourceVersionRef).toEqual(REAL_STANDARD_SOURCE_VERSION);
      expect(member.rule.ruleVersion.versionId).not.toBe("pending");

      const document = materializeScoringRuleDocument({
        manifest: baseInput().manifest,
        agentTaskRef: scoringRulesFixtureAgentTaskRef,
        members: outcome.acceptedMembers,
      });
      expect(document.members.map((entry) => entry.rule.ruleId)).toEqual([
        "rule-ground-settlement",
      ]);
      expect(structuredScoringRuleDocumentDigest(document)).toMatch(/^[0-9a-f]{64}$/u);
    });

    it("判断准则随候选修订保留并参与规则版本", () => {
      const rubric = judgmentRubric();
      const candidate = (rule: ReturnType<typeof makeScoringRule>) =>
        makeScoringRuleCandidate({
          operations: [
            {
              kind: "add-rule",
              ruleId: rule.ruleId,
              rule,
              sourceVersionRef: REAL_STANDARD_SOURCE_VERSION,
              evidenceReferences: makeScoringRuleSourceBinding().evidenceReferences,
            },
          ],
        });
      const objective = validateScoringRuleOperations({
        ...baseInput(),
        candidate: candidate(makeScoringRule()),
      }).acceptedMembers[0]!;
      const judged = validateScoringRuleOperations({
        ...baseInput(),
        candidate: candidate(makeScoringRule({ judgmentRubric: rubric })),
      }).acceptedMembers[0]!;

      expect(judged.rule.judgmentRubric).toEqual(rubric);
      expect(judged.rule.ruleVersion).not.toEqual(objective.rule.ruleVersion);

      const rubricOnly = validateScoringRuleOperations({
        ...baseInput(),
        candidate: candidate(
          makeScoringRule({
            scoringThresholds: [],
            gradeIntervals: [],
            judgmentRubric: rubric,
          }),
        ),
      }).acceptedMembers[0]!;
      expect(rubricOnly.rule).toMatchObject({
        scoringThresholds: [],
        gradeIntervals: [],
        judgmentRubric: rubric,
      });
    });

    it("不完整或悬空规则被拒绝并给出稳定原因码", () => {
      const cases = [
        {
          reason: "scoring-rule-applicability-incomplete",
          candidate: makeScoringRuleCandidate({
            operations: [
              {
                kind: "add-rule",
                ruleId: "rule-ground-settlement",
                rule: makeScoringRule({
                  applicabilityConditions: makeApplicabilityConditions({
                    constructionMethod: ["盾构法", "盾构法"],
                  }),
                }),
                sourceVersionRef: REAL_STANDARD_SOURCE_VERSION,
                evidenceReferences: makeScoringRuleSourceBinding().evidenceReferences,
              },
            ],
          }),
        },
        {
          reason: "scoring-rule-indicator-unknown",
          candidate: makeScoringRuleCandidate({
            operations: [
              {
                kind: "add-rule",
                ruleId: "rule-ground-settlement",
                rule: makeScoringRule({ indicatorItem: "indicator-missing" }),
                sourceVersionRef: REAL_STANDARD_SOURCE_VERSION,
                evidenceReferences: makeScoringRuleSourceBinding().evidenceReferences,
              },
            ],
          }),
        },
        {
          reason: "scoring-rule-exception-unknown",
          candidate: makeScoringRuleCandidate({
            operations: [
              {
                kind: "add-rule",
                ruleId: "rule-ground-settlement",
                rule: makeScoringRule({ exceptionClauses: ["clause-missing"] }),
                sourceVersionRef: REAL_STANDARD_SOURCE_VERSION,
                evidenceReferences: makeScoringRuleSourceBinding().evidenceReferences,
              },
            ],
          }),
        },
        {
          reason: "scoring-rule-evidence-unverified",
          candidate: makeScoringRuleCandidate({
            operations: [
              {
                kind: "add-rule",
                ruleId: "rule-ground-settlement",
                rule: makeScoringRule({
                  evidenceLocator: { sourceSegmentId: "GB50446-2017/未保留/证据" },
                }),
                sourceVersionRef: REAL_STANDARD_SOURCE_VERSION,
                evidenceReferences: makeScoringRuleSourceBinding().evidenceReferences,
              },
            ],
          }),
        },
        {
          reason: "scoring-rule-review-status-not-pending",
          candidate: makeScoringRuleCandidate({
            operations: [
              {
                kind: "add-rule",
                ruleId: "rule-ground-settlement",
                rule: makeScoringRule({ reviewStatus: "approved" }),
                sourceVersionRef: REAL_STANDARD_SOURCE_VERSION,
                evidenceReferences: makeScoringRuleSourceBinding().evidenceReferences,
              },
            ],
          }),
        },
        {
          reason: "scoring-rule-threshold-invalid",
          candidate: makeScoringRuleCandidate({
            operations: [
              {
                kind: "add-rule",
                ruleId: "rule-ground-settlement",
                rule: makeScoringRule({
                  scoringThresholds: [
                    { thresholdId: "t-1", score: 1, operator: "between", value: 0, upperValue: 20 },
                    {
                      thresholdId: "t-2",
                      score: 3,
                      operator: "between",
                      value: 10,
                      upperValue: 30,
                    },
                  ],
                }),
                sourceVersionRef: REAL_STANDARD_SOURCE_VERSION,
                evidenceReferences: makeScoringRuleSourceBinding().evidenceReferences,
              },
            ],
          }),
        },
        {
          reason: "scoring-rule-grade-invalid",
          candidate: makeScoringRuleCandidate({
            operations: [
              {
                kind: "add-rule",
                ruleId: "rule-ground-settlement",
                rule: makeScoringRule({
                  gradeIntervals: [
                    { grade: "grade-a", lowerBound: 0, upperBound: 2.5 },
                    { grade: "grade-b", lowerBound: 2.6 },
                  ],
                }),
                sourceVersionRef: REAL_STANDARD_SOURCE_VERSION,
                evidenceReferences: makeScoringRuleSourceBinding().evidenceReferences,
              },
            ],
          }),
        },
      ] as const;

      for (const testCase of cases) {
        const outcome = validateScoringRuleOperations({
          ...baseInput(),
          candidate: testCase.candidate,
        });
        expect(outcome.disposition, testCase.reason).toBe("rejected");
        expect(outcome.acceptedMembers, testCase.reason).toHaveLength(0);
        expect(
          outcome.validation.items.some(
            (item) => item.disposition === "rejected" && item.reasonCode === testCase.reason,
          ),
          testCase.reason,
        ).toBe(true);
      }
    });
  });

  describe("评分边界", () => {
    it("全域等级通过正式Schema并只为已声明离散值评分", () => {
      const rule = makeScoringRule({
        scoringThresholds: [
          { thresholdId: "clay", operator: "eq", value: "粉质黏土", score: 3 },
          { thresholdId: "rock", operator: "eq", value: "完整岩体", score: 1 },
        ],
        gradeIntervals: [{ grade: "classified" }],
      });
      const document = makeScoringRuleDocument({
        members: [{ rule, binding: makeScoringRuleSourceBinding() }],
      });
      expect(document.members[0]!.rule.gradeIntervals).toEqual([{ grade: "classified" }]);
      expect(evaluateScoringRule(rule, "粉质黏土")).toMatchObject({
        kind: "evaluated",
        thresholdId: "clay",
        score: 3,
        grade: "classified",
      });
      for (const value of ["未声明地层", 3])
        expect(evaluateScoringRule(rule, value)).toMatchObject({ kind: "rejected" });
      expect(() =>
        normalizeGradeIntervals([{ grade: "all" }, { grade: "partial", lowerBound: 0 }]),
      ).toThrow();
    });
    it("GB 50911-2013 表 9.2.2-2 端点按左闭右开唯一求值", () => {
      // 中软~软弱土行：一级 15~25、二级 25~35、三级 35~45（mm），变化速率 3/4/5（mm/d）。
      const rule = makeScoringRule();
      expect(evaluateScoringRule(rule, 14.9)).toEqual({
        kind: "rejected",
        reasonCode: "scoring-value-out-of-range",
      });
      expect(evaluateScoringRule(rule, 15)).toEqual({
        kind: "evaluated",
        thresholdId: "gb50911-monitoring-grade-1-cumulative",
        score: 1,
        grade: "gb50911-monitoring-grade-1",
      });
      expect(evaluateScoringRule(rule, 24.9)).toEqual({
        kind: "evaluated",
        thresholdId: "gb50911-monitoring-grade-1-cumulative",
        score: 1,
        grade: "gb50911-monitoring-grade-1",
      });
      expect(evaluateScoringRule(rule, 25)).toEqual({
        kind: "evaluated",
        thresholdId: "gb50911-monitoring-grade-2-cumulative",
        score: 2,
        grade: "gb50911-monitoring-grade-2",
      });
      expect(evaluateScoringRule(rule, 35)).toEqual({
        kind: "evaluated",
        thresholdId: "gb50911-monitoring-grade-3-cumulative",
        score: 3,
        grade: "gb50911-monitoring-grade-3",
      });
      // 45 是表中最大控制值上限：超出即按 9.1.5 强制性条文进入警情报送档。
      expect(evaluateScoringRule(rule, 45)).toEqual({
        kind: "evaluated",
        thresholdId: "gb50911-over-control-value",
        score: 5,
        grade: "gb50911-control-limit-exceeded",
      });

      const unbounded = makeScoringRule({
        ruleId: "rule-unbounded",
        scoringThresholds: [
          { thresholdId: "t-low", score: 1, operator: "lt", value: 5 },
          { thresholdId: "t-high", score: 5, operator: "gte", value: 5 },
        ],
        gradeIntervals: [
          { grade: "grade-low", upperBound: 5 },
          { grade: "grade-high", lowerBound: 5 },
        ],
      });
      expect(evaluateScoringRule(unbounded, -1_000)).toEqual({
        kind: "evaluated",
        thresholdId: "t-low",
        score: 1,
        grade: "grade-low",
      });
      expect(evaluateScoringRule(unbounded, 5)).toEqual({
        kind: "evaluated",
        thresholdId: "t-high",
        score: 5,
        grade: "grade-high",
      });

      const normalized = normalizeScoringThresholds(rule.scoringThresholds);
      expect(normalized.map((value) => value.thresholdId)).toEqual([
        "gb50911-monitoring-grade-1-cumulative",
        "gb50911-monitoring-grade-2-cumulative",
        "gb50911-monitoring-grade-3-cumulative",
        "gb50911-over-control-value",
      ]);
      const grades = normalizeGradeIntervals(rule.gradeIntervals);
      expect(grades[0]).toMatchObject({
        grade: "gb50911-monitoring-grade-1",
        upperInclusive: false,
      });
      expect(grades[3]).toMatchObject({ grade: "gb50911-control-limit-exceeded", upper: null });
    });

    it("不连续或越界取值被拒绝且不按相邻区间或默认等级补值", () => {
      expect(() =>
        normalizeScoringThresholds([
          { thresholdId: "t-1", score: 1, operator: "between", value: 0, upperValue: 10 },
          { thresholdId: "t-2", score: 3, operator: "between", value: 11, upperValue: 20 },
        ]),
      ).toThrowError(/BUSINESS_BLOCKED/u);
      expect(() =>
        normalizeGradeIntervals([
          { grade: "grade-a", lowerBound: 0, upperBound: 2 },
          { grade: "grade-b", lowerBound: 2, upperBound: 4 },
          { grade: "grade-d", lowerBound: 5 },
        ]),
      ).toThrowError(/BUSINESS_BLOCKED/u);

      const bounded = makeScoringRule({
        ruleId: "rule-bounded",
        scoringThresholds: [
          { thresholdId: "t-1", score: 1, operator: "between", value: 0, upperValue: 10 },
        ],
        gradeIntervals: [{ grade: "grade-a", lowerBound: 0, upperBound: 5 }],
      });
      expect(evaluateScoringRule(bounded, 10)).toEqual({
        kind: "rejected",
        reasonCode: "scoring-value-out-of-range",
      });
      expect(evaluateScoringRule(bounded, 7)).toEqual({
        kind: "rejected",
        reasonCode: "scoring-value-out-of-range",
      });
      expect(evaluateScoringRule(bounded, "text")).toEqual({
        kind: "rejected",
        reasonCode: "scoring-value-type-mismatch",
      });
    });

    it("只有判断准则的规则不产生确定性评分，明确映射仍走唯一求值器", () => {
      const rubric = judgmentRubric();
      const rubricOnly = makeScoringRule({
        scoringThresholds: [],
        gradeIntervals: [],
        judgmentRubric: rubric,
      });
      expect(evaluateScoringRule(rubricOnly, 3).kind).toBe("rejected");

      const mapped = makeScoringRule({ judgmentRubric: rubric });
      expect(evaluateScoringRule(mapped, 15)).toMatchObject({
        kind: "evaluated",
        score: 1,
        grade: "gb50911-monitoring-grade-1",
      });
    });
  });

  describe("三维适用性", () => {
    const candidateFor = (ruleId: string, rule = makeScoringRule({ ruleId })) =>
      ({
        member: { rule, binding: makeScoringRuleSourceBinding() },
        ruleReleaseRef: releaseFor(ruleId),
        ruleRevisionRef: revisionFor(ruleId),
        artifactRef: {
          kind: "content-artifact",
          reference: { entityId: `artifact-${ruleId}`, versionId: "1" },
        },
        contentDigest: "d".repeat(64),
      }) as const;

    const assemble = (
      input: Pick<
        Parameters<typeof assembleApplicableRuleSet>[0],
        "candidates" | "relations" | "resolvedConflicts"
      >,
    ) =>
      assembleApplicableRuleSet({
        projectRevisionRef: SCORING_RULES_FIXTURE_PROJECT_REVISION,
        applicabilitySnapshotRef: {
          kind: "applicability-metadata-snapshot",
          reference: { entityId: "applicability-snapshot", versionId: "1" },
        },
        applicability: {
          constructionMethod: "盾构法",
          stratumCondition: "软土地层",
          engineeringStage: "盾构掘进",
        },
        configurationSetRef: SCORING_RULES_FIXTURE_CONFIGURATION_SET_REF,
        compatibilityRef: { entityId: "compatibility-fixture", versionId: "1" },
        policy: makeScoringRulesFixturePolicy(),
        requiredAt: "2030-01-01T00:00:00.000Z",
        ...input,
      });

    it("三维匹配规则被纳入并记录三维匹配证据", () => {
      const document = assemble({
        candidates: [candidateFor("rule-ground-settlement")],
        relations: [],
      });
      expect(document.includedMembers).toHaveLength(1);
      const decision = document.decisions[0]!;
      expect(decision.decision).toBe("included");
      expect(decision.matchedDimensions).toEqual(["施工工法数据", "地层条件数据", "工程阶段数据"]);
      expect(applicableRuleSetDocumentDigest(document)).toMatch(/^[0-9a-f]{64}$/u);
    });

    it("只有判断准则的规则可按三维适用性组装", () => {
      const document = assembleApplicableRuleSet({
        projectRevisionRef: SCORING_RULES_FIXTURE_PROJECT_REVISION,
        applicabilitySnapshotRef: {
          kind: "applicability-metadata-snapshot",
          reference: { entityId: "applicability-snapshot", versionId: "1" },
        },
        applicability: {
          constructionMethod: "盾构法",
          stratumCondition: "软土地层",
          engineeringStage: "盾构掘进",
        },
        configurationSetRef: SCORING_RULES_FIXTURE_CONFIGURATION_SET_REF,
        compatibilityRef: { entityId: "compatibility-fixture", versionId: "1" },
        policy: makeScoringRulesFixturePolicy(),
        requiredAt: "2030-01-01T00:00:00.000Z",
        candidates: [
          candidateFor(
            "rule-rubric-only",
            makeScoringRule({
              ruleId: "rule-rubric-only",
              scoringThresholds: [],
              gradeIntervals: [],
              judgmentRubric: judgmentRubric(),
            }),
          ),
        ],
        relations: [],
      });
      expect(document.includedMembers).toHaveLength(1);
      expect(document.decisions[0]!.reasonCode).toBe("three-dimensional-match");
    });

    it("同名规则换版按各冲突决定选择成员", () => {
      const oldRule = makeScoringRule();
      const newRule = {
        ...oldRule,
        ruleVersion: { ...oldRule.ruleVersion, versionId: "2" },
        scoringThresholds: oldRule.scoringThresholds.map((item) => ({
          ...item,
          score: item.score + 1,
        })),
      };
      const snapshot = detectRuleRelations({
        policyRef: { entityId: "priority", versionId: "1" },
        candidateContentDigest: "d".repeat(64),
        candidates: [{ rule: newRule, sourceVersionRef: REAL_STANDARD_SOURCE_VERSION }],
        baseline: [{ rule: oldRule, sourceVersionRef: REAL_STANDARD_SOURCE_VERSION }],
        baseReleaseRef: releaseFor("baseline"),
        baseRevisionRef: revisionFor("baseline"),
      });
      const { relations } = bindScoringRuleRelationsToRevision({
        projectId: "project-c19",
        candidateRevisionRef: revisionFor("candidate"),
        snapshot,
      });
      const approved = relations.filter((r) => r.relationKind === "conflict");
      expect(approved.length).toBeGreaterThan(1);
      const decide = (rule: typeof oldRule, resolvedConflicts: typeof approved) =>
        assemble({
          candidates: [candidateFor(rule.ruleId, rule), candidateFor("unrelated")],
          relations,
          resolvedConflicts,
        }).decisions.find((decision) => decision.ruleId === rule.ruleId);
      expect(decide(newRule, approved)?.decision).toBe("included");
      expect(decide(oldRule, approved)?.reasonCode).toBe("approved-conflict-resolution");
      expect(decide(newRule, approved.slice(1))?.reasonCode).toBe("conflict-unresolved");
      expect(
        decide(
          newRule,
          approved.map((r) => ({ ...r, retainedRuleVersionRef: oldRule.ruleVersion })),
        )?.reasonCode,
      ).toBe("conflict-unresolved");
    });

    it("不适用规则全部筛除并给出维度或例外原因", () => {
      // 表 9.2.2-2 的通用行只适用于「无地方经验且标准断面」：项目若落在该表之外，
      // 由 9.1.2 第 4 款的专项评估规则接管，通用规则以 exception-applies 被筛除。
      const specialAssessmentRuleId = "rule-gb50911-2013-9.1.2-special-assessment";
      const specialAssessmentExceptionId = GB50911_EXCEPTIONS.find((exception) =>
        exception.exceptionId.includes("9.1.2-special-assessment"),
      )!.exceptionId;
      const mismatched = candidateFor(
        "rule-method-mismatch",
        makeScoringRule({
          ruleId: "rule-method-mismatch",
          applicabilityConditions: makeApplicabilityConditions({ constructionMethod: ["矿山法"] }),
        }),
      );
      const exceptionCase = candidateFor(
        "rule-gb50911-2013-9.2.2-2-settlement-general",
        makeScoringRule({
          ruleId: "rule-gb50911-2013-9.2.2-2-settlement-general",
          exceptionClauses: [specialAssessmentRuleId],
        }),
      );
      expect(specialAssessmentExceptionId).toBe("gb50911-2013-9.1.2-special-assessment");
      expect(() =>
        assembleApplicableRuleSet({
          projectRevisionRef: SCORING_RULES_FIXTURE_PROJECT_REVISION,
          applicabilitySnapshotRef: {
            kind: "applicability-metadata-snapshot",
            reference: { entityId: "applicability-snapshot", versionId: "1" },
          },
          applicability: {
            constructionMethod: "盾构法",
            stratumCondition: "软土地层",
            engineeringStage: "盾构掘进",
          },
          configurationSetRef: SCORING_RULES_FIXTURE_CONFIGURATION_SET_REF,
          compatibilityRef: { entityId: "compatibility-fixture", versionId: "1" },
          policy: makeScoringRulesFixturePolicy(),
          requiredAt: "2030-01-01T00:00:00.000Z",
          candidates: [mismatched],
          relations: [],
        }),
      ).toThrowError(/BUSINESS_BLOCKED/u);

      const cases = [
        {
          // 例外未触发：调用方按项目实际声明该规则没有生效中的例外规则。
          exceptionsByRuleId: {
            "rule-gb50911-2013-9.2.2-2-settlement-general": [] as readonly string[],
          },
          expectedGeneralReason: "three-dimensional-match",
        },
        {
          // 例外触发：重要/特殊/风险较高的环境对象改用 9.1.2 第 4 款专项评估控制值。
          exceptionsByRuleId: undefined,
          expectedGeneralReason: "exception-applies",
        },
      ] as const;
      for (const testCase of cases) {
        const mixed = assembleApplicableRuleSet({
          projectRevisionRef: SCORING_RULES_FIXTURE_PROJECT_REVISION,
          applicabilitySnapshotRef: {
            kind: "applicability-metadata-snapshot",
            reference: { entityId: "applicability-snapshot", versionId: "1" },
          },
          applicability: {
            constructionMethod: "盾构法",
            stratumCondition: "软土地层",
            engineeringStage: "盾构掘进",
          },
          configurationSetRef: SCORING_RULES_FIXTURE_CONFIGURATION_SET_REF,
          compatibilityRef: { entityId: "compatibility-fixture", versionId: "1" },
          policy: makeScoringRulesFixturePolicy(),
          requiredAt: "2030-01-01T00:00:00.000Z",
          candidates: [candidateFor("rule-ground-settlement"), mismatched, exceptionCase],
          relations: [],
          ...(testCase.exceptionsByRuleId === undefined
            ? {}
            : { exceptionsByRuleId: testCase.exceptionsByRuleId }),
        });
        const reasonForMismatch = mixed.decisions.find(
          (decision) => decision.ruleId === "rule-method-mismatch",
        )?.reasonCode;
        const reasonForGeneral = mixed.decisions.find(
          (decision) => decision.ruleId === "rule-gb50911-2013-9.2.2-2-settlement-general",
        )?.reasonCode;
        expect(reasonForMismatch).toBe("construction-method-mismatch");
        expect(reasonForGeneral).toBe(testCase.expectedGeneralReason);
        expect(
          mixed.decisions.find((decision) => decision.ruleId === "rule-ground-settlement")
            ?.reasonCode,
        ).toBe("three-dimensional-match");
        expect(mixed.decisions).toHaveLength(3);
      }
    });
  });

  describe("冲突", () => {
    it("判断准则参与冲突判断，相同阈值与区间不掩盖准则差异", () => {
      const rule = makeScoringRule({ judgmentRubric: judgmentRubric() });
      const snapshot = detectRuleRelations({
        policyRef: { entityId: "rule-conflict-priority", versionId: "1" },
        candidateContentDigest: "a".repeat(64),
        candidates: [
          {
            rule: {
              ...rule,
              ruleId: "rule-judged-a",
              ruleVersion: { entityId: "rule-judged-a", versionId: "1" },
            },
            sourceVersionRef: REAL_STANDARD_SOURCE_VERSION,
          },
          {
            rule: {
              ...rule,
              ruleId: "rule-judged-b",
              ruleVersion: { entityId: "rule-judged-b", versionId: "1" },
              judgmentRubric: judgmentRubric("已有明确数值映射时可以辅助判断"),
            },
            sourceVersionRef: SECOND_STANDARD_SOURCE_VERSION,
          },
        ],
      });

      expect(snapshot.relations).not.toHaveLength(0);
      expect(snapshot.relations.every((relation) => relation.relationKind === "conflict")).toBe(
        true,
      );
    });

    it("只有判断准则的等价与差异规则分别形成重叠和冲突", () => {
      const detect = (
        leftRubric: ReturnType<typeof judgmentRubric>,
        rightRubric: ReturnType<typeof judgmentRubric>,
      ) => {
        const rule = makeScoringRule({
          scoringThresholds: [],
          gradeIntervals: [],
          judgmentRubric: leftRubric,
        });
        return detectRuleRelations({
          policyRef: { entityId: "rule-conflict-priority", versionId: "1" },
          candidateContentDigest: "b".repeat(64),
          candidates: [
            {
              rule: {
                ...rule,
                ruleId: "rule-rubric-a",
                ruleVersion: { entityId: "rule-rubric-a", versionId: "1" },
              },
              sourceVersionRef: REAL_STANDARD_SOURCE_VERSION,
            },
            {
              rule: {
                ...rule,
                ruleId: "rule-rubric-b",
                ruleVersion: { entityId: "rule-rubric-b", versionId: "1" },
                judgmentRubric: rightRubric,
              },
              sourceVersionRef: SECOND_STANDARD_SOURCE_VERSION,
            },
          ],
        });
      };

      expect(detect(judgmentRubric(), judgmentRubric()).relations[0]?.relationKind).toBe("overlap");
      expect(
        detect(judgmentRubric(), judgmentRubric("根据监测趋势与现场巡查综合判断")).relations.every(
          (relation) => relation.relationKind === "conflict",
        ),
      ).toBe(true);
    });

    it("同规则候选替换明确基线时保留候选，不由来源或版本标识排序决定", () => {
      const baseline = {
        rule: {
          ...makeScoringRule({ ruleId: "replacement" }),
          ruleVersion: { entityId: "replacement", versionId: "z-old" },
        },
        sourceVersionRef: {
          kind: "source-version" as const,
          reference: { entityId: "a-old-source", versionId: "1" },
        },
      };
      const candidate = {
        rule: {
          ...baseline.rule,
          ruleVersion: { entityId: "replacement", versionId: "a-new" },
          scoringThresholds: baseline.rule.scoringThresholds.map((threshold) => ({
            ...threshold,
            score: threshold.score + 1,
          })),
        },
        sourceVersionRef: {
          kind: "source-version" as const,
          reference: { entityId: "z-new-source", versionId: "1" },
        },
      };
      const snapshot = detectRuleRelations({
        policyRef: { entityId: "priority", versionId: "1" },
        candidateContentDigest: "d".repeat(64),
        candidates: [candidate],
        baseline: [baseline],
        baseReleaseRef: releaseFor("baseline"),
        baseRevisionRef: revisionFor("baseline"),
      });
      expect(snapshot.relations.length).toBeGreaterThan(0);
      for (const relation of snapshot.relations) {
        expect(relation.retainedRuleVersionRef).toEqual(candidate.rule.ruleVersion);
        expect(relation.excludedRuleVersionRef).toEqual(baseline.rule.ruleVersion);
      }
    });
    const relationCandidate = (
      ruleId: string,
      thresholds: ScoringRuleRelationCandidateV1["rule"]["scoringThresholds"],
      grades: ScoringRuleRelationCandidateV1["rule"]["gradeIntervals"],
      sourceVersionRef = REAL_STANDARD_SOURCE_VERSION,
    ): ScoringRuleRelationCandidateV1 => ({
      rule: makeScoringRule({
        ruleId,
        indicatorItem: SCORING_RULES_FIXTURE_INDICATOR_IDS[0],
        scoringThresholds: thresholds,
        gradeIntervals: grades,
      }),
      sourceVersionRef,
    });

    it("关系身份：发布前冲突规则被拦截并在修订生成后绑定", () => {
      const candidateContentDigest = "a".repeat(64);
      const snapshot = detectRuleRelations({
        policyRef: { entityId: "rule-conflict-priority", versionId: "1" },
        candidateContentDigest,
        candidates: [
          relationCandidate(
            "rule-a",
            [{ thresholdId: "a-1", score: 1, operator: "between", value: 0, upperValue: 20 }],
            [{ grade: "grade-a", lowerBound: 0 }],
            REAL_STANDARD_SOURCE_VERSION,
          ),
          relationCandidate(
            "rule-b",
            [{ thresholdId: "b-1", score: 5, operator: "between", value: 0, upperValue: 20 }],
            [{ grade: "grade-c", lowerBound: 0 }],
            SECOND_STANDARD_SOURCE_VERSION,
          ),
        ],
      });

      expect(snapshot.candidateContentDigest).toBe(candidateContentDigest);
      expect(snapshot.baseReleaseRef).toBeUndefined();
      const relations = snapshot.relations;
      expect(relations).toHaveLength(1);
      const conflict = relations[0]!;
      expect(conflict.relationKind).toBe("conflict");
      expect(conflict.retainedRuleVersionRef?.entityId).toBe("rule-a");
      expect(conflict.excludedRuleVersionRef?.entityId).toBe("rule-b");
      expect(conflict.overlap.lower).toBe(0);
      expect(conflict.overlap.upper).toBe(20);
      const bound = bindScoringRuleRelationsToRevision({
        projectId: "project-c19",
        candidateRevisionRef: revisionFor("candidate-a"),
        snapshot,
      });
      expect(bound.relationDigest).toMatch(/^[0-9a-f]{64}$/u);
      expect(bound.relations[0]!.relationId).toMatch(/^[0-9a-f]{64}$/u);
    });

    it("候选与精确比较基线相交时仍产生绑定该基线的冲突事实", () => {
      const baseReleaseRef = {
        kind: "knowledge-release" as const,
        reference: { entityId: "release-rule-base", versionId: "1" },
      };
      const baseRevisionRef = {
        kind: "knowledge-revision" as const,
        reference: { entityId: "revision-rule-base", versionId: "1" },
      };
      const snapshot = detectRuleRelations({
        policyRef: { entityId: "rule-conflict-priority", versionId: "1" },
        candidateContentDigest: "c".repeat(64),
        candidates: [
          relationCandidate(
            "rule-candidate",
            [{ thresholdId: "c-1", score: 1, operator: "between", value: 0, upperValue: 20 }],
            [{ grade: "grade-c", lowerBound: 0 }],
            REAL_STANDARD_SOURCE_VERSION,
          ),
        ],
        baseline: [
          relationCandidate(
            "rule-published",
            [{ thresholdId: "p-1", score: 5, operator: "between", value: 0, upperValue: 20 }],
            [{ grade: "grade-p", lowerBound: 0 }],
            SECOND_STANDARD_SOURCE_VERSION,
          ),
          // 从基线继承的同一规则版本不与自己比较。
          relationCandidate(
            "rule-candidate",
            [{ thresholdId: "c-1", score: 1, operator: "between", value: 0, upperValue: 20 }],
            [{ grade: "grade-c", lowerBound: 0 }],
            REAL_STANDARD_SOURCE_VERSION,
          ),
        ],
        baseReleaseRef,
        baseRevisionRef,
      });

      expect(snapshot.baseReleaseRef).toEqual(baseReleaseRef);
      expect(snapshot.baseRevisionRef).toEqual(baseRevisionRef);
      expect(snapshot.relations).toHaveLength(1);
      expect(snapshot.relations[0]!.relationKind).toBe("conflict");
      expect(
        [snapshot.relations[0]!.leftRuleId, snapshot.relations[0]!.rightRuleId].sort(),
      ).toEqual(["rule-candidate", "rule-published"]);
    });

    it("修订归属：相同语义在不同候选修订中获得不同关系身份", () => {
      const candidates = [
        relationCandidate(
          "rule-z",
          [{ thresholdId: "z-1", score: 1, operator: "between", value: 0, upperValue: 20 }],
          [{ grade: "grade-z", lowerBound: 0 }],
        ),
        relationCandidate(
          "rule-a",
          [{ thresholdId: "a-1", score: 2, operator: "between", value: 0, upperValue: 20 }],
          [{ grade: "grade-a", lowerBound: 0 }],
          SECOND_STANDARD_SOURCE_VERSION,
        ),
      ];
      const detect = (values: readonly ScoringRuleRelationCandidateV1[]) =>
        detectRuleRelations({
          policyRef: { entityId: "rule-conflict-priority", versionId: "1" },
          candidateContentDigest: "d".repeat(64),
          candidates: values,
        });
      const revisionA = revisionFor("candidate-a");
      const first = bindScoringRuleRelationsToRevision({
        projectId: "project-c19",
        candidateRevisionRef: revisionA,
        snapshot: detect(candidates),
      });
      const replay = bindScoringRuleRelationsToRevision({
        projectId: "project-c19",
        candidateRevisionRef: revisionA,
        snapshot: detect([...candidates].reverse()),
      });
      const next = bindScoringRuleRelationsToRevision({
        projectId: "project-c19",
        candidateRevisionRef: revisionFor("candidate-b"),
        snapshot: detect(candidates),
      });

      expect(first.relations[0]!.leftRuleId).toBe("rule-a");
      expect(replay).toEqual(first);
      expect(next.relations[0]!.relationId).not.toBe(first.relations[0]!.relationId);
    });

    it("关系贡献冲突：重复规则身份或同身份异文整体失败", () => {
      const candidate = relationCandidate(
        "rule-duplicate",
        [{ thresholdId: "d-1", score: 1, operator: "between", value: 0, upperValue: 20 }],
        [{ grade: "grade-d", lowerBound: 0 }],
      );
      expect(() =>
        detectRuleRelations({
          policyRef: { entityId: "rule-conflict-priority", versionId: "1" },
          candidateContentDigest: "e".repeat(64),
          candidates: [candidate, candidate],
        }),
      ).toThrow();
      expect(() =>
        detectRuleRelations({
          policyRef: { entityId: "rule-conflict-priority", versionId: "1" },
          candidateContentDigest: "f".repeat(64),
          candidates: [candidate],
          baseline: [
            {
              ...candidate,
              rule: { ...candidate.rule, exceptionClauses: ["different-content"] },
            },
          ],
        }),
      ).toThrow();
    });
  });

  describe("重叠", () => {
    it("重叠事实去重：等价相邻贡献合并并按闭合优先级确定处置", () => {
      const snapshot = detectRuleRelations({
        policyRef: { entityId: "rule-conflict-priority", versionId: "1" },
        candidateContentDigest: "b".repeat(64),
        candidates: [
          {
            rule: makeScoringRule({
              ruleId: "rule-overlap-settlement-a",
              scoringThresholds: [
                { thresholdId: "a-1", score: 3, operator: "between", value: 0, upperValue: 10 },
                {
                  thresholdId: "a-2",
                  score: 3,
                  operator: "between",
                  value: 10,
                  upperValue: 20,
                },
              ],
              gradeIntervals: [{ grade: "grade-b", lowerBound: 0 }],
            }),
            sourceVersionRef: REAL_STANDARD_SOURCE_VERSION,
          },
          {
            rule: makeScoringRule({
              ruleId: "rule-overlap-settlement-b",
              scoringThresholds: [
                { thresholdId: "b-1", score: 3, operator: "between", value: 5, upperValue: 15 },
              ],
              gradeIntervals: [{ grade: "grade-b", lowerBound: 0 }],
            }),
            sourceVersionRef: REAL_STANDARD_SOURCE_VERSION,
          },
        ],
      });

      expect(snapshot.relations).toHaveLength(1);
      expect(snapshot.relations[0]!.relationKind).toBe("overlap");
      expect(snapshot.relations[0]!.retainedRuleVersionRef.entityId).toBe(
        "rule-overlap-settlement-a",
      );
      expect(snapshot.relations[0]!.excludedRuleVersionRef.entityId).toBe(
        "rule-overlap-settlement-b",
      );
      expect(snapshot.relations[0]!.overlap.leftThresholdIds).toEqual(["a-1", "a-2"]);
      expect(snapshot.relations[0]!.overlap.rightThresholdIds).toEqual(["b-1"]);
      expect(snapshot.relations[0]!.overlap.lower).toBe(5);
      expect(snapshot.relations[0]!.overlap.upper).toBe(15);
      const bound = bindScoringRuleRelationsToRevision({
        projectId: "project-c19",
        candidateRevisionRef: revisionFor("overlap"),
        snapshot,
      });
      expect(bound.relationDigest).toMatch(/^[0-9a-f]{64}$/u);
    });

    it("关系贡献冲突：相邻域的结论变化必须保留为两个事实", () => {
      const snapshot = detectRuleRelations({
        policyRef: { entityId: "rule-conflict-priority", versionId: "1" },
        candidateContentDigest: "c".repeat(64),
        candidates: [
          {
            rule: makeScoringRule({
              ruleId: "rule-conclusion-a",
              scoringThresholds: [
                { thresholdId: "a-1", score: 1, operator: "between", value: 0, upperValue: 10 },
                { thresholdId: "a-2", score: 3, operator: "between", value: 10, upperValue: 20 },
              ],
              gradeIntervals: [
                { grade: "grade-a-1", lowerBound: 0, upperBound: 10 },
                { grade: "grade-a-2", lowerBound: 10 },
              ],
            }),
            sourceVersionRef: REAL_STANDARD_SOURCE_VERSION,
          },
          {
            rule: makeScoringRule({
              ruleId: "rule-conclusion-b",
              scoringThresholds: [
                { thresholdId: "b-1", score: 2, operator: "between", value: 0, upperValue: 10 },
                { thresholdId: "b-2", score: 4, operator: "between", value: 10, upperValue: 20 },
              ],
              gradeIntervals: [
                { grade: "grade-b-1", lowerBound: 0, upperBound: 10 },
                { grade: "grade-b-2", lowerBound: 10 },
              ],
            }),
            sourceVersionRef: SECOND_STANDARD_SOURCE_VERSION,
          },
        ],
      });

      expect(snapshot.relations.map(({ overlap }) => [overlap.lower, overlap.upper])).toEqual([
        [0, 10],
        [10, 20],
      ]);
    });
  });

  describe("basis 成员清单", () => {
    const member = (ruleId: string): AssessmentBasisReleaseSetMemberV1 => ({
      releaseRef: releaseFor(ruleId),
      revisionRef: revisionFor(ruleId),
      artifactRef: {
        kind: "content-artifact",
        reference: { entityId: `artifact-${ruleId}`, versionId: "1" },
      },
      contentDigest: "e".repeat(64),
    });

    const configurationMember = (
      definitionType: AssessmentConfigurationDefinitionTypeV1,
    ): {
      readonly definitionType: AssessmentConfigurationDefinitionTypeV1;
      readonly releaseRef: KnowledgeReleaseRefV1;
      readonly revisionRef: KnowledgeRevisionRefV1;
      readonly artifactRef: AssessmentBasisReleaseSetMemberV1["artifactRef"];
      readonly contentDigest: string;
    } => ({
      definitionType,
      releaseRef: {
        kind: "knowledge-release",
        reference: { entityId: `release-${definitionType}`, versionId: "1" },
      },
      revisionRef: {
        kind: "knowledge-revision",
        reference: { entityId: `revision-${definitionType}`, versionId: "1" },
      },
      artifactRef: {
        kind: "content-artifact",
        reference: { entityId: `artifact-${definitionType}`, versionId: "1" },
      },
      contentDigest: "f".repeat(64),
    });

    it("basis 成员清单固定精确引用且配置成员恰好 11 类", () => {
      const members = buildAssessmentBasisMembers({
        applicableRuleSetMember: member("applicable-rule-set"),
        scoringRuleMembers: [member("rule-b"), member("rule-a")],
        configurationMembers: [...ASSESSMENT_CONFIGURATION_DEFINITION_TYPES_V1]
          .sort()
          .map(configurationMember),
      });
      expect(members.configurationMembers).toHaveLength(11);
      expect(members.configurationMembers.map((entry) => entry.definitionType)).toEqual(
        [...ASSESSMENT_CONFIGURATION_DEFINITION_TYPES_V1].sort(),
      );
      expect(
        members.scoringRuleMembers.map((entry) => entry.releaseRef.reference.entityId),
      ).toEqual(["release-rule-a", "release-rule-b"]);
      // 重复成员是整体失败，不得静默去重或部分返回。
      expect(() =>
        buildAssessmentBasisMembers({
          applicableRuleSetMember: member("applicable-rule-set"),
          scoringRuleMembers: [member("rule-a"), member("rule-a")],
          configurationMembers: [...ASSESSMENT_CONFIGURATION_DEFINITION_TYPES_V1]
            .sort()
            .map(configurationMember),
        }),
      ).toThrowError(/BUSINESS_BLOCKED/u);
    });

    it("basis 规则成员与摘要与适用规则集 included refs 双向完备", () => {
      const document: ApplicableRuleSetDocumentV1 = {
        schemaVersion: "1",
        projectRevisionRef: SCORING_RULES_FIXTURE_PROJECT_REVISION,
        applicabilitySnapshotRef: {
          kind: "applicability-metadata-snapshot",
          reference: { entityId: "applicability-snapshot", versionId: "1" },
        },
        applicability: {
          constructionMethod: "盾构法",
          stratumCondition: "软土地层",
          engineeringStage: "盾构掘进",
        },
        configurationSetRef: SCORING_RULES_FIXTURE_CONFIGURATION_SET_REF,
        compatibilityRef: { entityId: "compatibility-fixture", versionId: "1" },
        assemblyPolicyRef: { entityId: "scoring-rule-assembly-policy", versionId: "1" },
        requiredAt: "2030-01-01T00:00:00.000Z",
        includedMembers: [
          {
            ruleId: "rule-a",
            ruleVersion: { entityId: "rule-a", versionId: "sha256:1" },
            ...member("rule-a"),
          },
        ],
        decisions: [
          {
            ruleId: "rule-a",
            ruleVersion: { entityId: "rule-a", versionId: "sha256:1" },
            decision: "included",
            reasonCode: "three-dimensional-match",
            matchedDimensions: ["施工工法数据"],
            relationRefs: [],
          },
        ],
      };

      const projected = projectApplicableRuleSetMembers(document);
      expect(projected).toEqual([member("rule-a")]);
      expect(() =>
        assertScoringRuleMembersMatchApplicableRuleSet({
          document,
          scoringRuleMembers: projected,
        }),
      ).not.toThrow();
      expect(() =>
        assertScoringRuleMembersMatchApplicableRuleSet({
          document,
          scoringRuleMembers: [...projected, member("rule-extra")],
        }),
      ).toThrowError(/BUSINESS_BLOCKED/u);
      // 重复成员同样整体失败：不允许去重后伪装成一致。
      expect(() =>
        assertScoringRuleMembersMatchApplicableRuleSet({
          document,
          scoringRuleMembers: [...projected, member("rule-a")],
        }),
      ).toThrowError(/BUSINESS_BLOCKED/u);
    });

    it("依据成员按规则释放合并：同一释放下多条入选规则合并为一个成员，冲突整体失败", () => {
      // 依据成员装的是**释放**而不是规则：一次发布承载一份累积规则集，同一释放下的多条
      // 入选规则在依据投影时必须合并，否则同一份发布会在依据里重复出现。
      // 规则身份各不相同，释放/修订/工件/摘要逐字一致——两条规则来自同一次发布。
      const sameReleaseMember: AssessmentBasisReleaseSetMemberV1 = {
        ...member("rule-a"),
        releaseRef: releaseFor("rule-a"),
      };
      const documentOf = (
        includedMembers: readonly {
          readonly ruleId: string;
          readonly ruleVersion: { readonly entityId: string; readonly versionId: string };
          readonly releaseRef: KnowledgeReleaseRefV1;
          readonly revisionRef: KnowledgeRevisionRefV1;
          readonly artifactRef: AssessmentBasisReleaseSetMemberV1["artifactRef"];
          readonly contentDigest: string;
        }[],
      ): ApplicableRuleSetDocumentV1 => ({
        schemaVersion: "1",
        projectRevisionRef: SCORING_RULES_FIXTURE_PROJECT_REVISION,
        applicabilitySnapshotRef: {
          kind: "applicability-metadata-snapshot",
          reference: { entityId: "applicability-snapshot", versionId: "1" },
        },
        applicability: {
          constructionMethod: "盾构法",
          stratumCondition: "软土地层",
          engineeringStage: "盾构掘进",
        },
        configurationSetRef: SCORING_RULES_FIXTURE_CONFIGURATION_SET_REF,
        compatibilityRef: { entityId: "compatibility-fixture", versionId: "1" },
        assemblyPolicyRef: { entityId: "scoring-rule-assembly-policy", versionId: "1" },
        requiredAt: "2030-01-01T00:00:00.000Z",
        includedMembers: includedMembers.map((entry) => ({ ...entry })),
        decisions: includedMembers.map((entry) => ({
          ruleId: entry.ruleId,
          ruleVersion: entry.ruleVersion,
          decision: "included",
          reasonCode: "three-dimensional-match",
          matchedDimensions: ["施工工法数据"],
          relationRefs: [],
        })),
      });

      const merged = projectApplicableRuleSetMembers(
        documentOf([
          {
            ruleId: "rule-a",
            ruleVersion: { entityId: "rule-a", versionId: "sha256:1" },
            ...sameReleaseMember,
          },
          {
            ruleId: "rule-b",
            ruleVersion: { entityId: "rule-b", versionId: "sha256:2" },
            ...sameReleaseMember,
          },
        ]),
      );
      expect(merged).toEqual([sameReleaseMember]);

      // 同一释放下的摘要不一致说明发布事实自相矛盾：整体失败，不保留第一项也不取多数。
      expect(() =>
        projectApplicableRuleSetMembers(
          documentOf([
            {
              ruleId: "rule-a",
              ruleVersion: { entityId: "rule-a", versionId: "sha256:1" },
              ...sameReleaseMember,
            },
            {
              ruleId: "rule-b",
              ruleVersion: { entityId: "rule-b", versionId: "sha256:2" },
              ...sameReleaseMember,
              contentDigest: "f".repeat(64),
            },
          ]),
        ),
      ).toThrowError(/BUSINESS_BLOCKED/u);
    });

    it("basis 无正文：strict 请求与顶层三分支结果不接受正文、包装或伪身份", () => {
      const parsed = AssessmentBasisReleaseSetMembersV1Schema.safeParse({
        applicableRuleSetMember: { ...member("applicable-rule-set"), displayName: "规则集" },
        scoringRuleMembers: [member("rule-a")],
        configurationMembers: ASSESSMENT_CONFIGURATION_DEFINITION_TYPES_V1.map(configurationMember),
      });
      expect(parsed.success).toBe(false);

      const requestPayload = {
        requestId: "request-1",
        idempotencyKey: "idempotency-1",
        requestedAt: "2030-01-01T00:00:00.000Z",
        authorization: {
          schemaVersion: "2",
          authorizationContextRef: {
            kind: "authorization-context",
            reference: { entityId: "authorization-context-1", versionId: "1" },
          },
          actorId: "actor-1",
          projectId: "project-1",
          grantedActions: ["assemble-applicable-rule-set"],
          spatialScopeRefs: [],
          sourceAccessGrantRefs: [],
          authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
          decidedAt: "2030-01-01T00:00:00.000Z",
          invocation: { kind: "human" },
        },
        assessmentBasisReleaseSetRef: {
          kind: "assessment-basis-release-set",
          reference: { entityId: "basis-1", versionId: "1" },
        },
      };
      expect(ReadAssessmentBasisReleaseSetV1Schema.safeParse(requestPayload).success).toBe(true);
      expect(
        ReadAssessmentBasisReleaseSetV1Schema.safeParse({
          ...requestPayload,
          authorization: {
            ...requestPayload.authorization,
            grantedActions: ["submit-rule-and-knowledge-revision"],
          },
        }).success,
      ).toBe(true);
      // 工程与 actor 只能来自 C06 验证结果；latest/列表选择器一律拒绝。
      for (const forbidden of [
        { projectId: "project-1" },
        { actorId: "actor-1" },
        { latest: true },
        { name: "basis" },
      ]) {
        expect(
          ReadAssessmentBasisReleaseSetV1Schema.safeParse({ ...requestPayload, ...forbidden })
            .success,
        ).toBe(false);
      }

      const members = AssessmentBasisReleaseSetMembersV1Schema.parse({
        applicableRuleSetMember: member("applicable-rule-set"),
        scoringRuleMembers: [member("rule-a")],
        configurationMembers: [...ASSESSMENT_CONFIGURATION_DEFINITION_TYPES_V1]
          .sort()
          .map(configurationMember),
      });
      const succeeded = AssessmentBasisReleaseSetReadResultV1Schema.safeParse({
        kind: "succeeded",
        schemaVersion: "1",
        assessmentBasisReleaseSetRef: requestPayload.assessmentBasisReleaseSetRef,
        memberDigest: "a".repeat(64),
        ...members,
      });
      expect(succeeded.success).toBe(true);
      if (succeeded.success) {
        expect(Object.keys(succeeded.data).sort()).toEqual([
          "applicableRuleSetMember",
          "assessmentBasisReleaseSetRef",
          "configurationMembers",
          "kind",
          "memberDigest",
          "schemaVersion",
          "scoringRuleMembers",
        ]);
      }
      // 旧的 `{releaseSet}` 包装与内部字段名不再被接受。
      expect(
        AssessmentBasisReleaseSetReadResultV1Schema.safeParse({
          kind: "succeeded",
          releaseSet: { memberDigest: "a".repeat(64) },
        }).success,
      ).toBe(false);

      const moduleError = {
        code: "AUTHORIZATION_DENIED",
        category: "authorization",
        retryable: false,
        stageCode: "scoring-rules.authorization_denied",
        occurredAt: "2030-01-01T00:00:00.000Z",
        causalRunId: "request-1",
        requiredActions: ["assemble-applicable-rule-set"],
        authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
      };
      expect(
        AssessmentBasisReleaseSetReadResultV1Schema.safeParse({
          kind: "unavailable",
          error: moduleError,
        }).success,
      ).toBe(true);
      expect(
        AssessmentBasisReleaseSetReadResultV1Schema.safeParse({
          kind: "failed",
          error: moduleError,
        }).success,
      ).toBe(false);
      expect(
        AssessmentBasisReleaseSetReadResultV1Schema.safeParse({
          kind: "failed",
          error: {
            code: "TRANSIENT_FAILURE",
            category: "technical",
            retryable: true,
            stageCode: "scoring-rules.transient_failure",
            occurredAt: "2030-01-01T00:00:00.000Z",
            causalRunId: "request-1",
            attempt: 1,
            retryPolicyRef: { entityId: "retry-policy", versionId: "1" },
            diagnosticRef: {
              kind: "diagnostic-artifact",
              reference: { entityId: "diagnostic-1", versionId: "1" },
            },
          },
        }).success,
      ).toBe(true);
      expect(AssessmentBasisReleaseSetReadResultV1Schema.safeParse({ kind: "other" }).success).toBe(
        false,
      );
    });

    it("basis 读取幂等：相同规范载荷解析为同一请求与同一成员摘要", () => {
      const payload = {
        applicableRuleSetMember: member("applicable-rule-set"),
        scoringRuleMembers: [member("rule-a")],
        configurationMembers: [...ASSESSMENT_CONFIGURATION_DEFINITION_TYPES_V1]
          .sort()
          .map(configurationMember),
      };
      const first = AssessmentBasisReleaseSetMembersV1Schema.parse(payload);
      const second = AssessmentBasisReleaseSetMembersV1Schema.parse(
        JSON.parse(JSON.stringify(payload)) as unknown,
      );
      expect(JSON.stringify(first)).toBe(JSON.stringify(second));
      expect(buildAssessmentBasisMembers(payload)).toEqual(first);
    });
  });

  it("候选 schema 只接受 add-rule 与 replace-rule 操作", () => {
    expect(
      ScoringRuleAuthoringCandidateV1Schema.safeParse({
        schemaVersion: "1",
        candidateVersion: 1,
        operations: [{ kind: "delete-rule", ruleId: "rule-a" }],
      }).success,
    ).toBe(false);
    const replace = ScoringRuleAuthoringCandidateV1Schema.safeParse(
      makeScoringRuleCandidate({
        operations: [
          {
            kind: "replace-rule",
            ruleId: "rule-ground-settlement",
            baseRuleVersion: { entityId: "rule-ground-settlement", versionId: "sha256:base" },
            rule: makeScoringRule(),
            sourceVersionRef: REAL_STANDARD_SOURCE_VERSION,
            evidenceReferences: makeScoringRuleSourceBinding().evidenceReferences,
          },
        ],
      }),
    );
    expect(replace.success).toBe(true);
  });
});
