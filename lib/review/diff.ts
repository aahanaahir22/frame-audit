import {pct} from '../audit.ts'
import type {Asset, Mark, PlacementResult} from '../batch.ts'
import type {DetailedRevision} from './model.ts'

const bounds = ({x,y,w,h}:Mark) => [x,y,w,h].join(',')
const required = (mark:Mark) => mark.required ? pct(mark.threshold??1) : 'Optional'

export function compareRevisions(before:DetailedRevision, after:DetailedRevision){
  const earlier = new Map(before.audit.placements.map(row => [row.rule.id,row]))
  const later = new Map(after.audit.placements.map(row => [row.rule.id,row]))
  const ids = new Set([...later.keys(),...earlier.keys()])
  const placements = [...ids].map(id => {
    const prior = earlier.get(id)
    const next = later.get(id)
    const original = before.workspace.assets.find(asset=>asset.id===prior?.asset?.id)
    const candidate = after.workspace.assets.find(asset=>asset.id===next?.asset?.id)
    const changes = placementChanges(prior,next,original,candidate)
    return {id, name:(next??prior)!.rule.name, prior, next, changes}
  })
  return placements.sort((a,b) => Number(!!b.changes.length)-Number(!!a.changes.length))
}

function placementChanges(prior?:PlacementResult,next?:PlacementResult,original?:Asset,candidate?:Asset):string[]{
  if(!prior)return ['Placement added.']
  if(!next)return ['Placement removed.']
  const changes:string[] = []
  if(prior.asset?.id!==next.asset?.id)changes.push('Artwork assignment changed.')
  // Private snapshots embed the SHA-256 in the canonical artwork URL.
  if(original?.src!==candidate?.src)
    changes.push('Original artwork changed.')
  if(prior.position.x!==next.position.x||prior.position.y!==next.position.y||prior.position.zoom!==next.position.zoom)
    changes.push('Crop position or zoom changed.')
  if(prior.rule.version!==next.rule.version)changes.push(`Pinned guide changed from v${prior.rule.version} to v${next.rule.version}.`)
  const regions = new Map(prior.regions.map(result => [result.region.id,result]))
  for(const item of next.regions){
    const old = regions.get(item.region.id)
    const name = item.region.name
    if(!old){changes.push(`${name} was added.`);continue}
    regions.delete(item.region.id)
    if(bounds(old.region)!==bounds(item.region))changes.push(`${name} region bounds changed.`)
    if(required(old.region)!==required(item.region))changes.push(`${name} threshold changed from ${required(old.region)} to ${required(item.region)}.`)
    if(Math.abs(old.visible-item.visible)>1e-8)changes.push(`${name} visibility changed from ${pct(old.visible)} to ${pct(item.visible)}.`)
  }
  for(const item of regions.values())changes.push(`${item.region.name} was removed.`)
  if(prior.verdict!==next.verdict)changes.push(`Verdict changed from ${prior.verdict} to ${next.verdict}. ${next.reason}`)
  return changes
}
