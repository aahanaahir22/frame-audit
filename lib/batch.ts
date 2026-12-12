import {getCrop, initial, limit, projectGuide, unionArea, pct, type Rect, type Position, type Size} from './audit.ts'

export type RegionType='Brand'|'Offer'|'CTA'|'Legal'
export const regionTypes:RegionType[]=['Brand','Offer','CTA','Legal']
export type Mark=Rect & {id:string,name:string,type:RegionType,required:boolean,threshold?:number}
export type Asset=Size & {id:string,name:string,src:string,regions:Mark[]}
export type Mask=Rect & {name:string}
export type Rule=Size & {id:string,name:string,version:string,ratio:string,safe:Rect,masks:Mask[],
  verification:'Simulated'|'Unverified',minInput?:Size,sourceEvidence?:{dimensions:string,overlayGeometry:string,preview:string,creationGuideUrl:string},sourceUrl:string|null,checked:string,note:string,zoom:[number,number],bounds:Rect}
export type Assignment={rule:Rule,assetId:string|null,position:Position}
export type TemplateSettings={
  name:string,instructions:string,placements:{id:string,version:string}[],checks:{type:RegionType,threshold:number}[]
}
export type Campaign={name:string,assets:Asset[],placements:Assignment[],template?:TemplateSettings}
export type Verdict='Ready'|'Needs edit'|'Blocked'|'Review required'
const full={x:0,y:0,w:1,h:1}
const checked='2026-12-03'
function guide(id:string,name:string,w:number,h:number,safe:Rect,masks:Mask[]=[]):Rule{
  return {id,name,w,h,ratio:`${w}:${h}`,version:'1.0',safe,masks,verification:'Simulated',sourceUrl:null,
    checked,note:'Frame Audit fixture. Safe area and masks are authored for this demo.',zoom:[1,3],bounds:full}
}
export const rules:Rule[]=[
  guide('square-feed','Square Feed',1,1,{x:.04,y:.05,w:.92,h:.9}),
  guide('portrait-feed','Portrait Feed',4,5,{x:.035,y:.055,w:.93,h:.89},[{x:.84,y:.05,w:.16,h:.15,name:'Badge'}]),
  guide('discovery-tile','Discovery Tile',3,4,{x:.025,y:.04,w:.95,h:.92},[{x:0,y:.95,w:1,h:.05,name:'Caption'}]),
  guide('portrait-card','Portrait Card',2,3,{x:.028,y:.07,w:.944,h:.86}),
  guide('vertical-story','Vertical Story',9,16,{x:.025,y:.075,w:.95,h:.85},[{x:.84,y:.11,w:.16,h:.16,name:'Actions'}]),
  guide('wide-preroll','Wide Pre-roll',16,9,{x:.04,y:.10,w:.92,h:.78},[{x:.03,y:.76,w:.24,h:.15,name:'Lower overlay'}])
]
const originalSourcedRules:Rule[]=[
  {...guide('google-display-horizontal','Google Display · horizontal image',300,157,full),
    ratio:'1.91:1',verification:'Unverified',sourceUrl:'https://support.google.com/google-ads/answer/17090561',
    note:'Google documents a horizontal image asset at 1.91:1, recommends 1200 × 628 px and sets a 600 × 314 px minimum. The audit uses the documented pixel ratio. Platform overlay and safe-area geometry are unspecified. Full canvas is the audit assumption.'},
  {...guide('google-display-square','Google Display · square image',1,1,full),
    verification:'Unverified',sourceUrl:'https://support.google.com/google-ads/answer/17090561',
    note:'Google documents a 1:1 square image asset, recommends 600 × 600 px in its specifications table and sets a 300 × 300 px minimum. Platform overlay and safe-area geometry are unspecified. Full canvas is the audit assumption.'}
]
const sourcedEvidenceRules:Rule[]=originalSourcedRules.map(rule=>{
  const horizontal=rule.id==='google-display-horizontal'
  const dimensions=horizontal?'1.91:1 · 1200 × 628 px recommended · 600 × 314 px minimum':
    '1:1 · 300 × 300 px minimum · 600 × 600 px in the specifications table and 1200 × 1200 px in the creation guide'
  return {...rule,version:'1.1',sourceEvidence:{dimensions,
    overlayGeometry:'Unverified. Neither cited source specifies render overlay or safe-area geometry. Frame Audit evaluates the full viewport.',
    preview:'No official in-account preview captured or used as evidence.',
    creationGuideUrl:'https://support.google.com/google-ads/answer/7005917'},
    note:'Official image asset dimensions · '+dimensions+'. Overlay and safe-area geometry remain unverified.'}
})
export const sourcedRules:Rule[]=sourcedEvidenceRules.map(rule=>rule.id==='google-display-horizontal'?
  {...rule,version:'1.2',minInput:{w:600,h:314},
    note:rule.note+' This version checks that the crop contains at least 600 × 314 source pixels.'}:rule)
export const evaluationRules:Rule[]=[
  {...guide('evaluation-overlay','Evaluation · overlapping overlay',1,1,full,[
    {name:'Shared overlay A',x:.30,y:.72,w:.50,h:.24},{name:'Shared overlay B',x:.52,y:.76,w:.38,h:.24}
  ]),zoom:[1,1]},
  {...guide('evaluation-unknown','Evaluation · insufficient evidence',1,1,full,[
    {name:'Bottom player controls',x:0,y:.74,w:1,h:.26}
  ]),zoom:[1,1]}
]
export const ruleRegistry:Rule[]=[...rules,...originalSourcedRules,...sourcedEvidenceRules,...sourcedRules.filter(rule=>rule.version==='1.2'),...evaluationRules,{...rules[0],version:'1.1',safe:{x:.06,y:.06,w:.88,h:.88},
  note:'Frame Audit simulated revision with wider margins. Existing 1.0 reports still resolve.'}]
export const resolveRule=(id:string,version:string)=>ruleRegistry.find(rule=>rule.id===id&&rule.version===version)
export const sourceBox=(region:Rect,source:Size):Rect=>({x:region.x*source.w,y:region.y*source.h,w:region.w*source.w,h:region.h*source.h})
export function overlap(a:Rect,b:Rect):Rect|null{
  const contains=(outer:Rect,inner:Rect)=>outer.x<=inner.x&&outer.y<=inner.y&&
    outer.x+outer.w>=inner.x+inner.w&&outer.y+outer.h>=inner.y+inner.h
  if(contains(a,b))return b
  if(contains(b,a))return a
  const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y)
  const w=Math.min(a.x+a.w,b.x+b.w)-x,h=Math.min(a.y+a.h,b.y+b.h)-y
  return w>0&&h>0?{x,y,w,h}:null
}
const area=(box:Rect|null)=>box?box.w*box.h:0
const rectOf=(r:Rect)=>({x:r.x,y:r.y,w:r.w,h:r.h})
export function cropFor(asset:Size,rule:Rule,pos:Position){
  const allowed=sourceBox(rule.bounds,asset)
  const box=getCrop(allowed,rule,pos)
  return {...box,x:box.x+allowed.x,y:box.y+allowed.y}
}
export function pan(asset:Size,rule:Rule,pos:Position,dx:number,dy:number){
  const box=cropFor(asset,rule,pos),bounds=sourceBox(rule.bounds,asset)
  return {...pos,x:bounds.w>box.w?limit(pos.x-dx/(bounds.w-box.w)):pos.x,y:bounds.h>box.h?limit(pos.y-dy/(bounds.h-box.h)):pos.y}
}
export type RegionResult={
  region:Mark,visible:number,threshold:number,pass:boolean,clipped:number,outsideSafe:number,covered:number,
  masks:{name:string,fraction:number}[]
}
export function assess(asset:Asset,rule:Rule,position:Position):RegionResult[]{
  const crop=cropFor(asset,rule,position),safe=projectGuide(rule.safe,crop)
  const masks=rule.masks.map(mask=>({name:mask.name,box:projectGuide(mask,crop)}))
  return asset.regions.map(region=>{
    const original=sourceBox(region,asset),total=area(original)
    const inCrop=overlap(original,crop),inSafe=inCrop?overlap(inCrop,safe):null
    const coveredBy=inSafe?masks.flatMap(({name,box})=>{const hit=overlap(inSafe,box);return hit?[{name,hit}]:[]}):[]
    const covered=unionArea(coveredBy.map(item=>item.hit))/total
    const visible=limit(area(inSafe)/total-covered)
    const threshold=region.threshold??1
    return {region,visible,threshold,pass:visible>=threshold,clipped:limit(1-area(inCrop)/total),
      outsideSafe:limit((area(inCrop)-area(inSafe))/total),covered,
      masks:coveredBy.map(({name,hit})=>({name,fraction:area(hit)/total}))}
  })
}
export function explainRegion(r:RegionResult){
  const reasons=[]
  if(r.clipped>1e-10)reasons.push(`${pct(r.clipped)} falls outside the crop`)
  if(r.outsideSafe>1e-10)reasons.push(`${pct(r.outsideSafe)} falls outside the safe area`)
  if(r.covered>1e-10){
    const name=r.masks.length===1?r.masks[0].name:'Combined overlays'
    reasons.push(`${name} covers ${pct(r.covered)}`)
  }
  return reasons.length?reasons.join('. ')+'.':'Fully visible.'
}
type Proof={axis:'width'|'height',span:number,available:number,conflicts:string[],reason:string}
function prove(asset:Asset,rule:Rule):Proof|null{
  const fullRegions=asset.regions.filter(r=>r.required&&(r.threshold??1)===1)
  if(!fullRegions.length)return null
  const boxes=fullRegions.map(region=>({region,box:sourceBox(region,asset)}))
  const widest=cropFor(asset,rule,{...initial,zoom:rule.zoom[0]})
  for(const axis of ['height','width'] as const){
    const start=axis==='height'?'y':'x',spanKey=axis==='height'?'h':'w'
    const first=boxes.reduce((a,b)=>a.box[start]<=b.box[start]?a:b)
    const last=boxes.reduce((a,b)=>a.box[start]+a.box[spanKey]>=b.box[start]+b.box[spanKey]?a:b)
    const span=last.box[start]+last.box[spanKey]-first.box[start]
    const available=widest[spanKey]*rule.safe[spanKey]
    if(span>available+1e-8){
      const labels=[...new Set([first.region.name,last.region.name])]
      const conflicts=[...new Set([first.region.id,last.region.id])]
      return {axis,span,available,conflicts,reason:`${labels.join(' and ')} span ${Number(span.toFixed(1))} px ${axis==='height'?'vertically':'horizontally'}. This rule allows at most ${Number(available.toFixed(1))} px of usable ${axis}. The required region boundaries must fit for full visibility. Assign a redesigned creative.`}
    }
  }
  return null
}
const passing=(rows:RegionResult[])=>rows.filter(r=>r.region.required).every(r=>r.pass)
type Recommendation={position:Position,crop:Rect,regions:RegionResult[],reason:string}
const offsetSet=(a:number,b:number,current:number,critical:number[])=>{
  const mid=(a+b)/2
  const items=[limit(current,a,b),mid,a,b,...critical.filter(n=>n>a&&n<b).sort((p,q)=>Math.abs(p-current)-Math.abs(q-current)).slice(0,18)]
  return [...new Set(items.map(n=>Math.round(n*1e9)/1e9))].map(n=>limit(n,a,b))
}
function search(asset:Asset,rule:Rule,current:Position):Recommendation|null{
  const occupied=sourceBox(rule.bounds,asset), currentBox=cropFor(asset,rule,current)
  const boxes=asset.regions.map(region=>({region,box:sourceBox(region,asset)}))
  const zooms=[...new Set([rule.zoom[0],current.zoom,...Array.from({length:9},(_,i)=>rule.zoom[0]+(rule.zoom[1]-rule.zoom[0])*i/8)])].sort((a,b)=>a-b)
  let best:{pos:Position,rows:RegionResult[],score:number,move:number}|null=null
  const boundaries=[rule.safe,...rule.masks]
  for(const zoom of zooms){
    const size=cropFor(asset,rule,{...initial,zoom})
    let left=occupied.x,right=occupied.x+occupied.w-size.w,top=occupied.y,bottom=occupied.y+occupied.h-size.h
    const mx:number[]=[],my:number[]=[]
    for(const {region,box} of boxes){
      if(region.required&&(region.threshold??1)===1){
        left=Math.max(left,box.x+box.w-(rule.safe.x+rule.safe.w)*size.w)
        right=Math.min(right,box.x-rule.safe.x*size.w)
        top=Math.max(top,box.y+box.h-(rule.safe.y+rule.safe.h)*size.h)
        bottom=Math.min(bottom,box.y-rule.safe.y*size.h)
      }
      for(const segment of boundaries){
        for(const x of [segment.x,segment.x+segment.w])mx.push(box.x-x*size.w,box.x+box.w-x*size.w)
        for(const y of [segment.y,segment.y+segment.h])my.push(box.y-y*size.h,box.y+box.h-y*size.h)
      }
    }
    if(left>right+1e-9||top>bottom+1e-9)continue
    right=Math.max(left,right);bottom=Math.max(top,bottom)
    for(const x of offsetSet(left,right,currentBox.x,mx)) for(const y of offsetSet(top,bottom,currentBox.y,my)){
      const pos={zoom,x:occupied.w>size.w?limit((x-occupied.x)/(occupied.w-size.w)):current.x,
        y:occupied.h>size.h?limit((y-occupied.y)/(occupied.h-size.h)):current.y}
      const rows=assess(asset,rule,pos)
      if(!passing(rows))continue
      const score=rows.reduce((sum,row)=>sum+(row.region.required?0:row.visible),0)
      const move=Math.hypot((x-currentBox.x)/asset.w,(y-currentBox.y)/asset.h)
      if(!best||score>best.score+1e-10||(Math.abs(score-best.score)<=1e-10&&
        (zoom<best.pos.zoom||(zoom===best.pos.zoom&&move<best.move-1e-10))))best={pos,rows,score,move}
    }
  }
  if(!best)return null
  const crop=cropFor(asset,rule,best.pos)
  const horizontal=Math.round(crop.x-currentBox.x),vertical=Math.round(crop.y-currentBox.y)
  const reason=`Crop origin moved ${horizontal} px horizontally and ${vertical} px vertically. Every required region meets its threshold at ${Math.round(best.pos.zoom*100)}% zoom.`
  return {position:best.pos,crop,regions:best.rows,reason}
}
export type PlacementResult={
  rule:Rule,asset:Omit<Asset,'src'>|null,position:Position,crop:Rect|null,regions:RegionResult[],
  verdict:Verdict,reason:string,proof:Proof|null,recommendation:Recommendation|null
}
export function auditPlacement(asset:Asset|undefined,rule:Rule,position:Position):PlacementResult{
  const row:PlacementResult={rule,asset:asset?{id:asset.id,name:asset.name,w:asset.w,h:asset.h,regions:asset.regions}:null,position,
    crop:asset?cropFor(asset,rule,position):null,regions:[],verdict:'Review required',
    reason:'Assign a creative to audit this placement.',proof:null,recommendation:null}
  if(!asset)return row
  if(rule.minInput&&row.crop&&(row.crop.w+1e-8<rule.minInput.w||row.crop.h+1e-8<rule.minInput.h)){
    const widest=cropFor(asset,rule,{...position,zoom:rule.zoom[0]})
    const fits=widest.w+1e-8>=rule.minInput.w&&widest.h+1e-8>=rule.minInput.h
    return {...row,verdict:fits?'Review required':'Blocked',reason:fits?
      'Zoom out to retain the required source pixels, then check the marked regions.':
      `This artwork cannot supply the minimum ${rule.minInput.w} × ${rule.minInput.h} source pixels at the specified ratio.`}
  }
  row.regions=assess(asset,rule,position)
  if(!asset.regions.some(r=>r.required))return {...row,reason:'Mark at least one region as required.'}
  if(passing(row.regions))return {...row,verdict:'Ready',reason:'All required regions meet their configured thresholds.'}
  const proof=prove(asset,rule)
  if(proof)return {...row,verdict:'Blocked',proof,reason:proof.reason}
  const suggestion=search(asset,rule,position)
  const recommendation=suggestion&&(!rule.minInput||
    (suggestion.crop.w+1e-8>=rule.minInput.w&&suggestion.crop.h+1e-8>=rule.minInput.h))?suggestion:null
  const failure=row.regions.find(r=>r.region.required&&!r.pass)!
  const reason=`${failure.region.name} is ${pct(failure.visible)} visible. ${explainRegion(failure)}`
  return recommendation?{...row,verdict:'Needs edit',recommendation,reason}:
    {...row,reason:`${reason} The bounded search found no valid crop. Feasibility is unresolved.`}
}
export function summarize(rows:PlacementResult[]){
  const counts={'Ready':0,'Needs edit':0,'Blocked':0,'Review required':0}
  for(const row of rows)counts[row.verdict]++
  const verdict=rows.length&&counts.Ready===rows.length?'Ready for review':counts.Blocked?'Blocked':counts['Needs edit']?'Needs edit':'Review required'
  return {counts,verdict,qualified:rows.some(row=>row.rule.verification!=='Simulated')?'Includes unverified guides':'Under simulated guides'}
}
export function auditCampaign(campaign:Campaign){
  validate(campaign)
  const rows=campaign.placements.map(p=>{
    const asset=campaign.assets.find(a=>a.id===p.assetId)
    const checks=campaign.template?.checks
    if(!asset||!checks?.length)return auditPlacement(asset,p.rule,p.position)
    const configured={...asset,regions:asset.regions.map(mark=>{
      const check=checks.find(item=>item.type===mark.type)
      return check&&mark.required?{...mark,threshold:Math.max(check.threshold,mark.threshold??0)}:mark
    })}
    const result=auditPlacement(configured,p.rule,p.position)
    const missing=checks.filter(check=>!asset.regions.some(mark=>mark.type===check.type&&mark.required))
    return missing.length?{...result,verdict:'Review required' as const,proof:null,recommendation:null,
      reason:'Mark or confirm required regions: '+missing.map(check=>check.type).join(', ')+'.'}:result
  })
  return {schema:1,campaign:campaign.name,summary:summarize(rows),placements:rows}
}
export type BatchResult=ReturnType<typeof auditCampaign>

const normalized=(r:Rect)=>r&&[r.x,r.y,r.w,r.h].every(Number.isFinite)&&r.x>=0&&r.y>=0&&r.w>0&&r.h>0&&r.x+r.w<=1+1e-12&&r.y+r.h<=1+1e-12
const fraction=(n:number)=>Number.isFinite(n)&&n>=0&&n<=1
function requireInput(valid:unknown,message:string):asserts valid{if(!valid)throw new Error(message)}
export function validateTemplate(template:TemplateSettings){
  requireInput(template&&typeof template.name==='string'&&template.name.trim()&&template.name.length<=80&&
    typeof template.instructions==='string'&&template.instructions.length<=600,'Use a template name and instructions of up to 600 characters.')
  requireInput(Array.isArray(template.placements)&&template.placements.length>=1&&template.placements.length<=6&&
    new Set(template.placements.map(item=>item?.id)).size===template.placements.length&&
    template.placements.every(item=>item&&resolveRule(item.id,item.version)),'Choose one to six distinct pinned placement versions.')
  requireInput(Array.isArray(template.checks)&&template.checks.length>=1&&template.checks.length<=4&&
    new Set(template.checks.map(item=>item?.type)).size===template.checks.length&&
    template.checks.every(item=>item&&regionTypes.includes(item.type)&&fraction(item.threshold)),'Set a visibility threshold for each required region type.')
}
export function cleanTemplate(template:TemplateSettings):TemplateSettings{
  validateTemplate(template)
  return {name:template.name.trim(),instructions:template.instructions.trim(),
    placements:template.placements.map(({id,version})=>({id,version})),checks:template.checks.map(({type,threshold})=>({type,threshold}))}
}
export function validate(c:Campaign){
  requireInput(c&&typeof c.name==='string'&&c.name.trim()&&Array.isArray(c.placements)&&Array.isArray(c.assets),'Provide a named campaign with assets and placements.')
  if(c.template!==undefined)validateTemplate(c.template)
  requireInput(c.assets.length<=12,'Use up to 12 creative variants per campaign.')
  requireInput(c.placements.length>0&&c.placements.length<=6,'Select between one and six distinct placements.')
  const ids=new Set<string>()
  for(const a of c.assets){
    requireInput(a&&typeof a.id==='string'&&a.id&&!ids.has(a.id), 'Use unique creative IDs.')
    ids.add(a.id)
    requireInput(typeof a.name==='string'&&Number.isInteger(a.w)&&Number.isInteger(a.h)&&a.w>0&&a.h>0&&a.w<=12000&&a.h<=12000&&a.w*a.h<=48_000_000,'Use a named creative with dimensions up to 12,000 px and 48 megapixels.')
    requireInput(Array.isArray(a.regions)&&a.regions.length<=24,'Use up to 24 regions per creative.')
    const marks=new Set<string>()
    for(const r of a.regions){
      requireInput(r&&typeof r.id==='string'&&!marks.has(r.id)&&typeof r.name==='string'&&regionTypes.includes(r.type)&&typeof r.required==='boolean'&&normalized(r)&&
        (r.threshold===undefined||fraction(r.threshold)),`Fix a malformed or duplicate region in ${a.name}. Coordinates must stay within the image and thresholds must be between 0 and 1.`)
      marks.add(r.id)
    }
  }
  const placements=new Set<string>()
  for(const placement of c.placements){
    const rule=placement?.rule
    requireInput(rule&&resolveRule(rule.id,rule.version),`Unknown placement rule version: ${rule?.id??'missing'} @ ${rule?.version??'missing'}.`)
    requireInput(!placements.has(rule.id),'A placement can appear only once in a campaign.')
    placements.add(rule.id)
    const pinned=resolveRule(rule.id,rule.version)!
    const sameRect=(a:Rect,b:Rect)=>a&&Object.keys(rectOf(b)).every(k=>a[k as keyof Rect]===b[k as keyof Rect])
    requireInput(rule.minInput?.w===pinned.minInput?.w&&rule.minInput?.h===pinned.minInput?.h&&rule.w===pinned.w&&rule.h===pinned.h&&rule.ratio===pinned.ratio&&sameRect(rule.safe,pinned.safe)&&sameRect(rule.bounds,pinned.bounds)&&
      Array.isArray(rule.zoom)&&rule.zoom.length===2&&rule.zoom.every((z,i)=>z===pinned.zoom[i])&&Array.isArray(rule.masks)&&rule.masks.length===pinned.masks.length&&
      rule.masks.every((mask,i)=>sameRect(mask,pinned.masks[i])&&mask.name===pinned.masks[i].name)&&
      (['name','verification','sourceUrl','checked','note'] as const).every(k=>rule[k]===pinned[k])&&(['dimensions','overlayGeometry','preview','creationGuideUrl'] as const).every(k=>rule.sourceEvidence?.[k]===pinned.sourceEvidence?.[k]),'Rule snapshot differs from its pinned version.')
    const pos=placement.position
    requireInput(pos&&fraction(pos.x)&&fraction(pos.y)&&Number.isFinite(pos.zoom)&&pos.zoom>=rule.zoom[0]&&pos.zoom<=rule.zoom[1],`Fix the crop for ${rule.name}. Its origin or zoom is outside the allowed range.`)
    requireInput(placement.assetId===null||ids.has(placement.assetId),`Assign an existing creative to ${rule.name}, or leave it unassigned.`)
  }
}
