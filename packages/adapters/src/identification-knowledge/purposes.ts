/**
 * C17 识别知识工件的用途码。
 *
 * 独立成叶子模块：C17 适配器依赖治理模块，而治理读面需要同一组用途码判定
 * "这一类正文允许哪种登记用途"。放在这里让两侧共用同一份事实，且不形成循环依赖。
 */

/** 旧已登记用途：历史识别知识包按此用途登记，仍按同一类正文精确只读。 */
export const IDENTIFICATION_KNOWLEDGE_PACKAGE_PURPOSE_V1 = "identification-knowledge-package";

/** 正式候选用途：C17 正式写入与发布登记的包按此用途。 */
export const IDENTIFICATION_KNOWLEDGE_CANDIDATE_PURPOSE_V1 =
  "identification-knowledge-candidate-package";
