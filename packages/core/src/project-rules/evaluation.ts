import {
  ProjectRuleInputV1Schema,
  RuleExpressionV1Schema,
  type ProjectRuleInputV1,
  type RuleExpressionV1,
} from "@riskflow/contracts/project-rules";

export type RuleEvaluationScalar = string | number | boolean;

export interface RuleEvaluationValue {
  readonly value: RuleEvaluationScalar;
  readonly unit?: string;
}

type MethodReference = Extract<RuleExpressionV1, { kind: "method" }>["methodRef"];

export interface RuleEvaluationMethodValueSignature {
  readonly dataType: ProjectRuleInputV1["dataType"];
  readonly unit?: string;
}

export interface RuleEvaluationMethodSignature {
  readonly arguments: Readonly<Record<string, RuleEvaluationMethodValueSignature>>;
  readonly result: RuleEvaluationMethodValueSignature;
}

export interface RuleEvaluationMethodRegistration {
  readonly methodRef: MethodReference;
  readonly signature?: RuleEvaluationMethodSignature;
  readonly evaluate: (
    arguments_: Readonly<Record<string, RuleEvaluationValue>>,
  ) => RuleEvaluationValue;
}

export type RuleEvaluationIssueCode =
  | "invalid-expression"
  | "invalid-input"
  | "duplicate-input"
  | "unknown-input"
  | "missing-input"
  | "type-mismatch"
  | "unit-mismatch"
  | "domain-violation"
  | "division-by-zero"
  | "non-finite"
  | "unsupported-method"
  | "invalid-method-result"
  | "method-error";

export interface RuleEvaluationIssue {
  readonly code: RuleEvaluationIssueCode;
  readonly path: string;
  readonly message: string;
  readonly inputId?: string;
}

export type RuleEvaluationResult =
  | {
      readonly ok: true;
      readonly value: RuleEvaluationScalar;
      readonly unit?: string;
    }
  | {
      readonly ok: false;
      readonly issues: readonly RuleEvaluationIssue[];
    };

export interface ValidateRuleExpressionInput {
  readonly expression: RuleExpressionV1;
  readonly inputs: readonly ProjectRuleInputV1[];
  readonly methods?: readonly RuleEvaluationMethodRegistration[];
  readonly expectedType?: ProjectRuleInputV1["dataType"];
}

export type RuleExpressionValidationResult =
  | {
      readonly ok: true;
      readonly dataType: ProjectRuleInputV1["dataType"];
      readonly unit?: string;
    }
  | { readonly ok: false; readonly issues: readonly RuleEvaluationIssue[] };

export interface EvaluateRuleExpressionInput {
  readonly expression: RuleExpressionV1;
  readonly inputs: readonly ProjectRuleInputV1[];
  readonly values: Readonly<Record<string, RuleEvaluationValue | undefined>>;
  readonly methods?: readonly RuleEvaluationMethodRegistration[];
}

interface Unit {
  readonly numerator: readonly string[];
  readonly denominator: readonly string[];
}

interface EvaluationValue {
  readonly value: RuleEvaluationScalar;
  readonly unit: Unit;
}

interface StaticValue {
  readonly dataType: ProjectRuleInputV1["dataType"];
  readonly unit: Unit;
}

type Evaluation =
  | { readonly ok: true; readonly value: EvaluationValue }
  | { readonly ok: false; readonly issue: RuleEvaluationIssue };

type BinaryExpression = Extract<
  RuleExpressionV1,
  { readonly left: RuleExpressionV1; readonly right: RuleExpressionV1 }
>;

const dimensionless: Unit = { numerator: [], denominator: [] };

const normalizeUnit = (numerator: readonly string[], denominator: readonly string[]): Unit => {
  const remaining = new Map<string, number>();
  for (const unit of denominator) {
    remaining.set(unit, (remaining.get(unit) ?? 0) + 1);
  }
  const remainingNumerator: string[] = [];
  for (const unit of numerator) {
    const count = remaining.get(unit) ?? 0;
    if (count === 0) {
      remainingNumerator.push(unit);
    } else if (count === 1) {
      remaining.delete(unit);
    } else {
      remaining.set(unit, count - 1);
    }
  }
  const remainingDenominator = [...remaining.entries()].flatMap(([unit, count]) =>
    Array.from({ length: count }, () => unit),
  );
  return {
    numerator: remainingNumerator.sort(),
    denominator: remainingDenominator.sort(),
  };
};

const declaredUnit = (unit: string | undefined): Unit => {
  if (unit === undefined) return dimensionless;
  const opaque = { numerator: [unit], denominator: [] };
  const numerator: string[] = [];
  const denominator: string[] = [];
  const factors: number[] = [];
  let factor = 1;
  let operator = 1;
  let expectingTerm = true;
  for (const token of unit.match(/[^*/()\s]+|[*/()]/gu) ?? []) {
    if (token === "*" || token === "/") {
      if (expectingTerm) return opaque;
      operator = token === "/" ? -1 : 1;
      expectingTerm = true;
    } else if (token === "(") {
      if (!expectingTerm) return opaque;
      factors.push(factor);
      factor *= operator;
      operator = 1;
    } else if (token === ")") {
      if (expectingTerm || factors.length === 0) return opaque;
      factor = factors.pop()!;
    } else {
      if (!expectingTerm) return opaque;
      if (token !== "1") (factor * operator === 1 ? numerator : denominator).push(token);
      expectingTerm = false;
    }
  }
  return expectingTerm || factors.length > 0 ? opaque : normalizeUnit(numerator, denominator);
};

const renderUnit = (unit: Unit): string | undefined => {
  if (unit.numerator.length === 0 && unit.denominator.length === 0) return undefined;
  if (unit.denominator.length === 0) return unit.numerator.join("*");
  const denominator =
    unit.denominator.length === 1 ? unit.denominator[0]! : "(" + unit.denominator.join("*") + ")";
  if (unit.numerator.length === 0) return "1/" + denominator;
  return unit.numerator.join("*") + "/" + denominator;
};

const sameUnit = (left: Unit, right: Unit): boolean =>
  left.numerator.length === right.numerator.length &&
  left.denominator.length === right.denominator.length &&
  left.numerator.every((unit, index) => unit === right.numerator[index]) &&
  left.denominator.every((unit, index) => unit === right.denominator[index]);

const valueSignatureMismatch = (
  dataType: ProjectRuleInputV1["dataType"],
  unit: Unit,
  expected: RuleEvaluationMethodValueSignature,
): "type-mismatch" | "unit-mismatch" | undefined => {
  if (dataType !== expected.dataType) return "type-mismatch";
  if (!sameUnit(unit, declaredUnit(expected.unit))) return "unit-mismatch";
  return undefined;
};

const multiplyUnits = (left: Unit, right: Unit): Unit =>
  normalizeUnit(
    [...left.numerator, ...right.numerator],
    [...left.denominator, ...right.denominator],
  );

const divideUnits = (left: Unit, right: Unit): Unit =>
  normalizeUnit(
    [...left.numerator, ...right.denominator],
    [...left.denominator, ...right.numerator],
  );

const ruleEvaluationIssue = (
  code: RuleEvaluationIssueCode,
  path: string,
  message: string,
  inputId?: string,
): RuleEvaluationIssue => ({
  code,
  path,
  message,
  ...(inputId === undefined ? {} : { inputId }),
});

const issue = (
  code: RuleEvaluationIssueCode,
  path: string,
  message: string,
  inputId?: string,
): Evaluation => ({
  ok: false,
  issue: ruleEvaluationIssue(code, path, message, inputId),
});

const schemaMessage = (error: {
  readonly issues: readonly { readonly path: readonly PropertyKey[]; readonly message: string }[];
}): string =>
  error.issues
    .map((entry) => {
      const path = entry.path.map(String).join(".");
      return path.length === 0 ? entry.message : path + ": " + entry.message;
    })
    .join("; ") || "invalid value";

const validateInputDeclaration = (
  declaration: ProjectRuleInputV1,
  path: string,
  issues: RuleEvaluationIssue[],
): void => {
  if (declaration.unit !== undefined && declaration.dataType !== "number") {
    issues.push(
      ruleEvaluationIssue(
        "invalid-input",
        path,
        "only number input declarations may declare a unit",
      ),
    );
  }
  const domain = declaration.valueDomain;
  if (domain === undefined) return;
  if (declaration.dataType !== "number" && (domain.min !== undefined || domain.max !== undefined)) {
    issues.push(
      ruleEvaluationIssue(
        "invalid-input",
        path,
        "numeric domain bounds require a number input declaration",
      ),
    );
  }
  if (domain.min !== undefined && domain.max !== undefined && domain.min > domain.max) {
    issues.push(
      ruleEvaluationIssue(
        "invalid-input",
        path,
        "input domain minimum must not exceed its maximum",
      ),
    );
  }
  if (domain.values?.some((value) => typeof value !== declaration.dataType)) {
    issues.push(
      ruleEvaluationIssue(
        "invalid-input",
        path,
        "input domain values must match the declared data type",
      ),
    );
  }
};

const isScalar = (value: unknown): value is RuleEvaluationScalar =>
  typeof value === "string" || typeof value === "boolean" || typeof value === "number";

const scalarDataType = (value: RuleEvaluationScalar): ProjectRuleInputV1["dataType"] =>
  typeof value as ProjectRuleInputV1["dataType"];

const inputValue = (declaration: ProjectRuleInputV1, value: unknown, path: string): Evaluation => {
  if (
    typeof value !== "object" ||
    value === null ||
    !("value" in value) ||
    !isScalar(value.value)
  ) {
    return issue("type-mismatch", path, "input binding must contain a scalar value");
  }
  if (typeof value.value !== declaration.dataType) {
    return issue("type-mismatch", path, "input value does not match its declared data type");
  }
  if (typeof value.value === "number" && !Number.isFinite(value.value)) {
    return issue("non-finite", path, "input value must be finite");
  }
  const actualUnit = "unit" in value ? value.unit : undefined;
  if (actualUnit !== undefined && typeof actualUnit !== "string") {
    return issue("unit-mismatch", path, "input unit must be a string");
  }
  if (
    actualUnit !== declaration.unit ||
    (declaration.dataType !== "number" && declaration.unit !== undefined)
  ) {
    return issue("unit-mismatch", path, "input unit does not match its declaration");
  }

  const domain = declaration.valueDomain;
  if (domain !== undefined) {
    if (domain.min !== undefined) {
      if (typeof value.value !== "number" || value.value < domain.min) {
        return issue("domain-violation", path, "input value is below its declared domain");
      }
    }
    if (domain.max !== undefined) {
      if (typeof value.value !== "number" || value.value > domain.max) {
        return issue("domain-violation", path, "input value is above its declared domain");
      }
    }
    if (
      domain.values !== undefined &&
      !domain.values.some(
        (candidate) => typeof candidate === typeof value.value && candidate === value.value,
      )
    ) {
      return issue("domain-violation", path, "input value is outside its declared domain");
    }
  }

  return {
    ok: true,
    value: { value: value.value, unit: declaredUnit(declaration.unit) },
  };
};

export const validateRuleExpression = (
  input: ValidateRuleExpressionInput,
): RuleExpressionValidationResult => {
  const expression = RuleExpressionV1Schema.safeParse(input.expression);
  if (!expression.success) {
    return {
      ok: false,
      issues: [ruleEvaluationIssue("invalid-expression", "$", schemaMessage(expression.error))],
    };
  }

  const issues: RuleEvaluationIssue[] = [];
  const declarations = new Map<string, ProjectRuleInputV1>();
  for (let index = 0; index < input.inputs.length; index += 1) {
    const path = "$.inputs[" + index + "]";
    const declaration = ProjectRuleInputV1Schema.safeParse(input.inputs[index]);
    if (!declaration.success) {
      issues.push(ruleEvaluationIssue("invalid-input", path, schemaMessage(declaration.error)));
      continue;
    }
    if (declarations.has(declaration.data.inputId)) {
      issues.push(
        ruleEvaluationIssue(
          "duplicate-input",
          path,
          "input declarations must have unique inputId values",
          declaration.data.inputId,
        ),
      );
    }
    validateInputDeclaration(declaration.data, path, issues);
    if (!declarations.has(declaration.data.inputId)) {
      declarations.set(declaration.data.inputId, declaration.data);
    }
  }

  const validateNode = (node: RuleExpressionV1, path: string): StaticValue | undefined => {
    switch (node.kind) {
      case "input": {
        const declaration = declarations.get(node.inputId);
        if (declaration === undefined) {
          issues.push(
            ruleEvaluationIssue(
              "unknown-input",
              path,
              "expression references an undeclared input",
              node.inputId,
            ),
          );
          return undefined;
        }
        return {
          dataType: declaration.dataType,
          unit: declaredUnit(declaration.unit),
        };
      }
      case "literal": {
        const dataType = scalarDataType(node.value);
        if (node.unit !== undefined && dataType !== "number") {
          issues.push(
            ruleEvaluationIssue("unit-mismatch", path, "only numeric literals may declare a unit"),
          );
        }
        return {
          dataType,
          unit: dataType === "number" ? declaredUnit(node.unit) : dimensionless,
        };
      }
      case "all":
      case "any":
        for (let index = 0; index < node.operands.length; index += 1) {
          const operandPath = path + ".operands[" + index + "]";
          const operand = validateNode(node.operands[index]!, operandPath);
          if (operand !== undefined && operand.dataType !== "boolean") {
            issues.push(
              ruleEvaluationIssue("type-mismatch", operandPath, "logical operands must be boolean"),
            );
          }
        }
        return { dataType: "boolean", unit: dimensionless };
      case "not": {
        const operand = validateNode(node.operand, path + ".operand");
        if (operand !== undefined && operand.dataType !== "boolean") {
          issues.push(
            ruleEvaluationIssue("type-mismatch", path, "logical operands must be boolean"),
          );
        }
        return { dataType: "boolean", unit: dimensionless };
      }
      case "abs": {
        const operand = validateNode(node.operand, path + ".operand");
        if (operand === undefined || operand.dataType !== "number") {
          if (operand !== undefined) {
            issues.push(
              ruleEvaluationIssue("type-mismatch", path, "abs requires a numeric operand"),
            );
          }
          return undefined;
        }
        return { dataType: "number", unit: operand.unit };
      }
      case "lt":
      case "lte":
      case "eq":
      case "gte":
      case "gt": {
        const left = validateNode(node.left, path + ".left");
        const right = validateNode(node.right, path + ".right");
        if (left !== undefined && right !== undefined) {
          if (left.dataType !== right.dataType) {
            issues.push(
              ruleEvaluationIssue(
                "type-mismatch",
                path,
                "comparison operands must have the same type",
              ),
            );
          } else if (node.kind !== "eq" && left.dataType === "boolean") {
            issues.push(
              ruleEvaluationIssue(
                "type-mismatch",
                path,
                "ordered comparisons require numbers or strings",
              ),
            );
          } else if (left.dataType === "number" && !sameUnit(left.unit, right.unit)) {
            issues.push(
              ruleEvaluationIssue(
                "unit-mismatch",
                path,
                "comparison operands must have the same unit",
              ),
            );
          }
        }
        return { dataType: "boolean", unit: dimensionless };
      }
      case "add":
      case "subtract":
      case "multiply":
      case "divide": {
        if (node.kind === "divide" && node.right.kind === "literal" && node.right.value === 0) {
          issues.push(
            ruleEvaluationIssue("division-by-zero", path, "division by zero is not allowed"),
          );
        }
        const left = validateNode(node.left, path + ".left");
        const right = validateNode(node.right, path + ".right");
        if (left === undefined || right === undefined) return undefined;
        if (left.dataType !== "number" || right.dataType !== "number") {
          issues.push(
            ruleEvaluationIssue("type-mismatch", path, "arithmetic operands must be numbers"),
          );
          return undefined;
        }
        if ((node.kind === "add" || node.kind === "subtract") && !sameUnit(left.unit, right.unit)) {
          issues.push(
            ruleEvaluationIssue(
              "unit-mismatch",
              path,
              "addition and subtraction require the same unit",
            ),
          );
        }
        return {
          dataType: "number",
          unit:
            node.kind === "multiply"
              ? multiplyUnits(left.unit, right.unit)
              : node.kind === "divide"
                ? divideUnits(left.unit, right.unit)
                : left.unit,
        };
      }
      case "in": {
        const value = validateNode(node.value, path + ".value");
        if (value !== undefined) {
          if (value.unit.numerator.length > 0 || value.unit.denominator.length > 0) {
            issues.push(
              ruleEvaluationIssue(
                "unit-mismatch",
                path,
                "in values have no unit declarations and require a unitless operand",
              ),
            );
          }
          for (let index = 0; index < node.values.length; index += 1) {
            if (typeof node.values[index] !== value.dataType) {
              issues.push(
                ruleEvaluationIssue(
                  "type-mismatch",
                  path + ".values[" + index + "]",
                  "in values must match the operand type",
                ),
              );
            }
          }
        } else {
          const enumType = typeof node.values[0];
          for (let index = 1; index < node.values.length; index += 1) {
            if (typeof node.values[index] !== enumType) {
              issues.push(
                ruleEvaluationIssue(
                  "type-mismatch",
                  path + ".values[" + index + "]",
                  "in values must have the same type",
                ),
              );
            }
          }
        }
        return { dataType: "boolean", unit: dimensionless };
      }
      case "interval": {
        const value = validateNode(node.value, path + ".value");
        if (value !== undefined) {
          if (value.dataType !== "number") {
            issues.push(
              ruleEvaluationIssue("type-mismatch", path, "interval requires a numeric operand"),
            );
          } else if (!sameUnit(value.unit, declaredUnit(node.unit))) {
            issues.push(
              ruleEvaluationIssue(
                "unit-mismatch",
                path,
                "interval operand and bounds must have the same unit",
              ),
            );
          }
        }
        return { dataType: "boolean", unit: dimensionless };
      }
      case "method": {
        const registration = input.methods?.find(
          (candidate) =>
            candidate.methodRef.entityId === node.methodRef.entityId &&
            candidate.methodRef.versionId === node.methodRef.versionId,
        );
        const arguments_ = new Map<string, StaticValue | undefined>();
        for (const [name, argument] of Object.entries(node.arguments)) {
          arguments_.set(name, validateNode(argument, path + ".arguments." + name));
        }
        const signature = registration?.signature;
        if (signature === undefined) {
          issues.push(
            ruleEvaluationIssue(
              "unsupported-method",
              path,
              "method requires an exact reviewed registration with a static signature",
            ),
          );
          return undefined;
        }
        for (const [name, expected] of Object.entries(signature.arguments)) {
          const argumentPath = path + ".arguments." + name;
          if (!arguments_.has(name)) {
            issues.push(
              ruleEvaluationIssue(
                "type-mismatch",
                argumentPath,
                "method signature requires this argument",
              ),
            );
            continue;
          }
          const argument = arguments_.get(name);
          if (argument === undefined) continue;
          const mismatch = valueSignatureMismatch(argument.dataType, argument.unit, expected);
          if (mismatch !== undefined) {
            issues.push(
              ruleEvaluationIssue(
                mismatch,
                argumentPath,
                mismatch === "type-mismatch"
                  ? "method argument does not match its declared data type"
                  : "method argument does not match its declared unit",
              ),
            );
          }
        }
        for (const name of arguments_.keys()) {
          if (!Object.hasOwn(signature.arguments, name)) {
            issues.push(
              ruleEvaluationIssue(
                "type-mismatch",
                path + ".arguments." + name,
                "method signature does not declare this argument",
              ),
            );
          }
        }
        if (signature.result.unit !== undefined && signature.result.dataType !== "number") {
          issues.push(
            ruleEvaluationIssue(
              "unit-mismatch",
              path,
              "only numeric method results may declare a unit",
            ),
          );
          return undefined;
        }
        return {
          dataType: signature.result.dataType,
          unit: declaredUnit(signature.result.unit),
        };
      }
    }
  };

  const result = validateNode(expression.data, "$");
  if (result !== undefined && issues.length === 0) {
    const expectedType = input.expectedType ?? "boolean";
    if (result.dataType !== expectedType) {
      issues.push(
        ruleEvaluationIssue("type-mismatch", "$", "expression result must be " + expectedType),
      );
    }
  }
  if (issues.length > 0) return { ok: false, issues };
  if (result === undefined) {
    return {
      ok: false,
      issues: [ruleEvaluationIssue("invalid-expression", "$", "expression could not be resolved")],
    };
  }
  const unit = renderUnit(result.unit);
  return {
    ok: true,
    dataType: result.dataType,
    ...(unit === undefined ? {} : { unit }),
  };
};

const evaluateEntries = (
  node: Extract<RuleExpressionV1, { kind: "all" | "any" }>,
  path: string,
  evaluateNode: (node: RuleExpressionV1, path: string) => Evaluation,
): Evaluation => {
  const values: boolean[] = [];
  for (let index = 0; index < node.operands.length; index += 1) {
    const result = evaluateNode(node.operands[index]!, path + ".operands[" + index + "]");
    if (!result.ok) return result;
    if (typeof result.value.value !== "boolean") {
      return issue(
        "type-mismatch",
        path + ".operands[" + index + "]",
        "logical operands must be boolean",
      );
    }
    values.push(result.value.value);
  }
  return {
    ok: true,
    value: {
      value: node.kind === "all" ? values.every(Boolean) : values.some(Boolean),
      unit: dimensionless,
    },
  };
};

const evaluateComparison = (
  node: BinaryExpression,
  path: string,
  evaluateNode: (node: RuleExpressionV1, path: string) => Evaluation,
): Evaluation => {
  const left = evaluateNode(node.left, path + ".left");
  if (!left.ok) return left;
  const right = evaluateNode(node.right, path + ".right");
  if (!right.ok) return right;
  if (typeof left.value.value !== typeof right.value.value) {
    return issue("type-mismatch", path, "comparison operands must have the same type");
  }
  if (typeof left.value.value === "number" && !sameUnit(left.value.unit, right.value.unit)) {
    return issue("unit-mismatch", path, "comparison operands must have the same unit");
  }

  let matched: boolean;
  if (typeof left.value.value === "string" && typeof right.value.value === "string") {
    matched =
      node.kind === "eq"
        ? left.value.value === right.value.value
        : node.kind === "lt"
          ? left.value.value < right.value.value
          : node.kind === "lte"
            ? left.value.value <= right.value.value
            : node.kind === "gte"
              ? left.value.value >= right.value.value
              : left.value.value > right.value.value;
  } else if (typeof left.value.value === "number" && typeof right.value.value === "number") {
    matched =
      node.kind === "eq"
        ? left.value.value === right.value.value
        : node.kind === "lt"
          ? left.value.value < right.value.value
          : node.kind === "lte"
            ? left.value.value <= right.value.value
            : node.kind === "gte"
              ? left.value.value >= right.value.value
              : left.value.value > right.value.value;
  } else if (
    node.kind === "eq" &&
    typeof left.value.value === "boolean" &&
    typeof right.value.value === "boolean"
  ) {
    matched = left.value.value === right.value.value;
  } else {
    return issue("type-mismatch", path, "ordered comparisons require numbers or strings");
  }

  return {
    ok: true,
    value: { value: matched, unit: dimensionless },
  };
};

const evaluateArithmetic = (
  node: BinaryExpression,
  path: string,
  evaluateNode: (node: RuleExpressionV1, path: string) => Evaluation,
): Evaluation => {
  const left = evaluateNode(node.left, path + ".left");
  if (!left.ok) return left;
  const right = evaluateNode(node.right, path + ".right");
  if (!right.ok) return right;
  if (typeof left.value.value !== "number" || typeof right.value.value !== "number") {
    return issue("type-mismatch", path, "arithmetic operands must be numbers");
  }
  if (
    (node.kind === "add" || node.kind === "subtract") &&
    !sameUnit(left.value.unit, right.value.unit)
  ) {
    return issue("unit-mismatch", path, "addition and subtraction require the same unit");
  }
  if (node.kind === "divide" && right.value.value === 0) {
    return issue("division-by-zero", path, "division by zero is not allowed");
  }

  const value =
    node.kind === "add"
      ? left.value.value + right.value.value
      : node.kind === "subtract"
        ? left.value.value - right.value.value
        : node.kind === "multiply"
          ? left.value.value * right.value.value
          : left.value.value / right.value.value;
  if (!Number.isFinite(value)) {
    return issue("non-finite", path, "numeric result must be finite");
  }
  return {
    ok: true,
    value: {
      value,
      unit:
        node.kind === "multiply"
          ? multiplyUnits(left.value.unit, right.value.unit)
          : node.kind === "divide"
            ? divideUnits(left.value.unit, right.value.unit)
            : left.value.unit,
    },
  };
};

export const evaluateRuleExpression = (
  input: EvaluateRuleExpressionInput,
): RuleEvaluationResult => {
  const expression = RuleExpressionV1Schema.safeParse(input.expression);
  if (!expression.success) {
    return {
      ok: false,
      issues: [
        {
          code: "invalid-expression",
          path: "$",
          message: schemaMessage(expression.error),
        },
      ],
    };
  }

  const declarations = new Map<string, ProjectRuleInputV1>();
  for (let index = 0; index < input.inputs.length; index += 1) {
    const declaration = ProjectRuleInputV1Schema.safeParse(input.inputs[index]);
    if (!declaration.success) {
      return {
        ok: false,
        issues: [
          {
            code: "invalid-input",
            path: "$.inputs[" + index + "]",
            message: schemaMessage(declaration.error),
          },
        ],
      };
    }
    if (declarations.has(declaration.data.inputId)) {
      return {
        ok: false,
        issues: [
          {
            code: "duplicate-input",
            path: "$.inputs[" + index + "]",
            message: "input declarations must have unique inputId values",
            inputId: declaration.data.inputId,
          },
        ],
      };
    }
    declarations.set(declaration.data.inputId, declaration.data);
  }

  const evaluateNode = (node: RuleExpressionV1, path: string): Evaluation => {
    switch (node.kind) {
      case "input": {
        const declaration = declarations.get(node.inputId);
        if (declaration === undefined) {
          return issue(
            "unknown-input",
            path,
            "expression references an undeclared input",
            node.inputId,
          );
        }
        if (
          !Object.hasOwn(input.values, node.inputId) ||
          input.values[node.inputId] === undefined
        ) {
          return issue("missing-input", path, "input value is unavailable", node.inputId);
        }
        return inputValue(declaration, input.values[node.inputId], path);
      }
      case "literal":
        if (node.unit !== undefined && typeof node.value !== "number") {
          return issue("unit-mismatch", path, "only numeric literals may declare a unit");
        }
        return {
          ok: true,
          value: { value: node.value, unit: declaredUnit(node.unit) },
        };
      case "all":
      case "any":
        return evaluateEntries(node, path, evaluateNode);
      case "not": {
        const operand = evaluateNode(node.operand, path + ".operand");
        if (!operand.ok) return operand;
        if (typeof operand.value.value !== "boolean") {
          return issue("type-mismatch", path, "logical operands must be boolean");
        }
        return {
          ok: true,
          value: { value: !operand.value.value, unit: dimensionless },
        };
      }
      case "abs": {
        const operand = evaluateNode(node.operand, path + ".operand");
        if (!operand.ok) return operand;
        if (typeof operand.value.value !== "number") {
          return issue("type-mismatch", path, "abs requires a numeric operand");
        }
        return {
          ok: true,
          value: { value: Math.abs(operand.value.value), unit: operand.value.unit },
        };
      }
      case "lt":
      case "lte":
      case "eq":
      case "gte":
      case "gt":
        return evaluateComparison(node, path, evaluateNode);
      case "add":
      case "subtract":
      case "multiply":
      case "divide":
        return evaluateArithmetic(node, path, evaluateNode);
      case "in": {
        const value = evaluateNode(node.value, path + ".value");
        if (!value.ok) return value;
        if (value.value.unit.numerator.length > 0 || value.value.unit.denominator.length > 0) {
          return issue(
            "unit-mismatch",
            path,
            "in values have no unit declarations and require a unitless operand",
          );
        }
        return {
          ok: true,
          value: {
            value: node.values.some(
              (candidate) =>
                typeof candidate === typeof value.value.value && candidate === value.value.value,
            ),
            unit: dimensionless,
          },
        };
      }
      case "interval": {
        const value = evaluateNode(node.value, path + ".value");
        if (!value.ok) return value;
        if (typeof value.value.value !== "number") {
          return issue("type-mismatch", path, "interval requires a numeric operand");
        }
        if (!sameUnit(value.value.unit, declaredUnit(node.unit))) {
          return issue(
            "unit-mismatch",
            path,
            "interval operand and bounds must have the same unit",
          );
        }
        return {
          ok: true,
          value: {
            value:
              (node.includeLower
                ? value.value.value >= node.lower
                : value.value.value > node.lower) &&
              (node.includeUpper
                ? value.value.value <= node.upper
                : value.value.value < node.upper),
            unit: dimensionless,
          },
        };
      }
      case "method": {
        const registration = input.methods?.find(
          (candidate) =>
            candidate.methodRef.entityId === node.methodRef.entityId &&
            candidate.methodRef.versionId === node.methodRef.versionId,
        );
        if (registration === undefined) {
          return issue(
            "unsupported-method",
            path,
            "method is not present in the reviewed method registry",
          );
        }
        const arguments_: Record<string, RuleEvaluationValue> = {};
        for (const [name, argument] of Object.entries(node.arguments)) {
          const evaluated = evaluateNode(argument, path + ".arguments." + name);
          if (!evaluated.ok) return evaluated;
          const unit = renderUnit(evaluated.value.unit);
          arguments_[name] =
            unit === undefined
              ? { value: evaluated.value.value }
              : { value: evaluated.value.value, unit };
        }
        if (registration.signature !== undefined) {
          for (const [name, expected] of Object.entries(registration.signature.arguments)) {
            const argumentPath = path + ".arguments." + name;
            const argument = arguments_[name];
            if (argument === undefined) {
              return issue(
                "type-mismatch",
                argumentPath,
                "registered method signature requires this argument",
              );
            }
            const mismatch = valueSignatureMismatch(
              scalarDataType(argument.value),
              declaredUnit(argument.unit),
              expected,
            );
            if (mismatch !== undefined) {
              return issue(
                mismatch,
                argumentPath,
                mismatch === "type-mismatch"
                  ? "registered method argument does not match its declared data type"
                  : "registered method argument does not match its declared unit",
              );
            }
          }
          for (const name of Object.keys(arguments_)) {
            if (!Object.hasOwn(registration.signature.arguments, name)) {
              return issue(
                "type-mismatch",
                path + ".arguments." + name,
                "registered method signature does not declare this argument",
              );
            }
          }
        }

        let result: RuleEvaluationValue;
        try {
          result = registration.evaluate(arguments_);
        } catch {
          return issue("method-error", path, "registered method failed");
        }
        if (
          typeof result !== "object" ||
          result === null ||
          !("value" in result) ||
          !isScalar(result.value)
        ) {
          return issue(
            "invalid-method-result",
            path,
            "registered method returned an invalid value",
          );
        }
        if (typeof result.value === "number" && !Number.isFinite(result.value)) {
          return issue("non-finite", path, "registered method returned a non-finite number");
        }
        if (
          result.unit !== undefined &&
          (typeof result.unit !== "string" || result.unit.trim().length === 0)
        ) {
          return issue("unit-mismatch", path, "registered method returned an invalid unit");
        }
        if (result.unit !== undefined && typeof result.value !== "number") {
          return issue("unit-mismatch", path, "only numeric method results may declare a unit");
        }
        if (registration.signature !== undefined) {
          const mismatch = valueSignatureMismatch(
            scalarDataType(result.value),
            declaredUnit(result.unit),
            registration.signature.result,
          );
          if (mismatch === "type-mismatch") {
            return issue(
              "invalid-method-result",
              path,
              "registered method result does not match its declared data type",
            );
          }
          if (mismatch === "unit-mismatch") {
            return issue(
              "unit-mismatch",
              path,
              "registered method result does not match its declared unit",
            );
          }
        }
        return {
          ok: true,
          value: {
            value: result.value,
            unit: declaredUnit(result.unit),
          },
        };
      }
    }
  };

  const result = evaluateNode(expression.data, "$");
  if (!result.ok) return { ok: false, issues: [result.issue] };
  const unit = renderUnit(result.value.unit);
  return unit === undefined
    ? { ok: true, value: result.value.value }
    : { ok: true, value: result.value.value, unit };
};
