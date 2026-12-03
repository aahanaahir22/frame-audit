import Link from 'next/link'
import evaluation from '../../../public/frame-audit-evaluation.json'
const labels={
  passingIncorrectlyFlagged:'Passing cases incorrectly flagged',
  requiredFailuresMissed:'Required failures missed',
  repairableFixed:'Repairable crops fixed',
  impossibleBlocked:'Impossible crops correctly blocked',
  uncertainSentToReview:'Uncertain cases sent to review',
  labelsMatched:'Expected verdicts matched'
}
export default function Evaluation(){
  return <main className="audit release review-page"><header className="audit-header">
    <div><p className="mono kicker"><span/> FRAME AUDIT EVALUATION</p><h1>Release gate results</h1></div>
    <div className="audit-actions"><Link className="outline" href="/review?demo=1">Guided approval demo</Link>
      <a className="outline" href="/frame-audit-evaluation.json">Download raw results</a></div>
  </header>
    <p className="notice">{evaluation.kind} · {evaluation.cases} labeled cases · {evaluation.timing.samples} timed runs</p>
    <ul className="evaluation-list">{Object.entries(evaluation.metrics).map(([key,value])=><li key={key}><strong>{value.result}/{value.total}</strong> {labels[key as keyof typeof labels]}</li>)}</ul>
    <section className="findings"><h2>Held-out cases</h2>
      <ul className="evaluation-list">{Object.entries(evaluation.heldOut.metrics).map(([key,value])=><li key={key}>
        <strong>{value.result}/{value.total}</strong> {labels[key as keyof typeof labels]}</li>)}</ul>
      <p>Median {evaluation.heldOut.timing.medianMs.toFixed(3)} ms · p95 {evaluation.heldOut.timing.p95Ms.toFixed(3)} ms</p>
    </section>
    <section className="findings"><h2>Audit engine latency</h2>
      <p>Median {evaluation.timing.medianMs.toFixed(3)} ms · p95 {evaluation.timing.p95Ms.toFixed(3)} ms</p>
      <p className="diagnostic-reason">{evaluation.timing.scope} {evaluation.timing.environment.node} · {evaluation.timing.environment.cpu}.</p>
    </section>
    <section className="findings"><h2>Labeled cases</h2>
      {evaluation.records.map(row=><details className="rule-details" key={row.name}>
        <summary>{row.name} · {row.actual}</summary><p>Expected {row.expected}. {row.rationale}</p><p>{row.reason}</p>
      </details>)}
    </section>
  </main>
}
