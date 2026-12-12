import {NextRequest,NextResponse} from 'next/server'
import {acceptInvite,createCampaign,saveTemplate,templates,addComment,resolveComment,artworkPart,campaignId,invite,listMembers,membership,memberships,updateMember,decide,finishArtwork,getArtwork,getEvidence,launchPack,hasArtwork,login,logout,requireRole,revision,revisions,ReviewError,saveDraft,submit,uploadPart,validHash} from '../../../../lib/review/server'

import {createReceipt,receiptHtml} from '../../../../lib/review/receipt'

export const runtime='nodejs'
export const dynamic='force-dynamic'
export const maxDuration=60

type Context={params:Promise<{path?:string[]}>}
const cache={'Cache-Control':'private, no-store'}
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:cache})
const binary=(data:Buffer|undefined,type:string)=>data?new NextResponse(new Uint8Array(data),{headers:{...cache,'Content-Type':type,'X-Content-Type-Options':'nosniff'}}):json({error:'Evidence not found.'},404)
const scope=(req:NextRequest)=>req.nextUrl.searchParams.get('workspace')||campaignId
const actor=(req:NextRequest)=>membership(req.headers,scope(req))
function failure(error:unknown,req:NextRequest,kind:string|undefined,detail:string|undefined){
  const status=error instanceof ReviewError?error.status:500
  if(status>=500||kind==='login'||detail==='submit'||detail==='decision'||kind==='artwork'||kind==='revisions'){
    const operation=kind==='login'?'authentication':detail==='submit'?'submit':detail==='decision'?'decision':
      req.method==='GET'&&(kind==='artwork'||kind==='revisions')?'evidence_read':'review'
    console.warn(JSON.stringify({event:'frame_review',operation,status,errorClass:error instanceof Error?error.name:'Unknown'}))
  }
  return error instanceof ReviewError?json({error:error.message,current:error.current},status):json({error:'Review storage could not complete the request.'},status)
}
async function body(req:NextRequest,limit:number){
  if(Number(req.headers.get('content-length'))>limit)throw new ReviewError('Request is too large.',413)
  const reader=req.body?.getReader()
  if(!reader)return Buffer.alloc(0)
  let length=0
  const chunks:Uint8Array[]=[]
  for(;;){
    const part=await reader.read()
    if(part.done)break
    length+=part.value.length
    if(length>limit){await reader.cancel();throw new ReviewError('Request is too large.',413)}
    chunks.push(part.value)
  }
  return Buffer.concat(chunks)
}
async function payload(req:NextRequest){
  if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw new ReviewError('Send a JSON request.',415)
  const content=await body(req,512*1024)
  try{return JSON.parse(content.toString('utf8'))}catch{throw new ReviewError('Invalid JSON request.',400)}
}
function enforceOrigin(req:NextRequest){
  const allowed=new Set([req.nextUrl.origin,...(process.env.FRAME_REVIEW_ORIGINS??'').split(',').filter(Boolean)])
  if(!allowed.has(req.headers.get('origin')??''))throw new ReviewError('Open the campaign workspace on this site before making a change.',403)
}
export async function GET(req:NextRequest,{params}:Context){
  const [kind,id,detail,mode]=(await params).path??[]
  try{
    if(kind==='session'){
      const workspaces=await memberships(req.headers)
      const current=workspaces.find(row=>row.id===scope(req))
      const value=current?await actor(req):null
      const person=value?{id:value.id,name:value.name,role:value.role,administrator:value.administrator}:null
      return json({person,workspaces,workspace:current})
    }
    const user=await actor(req)
    if(kind==='templates'&&!id)return json({templates:await templates(user)})
    if(kind==='members')return json({members:await listMembers(user)})
    if(kind==='revisions'&&!id)return json({revisions:await revisions(user)})
    if(kind==='revisions'&&id&&detail==='launch-pack'&&!mode){
      const pack=await launchPack(id,user)
      return new NextResponse(new Uint8Array(pack.bytes),{headers:{...cache,'Content-Type':'application/zip',
        'Content-Disposition':'attachment; filename="'+pack.name+'"','X-Frame-Audit-Export':pack.exportId,
        'X-Content-Type-Options':'nosniff'}})
    }
    if(kind==='revisions'&&id&&detail==='receipt'&&(mode==='json'||mode==='html')){
      const data=await revision(id,user)
      if(data.status!=='Approved')throw new ReviewError('The exact revision must be approved before a release receipt is available.',409)
      const result=createReceipt(data,user.campaign)
      if(mode==='json')return NextResponse.json(result,{headers:{...cache,'Content-Disposition':'attachment; filename="frame-audit-receipt.json"'}})
      const html=await receiptHtml(result,async(placement,variant)=>{
        const image=await getEvidence(id,placement,variant,user)
        return image?'data:image/jpeg;base64,'+image.toString('base64'):null
      })
      return new NextResponse(html,{headers:{...cache,'Content-Type':'text/html;charset=utf-8',
        'Content-Security-Policy':"default-src 'none'; img-src data:; style-src 'unsafe-inline'",
        'Content-Disposition':'attachment; filename="frame-audit-receipt.html"'}})
    }
    if(kind==='revisions'&&id&&detail&&mode)return binary(await getEvidence(id,detail,mode,user),'image/jpeg')
    if(kind==='revisions'&&id&&!detail)return json({revision:await revision(id,user)})
    if(kind==='artwork'&&id&&validHash(id)){
      if(detail==='exists'){requireRole(user,'marketer');return json({exists:await hasArtwork(id,user)})}
      if(detail==='bytes'&&mode&&/^\d+$/.test(mode))return binary(await artworkPart(id,Number(mode),user),'application/octet-stream')
      if(!detail)return binary(await getArtwork(id,user),'image/webp')
    }
    return json({error:'Review route not found.'},404)
  }catch(error){return failure(error,req,kind,detail)}
}
export async function POST(req:NextRequest,{params}:Context){
  const [kind,id,detail]=(await params).path??[]
  try{
    enforceOrigin(req)
    if(kind==='login'){
      const input=await payload(req)
      if(typeof input?.member!=='string'||typeof input?.password!=='string'||input.member.length>254||input.password.length>128)
        throw new ReviewError('Provide an account and password.',400)
      const cookies=await login(input.member,input.password,req.headers.get('x-vercel-forwarded-for')??'local',req.headers)
      const response=json({signedIn:true})
      for(const cookie of cookies)response.headers.append('Set-Cookie',cookie)
      return response
    }
    if(kind==='logout'){
      const cookies=await logout(req.headers)
      const response=json({person:null})
      for(const cookie of cookies)response.headers.append('Set-Cookie',cookie)
      return response
    }
    if(kind==='invites'&&id==='accept'){
      const input=await payload(req)
      return json(await acceptInvite(input?.token,input?.name,input?.password,req.headers))
    }
    const user=await actor(req)
    if(kind==='templates'&&!id)return json({template:await saveTemplate(user,await payload(req))})
    if(kind==='campaigns'&&!id){
      const input=await payload(req)
      return json(await createCampaign(user,input?.name,input?.template,input?.version),201)
    }
    if(kind==='members'&&id==='invite'){
      const input=await payload(req)
      return json({token:await invite(user,input?.email,input?.role)})
    }
    if(kind==='members'&&id==='update'){
      const input=await payload(req)
      await updateMember(user,input?.id,input?.role)
      return json({updated:true})
    }
    if(kind==='artwork'&&id&&detail==='finish'){
      requireRole(user,'marketer')
      const input=await payload(req)
      await finishArtwork(user,id,input?.parts)
      return json({stored:true})
    }
    if(kind==='artwork'&&id&&detail&&/^\d+$/.test(detail)){
      requireRole(user,'marketer')
      await uploadPart(user,id,Number(detail),await body(req,2*1024*1024))
      return json({stored:true})
    }
    if(kind==='revisions'&&!id){
      requireRole(user,'marketer')
      const input=await payload(req)
      if(!input?.workspace)throw new ReviewError('A campaign is required.',400)
      return json({revision:await saveDraft(user,input)})
    }
    if(kind==='revisions'&&id&&detail==='comments'){
      await addComment(user,id,await payload(req))
      return json({revision:await revision(id,user)})
    }
    if(kind==='revisions'&&id&&detail==='resolve-comment'){
      await resolveComment(user,id,(await payload(req))?.comment)
      return json({updated:true})
    }
    if(kind==='revisions'&&id&&detail==='submit'){
      requireRole(user,'marketer')
      return json({revision:await submit(user,id,(await payload(req))?.hash??'')})
    }
    if(kind==='revisions'&&id&&detail==='decision'){
      requireRole(user,'reviewer')
      return json({revision:await decide(user,id,await payload(req))})
    }
    return json({error:'Review route not found.'},404)
  }catch(error){return failure(error,req,kind,detail)}
}
