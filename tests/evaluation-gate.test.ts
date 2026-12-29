import assert from 'node:assert/strict'
import { test } from 'node:test'
import { evaluationGateFailures } from '../scripts/evaluation-gate.ts'

const clean = () => ({
  passingIncorrectlyFlagged: { result: 0, total: 24 },
  requiredFailuresMissed: { result: 0, total: 48 },
  repairableFixed: { result: 24, total: 24 },
  impossibleBlocked: { result: 12, total: 12 },
  uncertainSentToReview: { result: 12, total: 12 },
  labelsMatched: { result: 72, total: 72 },
})

test('complete evidence with expected outcomes passes', () => {
  assert.deepEqual(evaluationGateFailures(clean(), 'overall'), [])
})

test('matching labels do not excuse an unsuccessful repair', () => {
  const metrics = clean()
  metrics.repairableFixed.result = 23
  assert.deepEqual(evaluationGateFailures(metrics, 'overall'), [
    'overall: repairableFixed = 23/24; expected 24/24',
  ])
})

test('a missed required region fails even when labels match', () => {
  const metrics = clean()
  metrics.requiredFailuresMissed.result = 1
  assert.match(evaluationGateFailures(metrics, 'held-out')[0], /held-out: requiredFailuresMissed/)
})

test('an absent fixture category cannot count as 100 percent success', () => {
  const metrics = clean()
  metrics.uncertainSentToReview = { result: 0, total: 0 }
  assert.match(evaluationGateFailures(metrics, 'held-out')[0], /missing or invalid evaluation coverage/)
})

test('a missing or negative metric is rejected', () => {
  const metrics = clean()
  metrics.labelsMatched.result = -1
  assert.match(evaluationGateFailures(metrics, 'overall')[0], /labelsMatched has missing or invalid/)
})

test('false positives and unexpected blocked or review outcomes fail', () => {
  const metrics = clean()
  metrics.passingIncorrectlyFlagged.result = 1
  metrics.impossibleBlocked.result = 11
  metrics.uncertainSentToReview.result = 11
  assert.equal(evaluationGateFailures(metrics, 'overall').length, 3)
})
