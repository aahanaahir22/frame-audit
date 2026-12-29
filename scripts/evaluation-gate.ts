type Metric = { result: number; total: number }

const mustBeZero = ['passingIncorrectlyFlagged', 'requiredFailuresMissed'] as const
const mustMatchTotal = ['repairableFixed', 'impossibleBlocked', 'uncertainSentToReview', 'labelsMatched'] as const
type MetricName = typeof mustBeZero[number] | typeof mustMatchTotal[number]
type Metrics = Record<MetricName, Metric>

/** Fail closed when a release claim is unsupported by the selected fixtures. */
export function evaluationGateFailures(metrics: Metrics, scope: string): string[] {
  const failures: string[] = []
  for (const key of [...mustBeZero, ...mustMatchTotal]) {
    const metric = metrics[key]
    if (!metric || !Number.isSafeInteger(metric.total) || metric.total <= 0 ||
        !Number.isSafeInteger(metric.result) || metric.result < 0 || metric.result > metric.total) {
      failures.push(`${scope}: ${key} has missing or invalid evaluation coverage`)
      continue
    }
    const expected = (mustBeZero as readonly string[]).includes(key) ? 0 : metric.total
    if (metric.result !== expected) {
      failures.push(`${scope}: ${key} = ${metric.result}/${metric.total}; expected ${expected}/${metric.total}`)
    }
  }
  return failures
}
