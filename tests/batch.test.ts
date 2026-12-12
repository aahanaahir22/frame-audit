import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import test from 'node:test'
import {initial} from '../lib/audit.ts'
import {assess,auditCampaign,auditPlacement,resolveRule,rules,type Asset,type Mark} from '../lib/batch.ts'
import {demo} from '../lib/fixture.ts'

const full={x:0,y:0,w:1,h:1}
const make=(regions:Mark[]):Asset=>({id:'test',name:'Test creative',src:'',w:1000,h:1000,regions})
const region=(params:Partial<Mark>={}):Mark=>({id:'offer',name:'Offer',type:'Offer',required:true,x:.25,y:.25,w:.5,h:.5,...params})
const square={...rules[0],safe:full,masks:[]}

test('exact threshold passes while a slightly higher threshold fails',()=>{
  const rule={...square,masks:[{name:'Cover',x:.25,y:.25,w:.25,h:.5}]}
  const result=assess(make([region({threshold:.5}),region({id:'higher',threshold:.50000000001})]),rule,initial)
  assert.equal(result[0].visible,.5)
  assert.equal(result[0].pass,true)
  assert.equal(result[1].pass,false)
})
test('clipping, safe area and overlay causes are separate',()=>{
  const rule={...rules[5],safe:{x:0,y:.15,w:1,h:.85},masks:[{name:'Cover',x:0,y:.2,w:.7,h:.45}]}
  const [result]=assess(make([region({y:.1,w:.45,h:.5})]),rule,initial)
  assert.ok(result.clipped>0&&result.outsideSafe>0&&result.covered>0)
  assert.ok(Math.abs(result.visible+result.clipped+result.outsideSafe+result.covered-1)<1e-12)
})
test('overlapping overlays count their shared area only once',()=>{
  const masks=[{name:'A',x:0,y:0,w:.6,h:1},{name:'B',x:.4,y:0,w:.4,h:1}]
  const [r]=assess(make([region(full)]),{...square,masks},initial)
  assert.ok(Math.abs(r.covered-.8)<1e-12)
  assert.ok(Math.abs(r.visible-.2)<1e-12)
  assert.deepEqual(r.masks.map(m=>m.name),['A','B'])
})
test('a blocked search without a safe-span proof returns review required',()=>{
  const rule={...square,masks:[{name:'Full overlay',...full}]}
  const r=auditPlacement(make([region()]),rule,initial)
  assert.equal(r.verdict,'Review required')
  assert.equal(r.proof,null)
  assert.match(r.reason,/Feasibility is unresolved/)
})
test('optional region outside safe area does not fail the gate',()=>{
  const r=auditPlacement(make([region(),region({id:'brand',type:'Brand',required:false,x:0,y:0,w:.02,h:.02})]),rules[0],initial)
  assert.equal(r.verdict,'Ready')
  assert.equal(r.regions[1].visible,0)
})
test('the six-placement fixture repairs one crop and proves the offer and disclaimer conflict',()=>{
  const campaign=demo()
  const first=auditCampaign(campaign)
  assert.deepEqual(Object.values(first.summary.counts),[4,1,1,0])
  const vertical=first.placements.find(r=>r.rule.id==='vertical-story')!
  assert.ok(vertical.recommendation)
  assert.deepEqual(auditCampaign(demo()),first)
  assert.equal(vertical.regions[2].pass,false)
  assert.equal(vertical.recommendation.regions[2].pass,true)
  const wide=first.placements.find(r=>r.rule.id==='wide-preroll')!
  assert.deepEqual(wide.proof?.conflicts,['offer','legal'])
  assert.equal(wide.proof?.span,501)
  campaign.placements[4].position=vertical.recommendation.position
  const repaired=auditCampaign(campaign)
  assert.deepEqual(Object.values(repaired.summary.counts),[5,0,1,0])
  assert.equal(repaired.summary.verdict,'Blocked')
  campaign.placements[5].assetId='wide-redesign'
  const redesigned=auditCampaign(campaign)
  assert.equal(redesigned.summary.verdict,'Ready for review')
  assert.deepEqual(Object.values(redesigned.summary.counts),[6,0,0,0])
  assert.equal(new Set(redesigned.placements.map(p=>p.asset?.id)).size,2)
})
test('old pinned report still reproduces after a newer guide is added',()=>{
  const campaign=demo()
  const old=auditCampaign(campaign)
  const copy=structuredClone(campaign)
  copy.placements[0].rule=resolveRule('square-feed','1.1')!
  assert.notDeepEqual(auditCampaign(copy).placements[0].rule,old.placements[0].rule)
  const historical=structuredClone(campaign)
  historical.placements=old.placements.map(item=>({rule:item.rule,assetId:item.asset?.id??null,position:item.position}))
  assert.deepEqual(auditCampaign(historical),old)
})
test('missing and incomplete assets remain outside Ready',()=>{
  const campaign=demo()
  campaign.placements[0].assetId=null
  campaign.assets[0]={...campaign.assets[0],regions:campaign.assets[0].regions.map(r=>({...r,required:false}))}
  const batch=auditCampaign(campaign)
  assert.deepEqual(Object.values(batch.summary.counts),[0,0,0,6])
})
test('malformed regions, unknown revisions and tampered rule snapshots are rejected',()=>{
  const campaign=structuredClone(demo())
  campaign.assets[0].regions[0].x=-1
  assert.throws(()=>auditCampaign(campaign),/malformed/)
  const badRule=structuredClone(demo())
  badRule.placements[0].rule.version='99.0'
  assert.throws(()=>auditCampaign(badRule),/Unknown placement rule version/)
  const tampered=structuredClone(demo())
  tampered.placements[0].rule.safe.x=.5
  assert.throws(()=>auditCampaign(tampered),/differs from its pinned version/)
  const bounds=structuredClone(demo())
  bounds.assets[0].w=12001
  assert.throws(()=>auditCampaign(bounds),/dimensions/)
})
test('CLI and the UI audit share complete structured results',()=>{
  const command=spawnSync(process.execPath,['scripts/frame-audit.ts','--fixture','initial'],{encoding:'utf8'})
  assert.equal(command.status,1)
  assert.deepEqual(JSON.parse(command.stdout),auditCampaign(demo()))
  assert.equal(spawnSync(process.execPath,['scripts/frame-audit.ts','--fixture','ready']).status,0)
  assert.equal(spawnSync(process.execPath,['scripts/frame-audit.ts','--fixture','typo']).status,2)
})

test('the documented Google Display minimum leaves earlier versions reproducible',()=>{
  const current=resolveRule('google-display-horizontal','1.2')!
  const old=resolveRule(current.id,'1.1')!
  const mark={id:'offer',name:'Offer',type:'Offer' as const,required:true,x:.2,y:.2,w:.2,h:.2}
  const minimum={id:'minimum',name:'Documented minimum',src:'fixture',w:600,h:314,regions:[mark]}
  const small={...minimum,id:'small',name:'Below minimum',w:598,h:313}
  assert.equal(auditPlacement(minimum,current,initial).verdict,'Ready')
  assert.equal(auditPlacement(small,current,initial).verdict,'Blocked')
  assert.equal(auditPlacement(small,old,initial).verdict,'Ready')
})
