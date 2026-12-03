import {cpus,arch,platform,release} from 'node:os'
import {writeFileSync} from 'node:fs'
import {auditCampaign} from '../lib/batch.ts'
import {demo} from '../lib/fixture.ts'

const fixture=demo()
const reference=auditCampaign(fixture)
const expected=['Ready','Ready','Ready','Ready','Needs edit','Blocked']
const runs=Number(process.argv[2]??100)
if(!Number.isInteger(runs)||runs<1)throw new Error('Specify a positive number of benchmark runs.')
for(let i=0;i<10;i++)auditCampaign(fixture)
const samples=Array.from({length:runs},()=>{
  const start=performance.now()
  auditCampaign(fixture)
  return performance.now()-start
}).sort((a,b)=>a-b)
const failures=expected.filter(status=>status!=='Ready').length
const detected=reference.placements.filter((r,i)=>expected[i]!=='Ready'&&r.verdict!=='Ready').length
const falsePositives=reference.placements.filter((r,i)=>expected[i]==='Ready'&&r.verdict!=='Ready').length
const repairable=reference.placements.filter((_,i)=>expected[i]==='Needs edit')
const repaired=structuredClone(fixture)
for(const row of repairable)if(row.recommendation)repaired.placements.find(p=>p.rule.id===row.rule.id)!.position=row.recommendation.position
const reapplied=auditCampaign(repaired)
const fixed=repairable.filter(r=>reapplied.placements.some(p=>p.rule.id===r.rule.id&&p.verdict==='Ready')).length
const data={environment:{platform:platform(),arch:arch(),kernel:release(),cpu:cpus()[0]?.model,node:process.version},
  timing:'Wall-clock validation, geometry, bounded search, and summary. Image decode, UI, export, and setup excluded.',
  fixtures:1,placements:expected.length,expected,runs,warmupRuns:10,seededFailures:failures,detected,falsePositives,
  passingCases:expected.filter(x=>x==='Ready').length,repairable:repairable.length,fixed,
  medianMs:(samples[Math.floor((runs-1)/2)]+samples[Math.ceil((runs-1)/2)])/2,p95Ms:samples[Math.ceil(.95*runs)-1],samplesMs:samples}
writeFileSync('docs/benchmark.json',JSON.stringify(data,null,2)+'\n')
console.log(JSON.stringify({...data,samplesMs:undefined},null,2))
