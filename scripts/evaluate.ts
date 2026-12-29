import {readFileSync,writeFileSync} from 'node:fs'
import {arch,cpus,platform} from 'node:os'
import {auditCampaign,resolveRule,rules,evaluationRules,type Asset,type Campaign,type Mark,type Verdict} from '../lib/batch.ts'
import {initial} from '../lib/audit.ts'
import {evaluationGateFailures} from './evaluation-gate.ts'

type Fixture={name:string,category:string,split:'development'|'held-out',expected:Verdict,rationale:string,campaign:Campaign}
const region=(id:string,type:Mark['type'],x:number,y:number,w:number,h:number,required=true,threshold=1):Mark=>
  ({id,name:id,type,x,y,w,h,required,threshold})
const names=['Night Transit','Studio Kilo','Saffron Room','Afterglow','North Circuit','Velvet Relay','Orbit Garden','Chroma Foundry','Antenna Club','Quiet Dynamo','Moonline','Silver Grid']
const categories=['clean','repairable','impossible','overlap','manual','subtle'] as const
function makeFixtures(){
  const cases:Fixture[]=[]
  for(const category of categories)for(let i=0;i<names.length;i++){
    const tag=names[i]+' · '+category
    const asset:Asset={id:'creative',name:tag,src:'',w:980+i*45,h:980+i*45,regions:[]}
    const variation=(i%6)*.006+(i>=6?.003:0)
    let rule=rules[0],position={...initial}
    let expected:Verdict='Ready',rationale=''
    if(category==='clean'){
      rule=rules[i%4]
      asset.w=Math.round(asset.h*rule.w/rule.h)
      asset.regions=[region('Logo','Brand',.17+variation,.21,.24,.10),region('Main offer','Offer',.32,.39+variation,.30,.14),region('Disclosure','Legal',.42,.71,.24,.05)]
      rationale='All required rectangles lie inside the centered rule safe area and clear its masks.'
    }
    if(category==='repairable'){
      rule=rules[4]
      position.x=0
      asset.regions=[region('Headline','Offer',.26+variation,.40,.36,.095),region('Book now','CTA',.44,.64+variation,.17,.05),region('Age restriction','Legal',.56+variation,.82,.15,.05)]
      expected='Needs edit'
      rationale='The left-aligned vertical crop cuts the CTA or disclosure. A centered crop shifts the safe area right and clears all three.'
    }
    if(category==='impossible'){
      rule=rules[5]
      asset.regions=[region('Ticket offer','Offer',.25+variation,.14,.39,.10),region('Ticket disclosure','Legal',.43,.81+variation,.27,.06)]
      expected='Blocked'
      rationale='The outer vertical span is at least 73% of the square source. The 16:9 safe height is at most 43.875%.'
    }
    if(category==='overlap'){
      rule=evaluationRules[0]
      asset.regions=[region('Headline','Offer',.28+variation,.24,.31,.12),region('Decoration','Brand',.43,.74,.44,.20,false)]
      rationale='Both masks intersect optional decoration and share area. The required headline is well above either mask.'
    }
    if(category==='manual'){
      rule=evaluationRules[1]
      asset.regions=[region('Disclosure','Legal',.33+variation,.78,.33,.09,true,.8)]
      expected='Review required'
      rationale='The placement is fixed at 1×. Controls cover the disclosure. This partial threshold and mask conflict are outside the bounded safe-span proof.'
    }
    if(category==='subtle'){
      rule=rules[0]
      asset.w=Math.round(asset.h*1.04)
      position.x=0
      asset.regions=[region('Logo','Brand',.25+variation,.23,.25,.11),
        region('Terms','Legal',.737+variation*.4,.73,.198,.045,true,1)]
      expected='Needs edit'
      rationale='The terms extend just beyond the left-aligned crop’s right safe edge near 92.3% of source width. A 4% wider source leaves enough pan room to reveal it.'
    }
    cases.push({name:tag,category,split:i>=8?'held-out':'development',expected,rationale,campaign:{name:tag,assets:[asset],placements:[{rule,assetId:asset.id,position}]}})
  }
  return cases
}
const fixtures=process.argv.includes('--write-fixtures')?makeFixtures():JSON.parse(readFileSync('fixtures/review-evaluation.json','utf8')) as Fixture[]
if(process.argv.includes('--write-fixtures'))writeFileSync('fixtures/review-evaluation.json',JSON.stringify(fixtures,null,2)+'\n')
for(const fixture of fixtures)if(!resolveRule(fixture.campaign.placements[0].rule.id,fixture.campaign.placements[0].rule.version))
  throw new Error('Fixture has an unavailable pinned rule.')
const runs=20
const records=fixtures.map(fixture=>{
  const base=auditCampaign(fixture.campaign).placements[0]
  const repair=base.recommendation?structuredClone(fixture.campaign):null
  if(repair&&base.recommendation)repair.placements[0].position=base.recommendation.position
  const samples=Array.from({length:runs},()=>{
    const start=performance.now()
    auditCampaign(fixture.campaign)
    return performance.now()-start
  })
  return {name:fixture.name,category:fixture.category,split:fixture.split,expected:fixture.expected,actual:base.verdict,rationale:fixture.rationale,
    reason:base.reason,requiredFailure:base.regions.some(row=>row.region.required&&!row.pass),fixed:repair?auditCampaign(repair).placements[0].verdict==='Ready':false,samplesMs:samples}
})
const percentile=(sorted:number[],p:number)=>sorted[Math.max(0,Math.ceil(sorted.length*p)-1)]
const measure=(selected:typeof records,passes:(r:typeof records[number])=>boolean)=>({result:selected.filter(passes).length,total:selected.length})
function summarize(rows:typeof records){
  const times=rows.flatMap(row=>row.samplesMs).sort((a,b)=>a-b)
  const metrics={
    passingIncorrectlyFlagged:measure(rows.filter(row=>row.expected==='Ready'),r=>r.actual!=='Ready'),
    requiredFailuresMissed:measure(rows.filter(row=>row.expected!=='Ready'),r=>r.actual==='Ready'||!r.requiredFailure),
    repairableFixed:measure(rows.filter(row=>row.expected==='Needs edit'),r=>r.fixed),
    impossibleBlocked:measure(rows.filter(row=>row.expected==='Blocked'),r=>r.actual==='Blocked'),
    uncertainSentToReview:measure(rows.filter(row=>row.expected==='Review required'),r=>r.actual==='Review required'),
    labelsMatched:measure(rows,r=>r.actual===r.expected)
  }
  return {cases:rows.length,metrics,timing:{samples:times.length,medianMs:percentile(times,.5),p95Ms:percentile(times,.95),
    scope:'One-placement audit engine, input validation and search. Excludes upload, network, report generation, browser and storage.',
    environment:{node:process.version,platform:platform(),arch:arch(),cpu:cpus()[0]?.model}}}
}
const overall=summarize(records)
const output={kind:'Synthetic QA creative geometry',...overall,runsPerCase:runs,
  heldOut:summarize(records.filter(r=>r.split==='held-out')),records}
writeFileSync('public/frame-audit-evaluation.json',JSON.stringify(output,null,2)+'\n')
console.log(JSON.stringify({...output,records:undefined},null,2))
const failures=[...evaluationGateFailures(output.metrics,'overall'),...evaluationGateFailures(output.heldOut.metrics,'held-out')]
if(failures.length){
  for(const failure of failures)console.error(failure)
  process.exitCode=1
}
