/**
 * What triage says about a report. Empty in v0.1; v0.2 fills in
 * department, urgency, target response time and safety flags from rules.
 */
export type Classification = {
  department?: string;
  urgency?: "low" | "normal" | "high";
  targetResponseDays?: number;
  safetyFlags?: string[];
};

/**
 * The rules engine: report in, classification out. A pure function.
 * v0.1 passes every report through unchanged with an empty classification.
 */
export function applyRules<ReportShape>(report: ReportShape): {
  report: ReportShape;
  classification: Classification;
} {
  return { report, classification: {} };
}
