import {createHash,createPrivateKey,createPublicKey,sign,verify} from 'node:crypto'
import {auditCampaign,type Campaign,type BatchResult} from '../batch.ts'
import type {Decision,DetailedRevision} from './model.ts'

export function stable(value:unknown):string{
  if(Array.isArray(value))return '['+value.map(stable).join(',')+']'
  if(value&&typeof value==='object'){
    const row=value as Record<string,unknown>
    return '{'+Object.keys(row).sort().filter(key=>row[key]!==undefined).map(key=>JSON.stringify(key)+':'+stable(row[key])).join(',')+'}'
  }
  return JSON.stringify(value)??'null'
}
export const sha256=(value:string|Uint8Array)=>createHash('sha256').update(value).digest('hex')
type Payload={
  format:'frame-audit.release.v1',campaign:string,revision:{id:string,number:number,hash:string,submittedAt:string,submittedBy:string},
  approval:Decision,changes:string[],creative:Campaign,audit:BatchResult,
  artwork:{id:string,name:string,sha256:string,width:number,height:number}[],
  previews:{placement:string,before:string,applied:string}[]
}
export type Receipt={payload:Payload,signature:string}
export function createReceipt(data:DetailedRevision,campaign:string):Receipt{
  if(!data.decision||data.decision.kind!=='approve'||!data.submittedAt||!data.submittedBy)throw new Error('Revision is missing an approval.')
  const prefix='/api/review/revisions/'+data.id
  const scope='?workspace='+encodeURIComponent(campaign)
  const payload:Payload={
    format:'frame-audit.release.v1',campaign,
    revision:{id:data.id,number:data.number,hash:data.hash,submittedAt:data.submittedAt,submittedBy:data.submittedBy.id},
    approval:data.decision,changes:data.changes,creative:data.workspace,audit:data.audit,
    artwork:data.workspace.assets.map(asset=>({id:asset.id,name:asset.name,sha256:asset.src.split('/').at(-1)!,width:asset.w,height:asset.h})),
    previews:data.audit.placements.map(row=>({placement:row.rule.id,before:prefix+'/'+row.rule.id+'/before'+scope,
      applied:prefix+'/'+row.rule.id+'/applied'+scope}))
  }
  return {payload,signature:signPayload(payload)}
}
export function signPayload(payload:unknown){
  if(!process.env.FRAME_RECEIPT_PRIVATE_KEY)throw new Error('Release receipt signing has not been configured.')
  const privateKey=createPrivateKey({key:Buffer.from(process.env.FRAME_RECEIPT_PRIVATE_KEY,'base64'),format:'der',type:'pkcs8'})
  return sign(null,Buffer.from(stable(payload)),privateKey).toString('base64')
}
export function verifyReceiptSnapshot(receipt:Receipt,revision:string,publicKey:string){
  const {payload,signature}=receipt
  if(!verifyPayload(payload,signature,publicKey))throw new Error('Receipt signature did not match.')
  if(payload.format!=='frame-audit.release.v1'||payload.revision.id!==revision||payload.approval.kind!=='approve'||
    !payload.approval.by.id||payload.approval.by.id===payload.revision.submittedBy||!Number.isFinite(Date.parse(payload.approval.at)))
    throw new Error('The candidate revision does not have its own valid approval.')
  if(sha256(stable(payload.creative))!==payload.revision.hash)throw new Error('The saved creative snapshot hash did not match.')
  const fresh=auditCampaign(payload.creative)
  if(fresh.summary.verdict!=='Ready for review'||stable(fresh)!==stable(payload.audit))throw new Error('The pinned placement audit did not pass or differs from the saved results.')
  return fresh
}
export function verifyPayload(payload:unknown,signature:string,publicKey:string){
  const key=createPublicKey({key:Buffer.from(publicKey,'base64'),format:'der',type:'spki'})
  return verify(null,Buffer.from(stable(payload)),key,Buffer.from(signature,'base64'))
}
export function verifyReceipt(receipt:Receipt,revision:string,publicKey:string,files:Map<string,Uint8Array>){
  const fresh=verifyReceiptSnapshot(receipt,revision,publicKey)
  for(const asset of receipt.payload.creative.assets){
    const digest=asset.src.split('/').at(-1)!
    const bytes=files.get(digest)
    if(!bytes||sha256(bytes)!==digest)throw new Error('Missing or mismatched artwork for '+asset.name+'.')
  }
  return {revision,verdict:fresh.summary.verdict,qualification:fresh.summary.qualified,placements:fresh.placements.length}
}
const escape=(value:unknown)=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export async function receiptHtml(receipt:Receipt,preview:(placement:string,mode:'before'|'applied')=>Promise<string|null>){
  const p=receipt.payload
  const rows=await Promise.all(p.audit.placements.map(async row=>{
    const images=await Promise.all((['before','applied'] as const).map(async mode=>{
      const src=await preview(row.rule.id,mode)
      return '<figure>'+(src?'<img alt="'+mode+' crop" src="'+escape(src)+'">':'Preview unavailable')+'<figcaption>'+mode+'</figcaption></figure>'
    }))
    return '<section><h2>'+escape(row.rule.name)+'</h2><p>'+escape(row.verdict+' · '+row.rule.verification+' guide · v'+row.rule.version)+
      '</p><p>'+escape(row.reason)+' '+escape(row.rule.note)+'</p><p>Applied crop in source pixels · '+escape(JSON.stringify(row.crop))+
      '</p><ul>'+row.regions.map(region=>'<li>'+escape(region.region.name+' · '+Math.round(region.visible*100)+'% visible · '+(region.region.required?'required '+Math.round(region.threshold*100)+'%':'optional'))+'</li>').join('')+
      '</ul><div class="previews">'+images.join('')+'</div></section>'
  }))
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Frame Audit release receipt</title>'+
    '<style>body{background:#110d1e;color:#f4efff;font:16px/1.6 system-ui;max-width:64rem;padding:1.2rem;margin:auto}section{border-top:1px solid #70569e;padding:1rem 0}h1,h2{color:#befbff}figure{margin:0;min-width:0}img{max-width:100%;max-height:320px;object-fit:contain}.previews{display:grid;grid-template-columns:1fr 1fr;gap:1rem}code{overflow-wrap:anywhere}</style>'+
    '<main><p>FRAME AUDIT · RELEASE RECEIPT</p><h1>'+escape(p.creative.name)+' · Revision '+p.revision.number+'</h1><p>'+
    escape(p.campaign+' · '+p.revision.id)+'</p><p>Approved by '+escape(p.approval.by.name+' ('+p.approval.by.id+') · '+p.approval.at)+'</p><p>'+
    escape(p.audit.summary.verdict+' · '+p.audit.summary.qualified)+'</p><h2>Changes</h2><ul>'+p.changes.map(change=>'<li>'+escape(change)+'</li>').join('')+
    '</ul><h2>Artwork SHA-256</h2><ul>'+p.artwork.map(asset=>'<li>'+escape(asset.name)+' · <code>'+escape(asset.sha256)+'</code></li>').join('')+
    '</ul>'+rows.join('')+'</main></html>'
}
