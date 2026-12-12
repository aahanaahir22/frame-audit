import type {BatchResult,Campaign,Mark} from '../batch.ts'

export type Person={id:string,role:'marketer'|'reviewer',name:string}
export type ReviewStatus='Draft'|'In review'|'Changes requested'|'Approved'
export type Decision={kind:'approve'|'request_changes',reason:string|null,by:Person,at:string}
export type Revision={
  id:string,number:number,hash:string,status:ReviewStatus,name:string,verdict:BatchResult['summary']['verdict'],
  editedAt?:string|null,editedBy?:Person|null,createdAt:string,submittedAt:string|null,submittedBy:Person|null,decision:Decision|null,changes:string[]
}
export type ReviewComment={
  id:string,revision:string,revisionNumber:number,placement:string,fingerprint:string,regionId:string|null,
  x:number,y:number,author:string,message:string,blocking:boolean,createdAt:string,resolvedAt:string|null
}
export type DetailedRevision=Revision&{workspace:Campaign,audit:BatchResult,evidence:boolean,comments?:ReviewComment[]}
export type SaveInput={workspace:Campaign,base?:{id:string,hash:string}}
export type ReviewAction={kind:Decision['kind'],reason?:string,requestId:string}

export const people:Record<Person['id'],Person>={
  marketer:{id:'marketer',role:'marketer',name:'Campaign marketer'},
  reviewer:{id:'reviewer',role:'reviewer',name:'Creative reviewer'}
}

const stamp=(r:Mark)=>[r.id,r.name,r.type,r.required,r.threshold??1,r.x,r.y,r.w,r.h]

export function changeSummary(before:Campaign|null,next:Campaign){
  if(!before)return ['Initial campaign revision.']
  const changes:string[]=[]
  if(JSON.stringify(before.template)!==JSON.stringify(next.template))changes.push('Campaign template checks updated.')
  if(before.name!==next.name)changes.push('Campaign name updated.')
  for(const placement of next.placements){
    const prior=before.placements.find(p=>p.rule.id===placement.rule.id)
    if(!prior){changes.push(placement.rule.name+' added.');continue}
    const asset=next.assets.find(a=>a.id===placement.assetId)
    const oldAsset=before.assets.find(a=>a.id===prior.assetId)
    if(oldAsset?.src!==asset?.src||oldAsset?.id!==asset?.id)changes.push(placement.rule.name+' artwork changed.')
    if(oldAsset&&asset&&JSON.stringify(oldAsset.regions.map(stamp))!==JSON.stringify(asset.regions.map(stamp)))
      changes.push(placement.rule.name+' required-region checks changed.')
    if(prior.position.x!==placement.position.x||prior.position.y!==placement.position.y||prior.position.zoom!==placement.position.zoom)changes.push(placement.rule.name+' crop updated.')
    if(prior.rule.version!==placement.rule.version)changes.push(placement.rule.name+' rule updated to v'+placement.rule.version+'.')
  }
  for(const placement of before.placements)if(!next.placements.some(p=>p.rule.id===placement.rule.id))
    changes.push(placement.rule.name+' removed.')
  for(const asset of next.assets){
    const previous=before.assets.find(a=>a.id===asset.id)
    if(previous&&previous.src!==asset.src)changes.push(asset.name+' artwork replaced.')
    if(previous&&JSON.stringify(previous.regions.map(stamp))!==JSON.stringify(asset.regions.map(stamp)))changes.push(asset.name+' marked regions updated.')
  }
  return changes.length?changes:['Creative library updated.']
}

export function reviewReason(reason:string|undefined){
  const given=typeof reason==='string'?reason.trim():''
  if(given.length<12||given.length>1000)throw new Error('Give an actionable reason of 12–1,000 characters.')
  return given
}
