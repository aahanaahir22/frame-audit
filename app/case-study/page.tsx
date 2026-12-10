import Link from 'next/link'
import {pct} from '../../lib/audit'
import {auditCampaign} from '../../lib/batch'
import {demoAt,type FixtureStage} from '../../lib/fixture'
import evaluation from '../../public/frame-audit-evaluation.json'

const stages:FixtureStage[]=['initial','repair','ready']
const audits=stages.map(stage=>auditCampaign(demoAt(stage)))
const story=audits[0].placements.find(row=>row.rule.id==='vertical-story')!
const wide=audits[0].placements.find(row=>row.rule.id==='wide-preroll')!
const initialOffer=story.regions.find(item=>item.region.id==='offer')!
const suggestedOffer=story.recommendation!.regions.find(item=>item.region.id==='offer')!

export default function CaseStudy(){
  return <main className="audit release review-page case-study">
    <header className="audit-header">
      <div><p className="mono kicker"><span/> FRAME AUDIT · NIGHT SIGNAL</p><h1>How Frame Audit works</h1></div>
      <Link className="primary" href="/?demo=1#audit">Try the sample campaign</Link>
    </header>
    <p className="case-lead">One poster, six ad formats, two fixes. All examples on this page use simulated placement guides.</p>
    <section>
      <h2>Why the two formats fail</h2>
      <div className="case-grid">
        <article><h3>Vertical Story · Adjust the crop</h3><p>The offer is {pct(initialOffer.visible)} visible. The suggested crop reaches {pct(suggestedOffer.visible)} and restores the disclaimer.</p></article>
        <article><h3>Wide Pre-roll · Change the artwork</h3><p>The offer and disclaimer span {wide.proof!.span} px. This placement has at most {wide.proof!.available.toFixed(1)} px of usable height.</p></article>
      </div>
      <p>The engine intersects each marked region with the crop and safe area, then subtracts the union of overlay masks. A bounded search can suggest a passing crop. A geometric proof can establish that required regions will never fit. Uncertain cases stay in manual review.</p>
    </section>
    <section>
      <h2>Reproduce the same audit outside the browser</h2>
      <ul className="evaluation-list">{audits.map((audit,index)=><li key={stages[index]}>
        <strong>{audit.summary.counts.Ready}/6 ready</strong>
        <p>{['Original poster','Story crop repaired','Wide artwork assigned'][index]}</p>
        <a href={'/case-study/results/'+stages[index]}>Open audit JSON · CLI exit {audit.summary.verdict==='Ready for review'?0:1}</a>
      </li>)}</ul>
      <pre><code>{'npm run --silent audit -- --fixture initial\nnpm run --silent audit -- --fixture ready'}</code></pre>
      <p>The inspector and CLI use the same TypeScript audit engine. The JSON above reproduces the CLI results for each stage.</p>
    </section>
    <section>
      <h2>Verify the version that was approved</h2>
      <p>The team workspace saves an immutable revision with hashed artwork, crops, pinned rules, and the audit. Server-side membership checks protect access. A single decision wins even if reviewers act concurrently. A later creative edit becomes a new draft.</p>
      <p>The signed sample bundle includes the original fixture artwork, a public key for the sample, and a receipt the independent CLI can verify. An incorrect revision ID or changed artwork fails verification.</p>
      <div className="audit-actions"><Link className="outline" href="/review?demo=1">Compare sample revisions</Link><a className="outline" href="/night-signal-sample-receipt.zip" download>Download sample receipt</a></div>
      <pre><code>npm run receipt:verify -- receipt.json night-signal-fixture-1 artwork public-key.b64</code></pre>
    </section>
    <section>
      <h2>What the evaluation covers</h2>
      <p>{evaluation.metrics.labelsMatched.result}/{evaluation.metrics.labelsMatched.total} expected verdicts and {evaluation.heldOut.metrics.labelsMatched.result}/{evaluation.heldOut.metrics.labelsMatched.total} held-out verdicts matched on labeled synthetic cases. Latency on the evaluation page measures the engine. Verified platform dimensions and unverified overlay geometry are documented separately in the placement rules.</p>
      <Link className="outline" href="/review/evaluation">Open evaluation and timings</Link>
    </section>
  </main>
}
