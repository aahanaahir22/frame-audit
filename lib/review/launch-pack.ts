import sharp from 'sharp'
import type {PlacementResult} from '../batch.ts'
import type {DetailedRevision} from './model.ts'
import {createReceipt,sha256,signPayload,stable,verifyPayload,verifyReceiptSnapshot,type Receipt} from './receipt.ts'
import {zip} from './zip.ts'

const slug=(name:string)=>name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,48)||'campaign'
const json=(value:unknown)=>Buffer.from(JSON.stringify(value,null,2)+'\n')
const standardSizes:Record<string,[number,number]>={
  'square-feed':[1080,1080],'portrait-feed':[1080,1350],'discovery-tile':[900,1200],
  'portrait-card':[900,1350],'vertical-story':[1080,1920],'wide-preroll':[1280,720],
  'google-display-horizontal':[1200,628],'google-display-square':[600,600]
}

type Output={placement:string,ruleVersion:string,evidence:string,original:string,path:string,width:number,height:number,sha256:string}
type Manifest={
  format:'frame-audit.launch-pack.v1',exportId:string,campaign:string,revision:Receipt['payload']['revision'],
  approval:{actor:string,at:string},receiptSha256:string,outputs:Output[]
}
export type SignedManifest={payload:Manifest,signature:string}

async function render(row:PlacementResult,bytes:Buffer,asset:NonNullable<PlacementResult['asset']>){
  const [width,height]=standardSizes[row.rule.id]??[]
  if(!width||!height||!row.crop)throw new Error('This placement has no configured delivery dimensions.')
  const {x,y,w,h}=row.crop
  const left=Math.round(x),top=Math.round(y)
  const crop={left,top,width:Math.min(asset.w-left,Math.round(w)),height:Math.min(asset.h-top,Math.round(h))}
  if(Math.max(width/crop.width,height/crop.height)>2)throw new Error('The approved crop would need more than 2× enlargement.')
  for(const quality of [86,72,56]){
    const output=await sharp(bytes,{limitInputPixels:48_000_000}).autoOrient().extract(crop)
      .resize(width,height,{fit:'cover',position:'centre'}).webp({quality}).toBuffer()
    if(output.length<=600*1024)return {width,height,output}
  }
  throw new Error('The rendition exceeded the 600 KiB delivery limit.')
}

export async function createLaunchPack(data:DetailedRevision,campaign:string,readOriginal:(hash:string)=>Promise<Buffer|undefined>){
  const receipt=createReceipt(data,campaign)
  const receiptBytes=json(receipt)
  const base=slug(data.name)
  const files=new Map<string,Uint8Array>()
  const outputs:Output[]=[]
  for(const row of data.audit.placements){
    try{
      const asset=data.workspace.assets.find(asset=>asset.id===row.asset?.id)
      if(!asset||row.verdict!=='Ready')throw new Error('The approved placement is missing its artwork or passing result.')
      const original=asset.src.split('/').at(-1)!
      const bytes=await readOriginal(original)
      if(!bytes||sha256(bytes)!==original)throw new Error('The original artwork is missing or its fingerprint differs.')
      const {output,width,height}=await render(row,bytes,asset)
      const path='artwork/'+base+'_'+slug(row.rule.id)+'_v'+data.number+'.webp'
      if(files.has(path))throw new Error('The safe filename collides with another placement.')
      files.set(path,output)
      outputs.push({placement:row.rule.id,ruleVersion:row.rule.version,evidence:row.rule.verification,original,
        path,width,height,sha256:sha256(output)})
    }catch(error){throw new Error(row.rule.name+' · '+(error as Error).message)}
  }
  const exportId=sha256(stable([campaign,data.id,data.hash,'frame-audit.launch-pack.v1']))
  const payload:Manifest={format:'frame-audit.launch-pack.v1',exportId,campaign,revision:receipt.payload.revision,
    approval:{actor:receipt.payload.approval.by.id,at:receipt.payload.approval.at},receiptSha256:sha256(receiptBytes),outputs}
  files.set('manifest.json',json({payload,signature:signPayload(payload)}))
  files.set('receipt.json',receiptBytes)
  files.set('checklist.txt',Buffer.from(
    data.name.replace(/\s+/g,' ')+' · Approved revision '+data.number+'\n\n'+
    outputs.map(output=>output.path+' · '+output.width+' × '+output.height+' · rule '+output.ruleVersion+' · '+output.evidence).join('\n')+
    '\n\nCheck placement previews in the destination platform. Simulated guides represent sample placements. Unverified overlay geometry requires manual review.\n'+
    'Extract the archive and run npm run launch:verify -- <directory> '+data.id+' <trusted-public-key-file> from Frame Audit.\n'))
  return {bytes:zip(files),name:base+'_v'+data.number+'_launch.zip',exportId}
}

export async function verifyLaunchPack(manifest:SignedManifest,receiptBytes:Buffer,revision:string,publicKey:string,readOutput:(path:string)=>Promise<Buffer>){
  const {payload,signature}=manifest
  if(!verifyPayload(payload,signature,publicKey))throw new Error('Manifest signature did not match.')
  if(payload.format!=='frame-audit.launch-pack.v1'||payload.revision.id!==revision||
    payload.exportId!==sha256(stable([payload.campaign,revision,payload.revision.hash,payload.format])))
    throw new Error('The launch pack belongs to a different revision.')
  if(sha256(receiptBytes)!==payload.receiptSha256)throw new Error('The signed receipt hash did not match.')
  const receipt:Receipt=JSON.parse(receiptBytes.toString())
  const audit=verifyReceiptSnapshot(receipt,revision,publicKey)
  if(receipt.payload.campaign!==payload.campaign||stable(receipt.payload.revision)!==stable(payload.revision)||
    receipt.payload.approval.by.id!==payload.approval.actor||receipt.payload.approval.at!==payload.approval.at||
    payload.outputs.length!==audit.placements.length)throw new Error('Approval and placement data differ from the signed receipt.')
  const seen=new Set<string>()
  for(const file of payload.outputs){
    const row=audit.placements.find(row=>row.rule.id===file.placement)
    const expected=receipt.payload.artwork.find(asset=>asset.id===row?.asset?.id)
    if(!row||seen.has(file.placement)||file.ruleVersion!==row.rule.version||file.evidence!==row.rule.verification||
      expected?.sha256!==file.original||!/^artwork\/[a-z0-9_-]+\.webp$/.test(file.path))
      throw new Error('The manifest contains an invalid placement entry.')
    seen.add(file.placement)
    const bytes=await readOutput(file.path)
    if(sha256(bytes)!==file.sha256)throw new Error('Output hash did not match for '+file.path)
    const metadata=await sharp(bytes).metadata()
    const [width,height]=standardSizes[row.rule.id]??[]
    if(metadata.format!=='webp'||metadata.width!==file.width||metadata.height!==file.height||file.width!==width||file.height!==height)
      throw new Error('Output dimensions did not match for '+file.path)
  }
  return {revision,exportId:payload.exportId,outputs:seen.size}
}
