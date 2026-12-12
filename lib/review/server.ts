import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {Pool,type PoolClient} from 'pg'
import {attachDatabasePool} from '@vercel/functions'
import sharp,{type Metadata} from 'sharp'
import {auditCampaign,cleanTemplate,cropFor,resolveRule,type Campaign,type TemplateSettings} from '../batch'
import {initial,type Rect} from '../audit'
import {stable} from './receipt'
import {createLaunchPack} from './launch-pack'
import {schema,workspaceSchema,campaignQaSchema} from './schema'
import {authOptions,createAuth} from './auth'
import {getMigrations} from 'better-auth/db/migration'
import {people,changeSummary,reviewReason,type Person,type Revision,type DetailedRevision,type SaveInput,type ReviewAction,type ReviewComment} from './model'

export const campaignId='night-signal'
const hash=(value:string|Buffer)=>createHash('sha256').update(value).digest('hex')
export const validHash=(value:string)=>/^[a-f0-9]{64}$/.test(value)
export const validUuid=(value:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
export const assetUrl=(value:string)=>'/api/review/artwork/'+value
const maxBytes=15*1024*1024
const chunkBytes=2*1024*1024
let pool:Pool|undefined
let initialized:Promise<void>|undefined

export class ReviewError extends Error{
  constructor(message:string,readonly status:number,readonly current?:Revision){super(message)}
}
function db(){
  if(!process.env.DATABASE_URL)throw new ReviewError('Shared review storage is not configured.',503)
  if(!pool){
    pool=new Pool({connectionString:process.env.DATABASE_URL,max:4,connectionTimeoutMillis:8000,idleTimeoutMillis:5000})
    if(process.env.VERCEL)attachDatabasePool(pool)
  }
  return pool
}
async function transaction<T>(callback:(client:PoolClient)=>Promise<T>){
  const client=await db().connect()
  try{await client.query('begin');const result=await callback(client);await client.query('commit');return result}
  catch(error){await client.query('rollback');throw error}
  finally{client.release()}
}
export async function ready(){
  return initialized??=transaction(async client=>{
    await client.query('select pg_advisory_xact_lock(5719203)')
    await client.query(schema)
    const migration=await getMigrations(authOptions(db()))
    await migration.runMigrations()
    await client.query(workspaceSchema)
    await client.query(campaignQaSchema)
    const bootstrap=await client.query('insert into fa_schema_migrations(version) values (3) on conflict do nothing returning version')
    if(!bootstrap.rowCount)return
    for(const role of ['marketer','reviewer'] as const){
      const configured=role==='marketer'?process.env.FRAME_MARKETER_HASH:process.env.FRAME_REVIEWER_HASH
      if(!configured)continue
      await client.query(`insert into "user"(id,name,email,"emailVerified","createdAt","updatedAt")
        values($1,$2,$3,true,now(),now()) on conflict do nothing`,[role,people[role].name,legacyEmail(role)])
      await client.query(`insert into account(id,"userId","accountId","providerId",password,"createdAt","updatedAt")
        values($1,$2,$2,'credential',$3,now(),now()) on conflict do nothing`,['legacy-'+role,role,'legacy:'+configured])
      await client.query(`insert into fa_members(campaign,user_id,role,administrator)
        values($1,$2,$2,$3) on conflict do nothing`,[campaignId,role,role==='marketer'])
    }
  }).catch(error=>{initialized=undefined;throw error})
}
let auth:ReturnType<typeof createAuth>|undefined
const provider=()=>auth??=createAuth(db())
const legacyEmail=(role:string)=>role+'@frame-audit.example'
export type Actor=Person&{key:string,campaign:string,administrator:boolean}
export async function identity(headers:Headers){
  if(!headers.get('cookie'))return null
  await ready()
  return provider().api.getSession({headers})
}
export async function membership(headers:Headers,campaign:string){
  const session=await identity(headers)
  if(!session)throw new ReviewError('Your session is missing or expired. Sign in to continue.',401)
  const row=(await db().query(`select m.role,m.administrator,c.name as "workspaceName" from fa_members m
    join fa_campaigns c on c.id=m.campaign where m.campaign=$1 and m.user_id=$2`,[campaign,session.user.id])).rows[0]
  if(!row)throw new ReviewError('You do not have access to this workspace. Ask its administrator for an invitation.',403)
  return {id:session.user.id,name:session.user.name,key:session.session.id,campaign,role:row.role,administrator:row.administrator,
    workspaceName:row.workspaceName} as Actor&{workspaceName:string}
}
export async function memberships(headers:Headers){
  const session=await identity(headers)
  if(!session)return []
  return (await db().query(`select c.id,c.name,m.role from fa_members m join fa_campaigns c on c.id=m.campaign
    where m.user_id=$1 order by c.name`,[session.user.id])).rows
}
export async function login(member:string,password:string,ip:string,headers:Headers){
  await ready()
  const email=Object.hasOwn(people,member)?legacyEmail(member):member.trim().toLowerCase()
  const key=hash(email+'|'+ip.slice(0,80))
  const result=await db().query(`insert into fa_login_limits values($1,1,now()+interval '10 minutes')
    on conflict(key) do update set attempts=case when fa_login_limits.until_at<now() then 1 else fa_login_limits.attempts+1 end,
    until_at=case when fa_login_limits.until_at<now() then excluded.until_at else fa_login_limits.until_at end returning attempts`,[key])
  if(result.rows[0].attempts>8)throw new ReviewError('Too many sign-in attempts. Try again in ten minutes.',429)
  const response=await provider().api.signInEmail({body:{email,password},headers,asResponse:true})
  if(!response.ok)throw new ReviewError('The account or password is incorrect.',401)
  await db().query("delete from fa_login_limits where key=$1 or until_at<now()-interval '1 hour'",[key])
  return response.headers.getSetCookie()
}
export async function logout(headers:Headers){
  const response=await provider().api.signOut({headers,asResponse:true})
  return response.headers.getSetCookie()
}
export function requireAdmin(actor:Actor){
  if(!actor.administrator)throw new ReviewError('Only workspace administrators can manage members.',403)
}
export async function listMembers(actor:Actor){
  requireAdmin(actor)
  return (await db().query(`select u.id,u.name,u.email,m.role,m.administrator from fa_members m
    join "user" u on m.user_id=u.id where m.campaign=$1 order by u.name`,[actor.campaign])).rows
}
export async function invite(actor:Actor,email:unknown,role:unknown){
  requireAdmin(actor)
  if(typeof email!=='string'||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!['marketer','reviewer'].includes(String(role)))
    throw new ReviewError('Provide an email address and a workspace role.',400)
  const token=randomBytes(32).toString('hex')
  await db().query('insert into fa_invites(digest,campaign,email,role) values($1,$2,$3,$4)',
    [hash(token),actor.campaign,email.toLowerCase(),role])
  return token
}
export async function updateMember(actor:Actor,id:unknown,role:unknown){
  requireAdmin(actor)
  if(typeof id!=='string'||!['marketer','reviewer','revoke'].includes(String(role)))throw new ReviewError('Choose a member and role.',400)
  if(id===actor.id&&role==='revoke')throw new ReviewError('An administrator cannot revoke their own access.',400)
  await transaction(async client=>{
    const result=role==='revoke'
      ?await client.query('delete from fa_members where campaign=$1 and user_id=$2 and not administrator',[actor.campaign,id])
      :await client.query('update fa_members set role=$3 where campaign=$1 and user_id=$2',[actor.campaign,id,role])
    if(!result.rowCount)throw new ReviewError('This member cannot be changed.',404)
    if(role==='revoke')await client.query(`update fa_invites set accepted_at=now()
      where campaign=$1 and email=(select email from "user" where id=$2) and accepted_at is null`,[actor.campaign,id])
  })
}
export async function acceptInvite(token:unknown,name:unknown,password:unknown,headers:Headers){
  if(typeof token!=='string'||!validHash(token))throw new ReviewError('This invitation is invalid.',400)
  await ready()
  return transaction(async client=>{
    const row=(await client.query(`select * from fa_invites where digest=$1 and accepted_at is null
      and expires_at>now() for update`,[hash(token)])).rows[0]
    if(!row)throw new ReviewError('This invitation has expired or was already used.',410)
    let user=(await identity(headers))?.user
    if(user&&user.email!==row.email)throw new ReviewError('Sign in with the invited email address.',403)
    if(!user){
      if(typeof password!=='string'||password.length<12||password.length>128)
        throw new ReviewError('Use a password with 12–128 characters.',400)
      const existing=(await db().query('select id from "user" where email=$1',[row.email])).rows[0]
      if(existing){
        try{user=(await provider().api.signInEmail({body:{email:row.email,password},headers})).user}
        catch{throw new ReviewError('Sign in with the invited email and accept the invitation again.',401)}
      }else{
        if(typeof name!=='string'||name.trim().length<2||name.trim().length>100)
          throw new ReviewError('Enter your full name.',400)
        user=(await provider().api.signUpEmail({body:{email:row.email,password,name:name.trim()},headers})).user
      }
    }
    await client.query('insert into fa_members(campaign,user_id,role) values($1,$2,$3) on conflict do nothing',[row.campaign,user.id,row.role])
    await client.query('update fa_invites set accepted_at=now() where digest=$1',[hash(token)])
    return {workspace:row.campaign,email:row.email}
  })
}
export function requireRole(actor:Person,role:Person['role']){
  if(actor.role!==role)throw new ReviewError(role==='reviewer'?'Only the assigned reviewer can make this decision.':'Only the marketer can edit or submit revisions.',403)
}
export async function uploadPart(actor:Actor,id:string,part:number,body:Buffer){
  requireRole(actor,'marketer')
  if(!validHash(id)||!Number.isInteger(part)||part<0||part>=Math.ceil(maxBytes/chunkBytes)||!body.length||body.length>chunkBytes)
    throw new ReviewError('Invalid artwork chunk.',400)
  await db().query("delete from fa_upload_chunks where created_at<now()-interval '1 day'")
  await db().query('insert into fa_upload_chunks(campaign,session_id,hash,part,bytes) values($1,$2,$3,$4,$5) on conflict do nothing',[actor.campaign,actor.key,id,part,body])
}
export async function hasArtwork(id:string,actor:Actor){
  return !!(await db().query('select 1 from fa_artwork where campaign=$1 and hash=$2',[actor.campaign,id])).rowCount
}
export async function finishArtwork(actor:Actor,id:string,count:number){
  requireRole(actor,'marketer')
  if(!validHash(id)||!Number.isInteger(count)||count<1||count>Math.ceil(maxBytes/chunkBytes))throw new ReviewError('Invalid artwork upload.',400)
  if(await hasArtwork(id,actor))return
  const parts=(await db().query('select part,bytes from fa_upload_chunks where campaign=$1 and session_id=$2 and hash=$3 order by part',[actor.campaign,actor.key,id])).rows
  if(parts.length!==count||parts.some((row,index)=>row.part!==index))throw new ReviewError('Upload all artwork chunks first.',400)
  const bytes=Buffer.concat(parts.map(p=>p.bytes))
  if(bytes.length>maxBytes||hash(bytes)!==id)throw new ReviewError('Artwork content did not match its hash.',400)
  let metadata:Metadata,display:Buffer
  try{
    const image=sharp(bytes,{limitInputPixels:48_000_000})
    metadata=await image.metadata()
    if(!metadata.format||!['png','jpeg','webp'].includes(metadata.format)||!metadata.width||!metadata.height||
      metadata.width>12000||metadata.height>12000||(metadata.pages??1)>1||!(metadata.orientation===undefined||metadata.orientation===1))
      throw new Error('Unsupported artwork')
    display=await image.resize({width:1500,height:1500,fit:'inside',withoutEnlargement:true}).webp({quality:90}).toBuffer()
  }catch{throw new ReviewError('Use a still PNG, JPEG or WebP up to 12,000 px per side, with image orientation applied.',400)}
  await transaction(async client=>{
    await client.query('insert into fa_artwork values ($1,$2,$3,$4,$5,$6,$7) on conflict do nothing',
      [actor.campaign,id,metadata.format,metadata.width,metadata.height,bytes,display])
    await client.query('delete from fa_upload_chunks where campaign=$1 and session_id=$2 and hash=$3',[actor.campaign,actor.key,id])
  })
}
export async function getArtwork(id:string,actor:Actor){
  if(actor.role==='reviewer'&&!(await db().query("select 1 from fa_revisions where campaign=$1 and submitted_at is not null and workspace->'assets' @> $2::jsonb limit 1",[actor.campaign,JSON.stringify([{src:assetUrl(id)}])])).rowCount)return undefined
  return (await db().query('select display from fa_artwork where campaign=$1 and hash=$2',[actor.campaign,id])).rows[0]?.display as Buffer|undefined
}
const selectRevision=`select r.*,d.kind,d.reason,d.actor,d.decided_at,d.request_id,
  author.name as author_name, reviewer.name as reviewer_name, editor.name as editor_name
  from fa_revisions r left join fa_revision_decisions d on d.revision=r.id
  left join "user" author on author.id=r.submitted_by
  left join "user" reviewer on reviewer.id=d.actor
  left join "user" editor on editor.id=r.edited_by`
function toRevision(row:Record<string,any>):Revision{
  const person=(key:string,name:string|null,role:Person['role']):Person=>({id:key,name:name??people[key]?.name??'Former member',role})
  return {id:row.id,number:row.number,hash:row.hash,status:row.kind==='approve'?'Approved':row.kind==='request_changes'?'Changes requested':row.submitted_at?'In review':'Draft',
    name:row.workspace.name,verdict:row.audit.summary.verdict,createdAt:new Date(row.created_at).toISOString(),submittedAt:row.submitted_at?new Date(row.submitted_at).toISOString():null,
    editedAt:row.edited_at?new Date(row.edited_at).toISOString():null,
    editedBy:row.edited_by?person(row.edited_by,row.editor_name,'marketer'):null,
    submittedBy:row.submitted_by?person(row.submitted_by,row.author_name,'marketer'):null,decision:row.kind?{kind:row.kind,reason:row.reason,by:person(row.actor,row.reviewer_name,'reviewer'),at:new Date(row.decided_at).toISOString()}:null,changes:row.changes}
}
async function findRevision(id:string,actor:Actor,client:PoolClient|Pool=db()){
  return (await client.query(selectRevision+' where r.campaign=$1 and r.id=$2',[actor.campaign,id])).rows[0]
}
export async function revisions(actor:Actor){
  const query=selectRevision+' where r.campaign=$1'+(actor.role==='reviewer'?' and r.submitted_at is not null':'')+' order by r.number desc'
  return (await db().query(query,[actor.campaign])).rows.map(toRevision)
}
export async function revision(id:string,actor:Actor):Promise<DetailedRevision>{
  const row=validUuid(id)?await findRevision(id,actor):null
  if(!row||(!row.submitted_at&&actor.role==='reviewer'))throw new ReviewError('Revision not found.',404)
  const comments=(await db().query(`select c.*,r.number,u.name from fa_revision_comments c
    join fa_revisions r on r.id=c.revision join "user" u on u.id=c.author
    where r.campaign=$1 and r.number<=$2 order by r.number desc,c.created_at,c.id`,[actor.campaign,row.number])).rows
  return {...toRevision(row),workspace:row.workspace,audit:row.audit,evidence:!!row.submitted_at,
    comments:comments.map((comment):ReviewComment=>({id:comment.id,revision:comment.revision,revisionNumber:comment.number,
      placement:comment.placement,fingerprint:comment.fingerprint,regionId:comment.region_id,x:comment.x,y:comment.y,
      author:comment.name,message:comment.message,blocking:comment.blocking,createdAt:comment.created_at.toISOString(),
      resolvedAt:comment.resolved_at?.toISOString()??null}))}
}
function cleanWorkspace(input:Campaign):Campaign{
  try{auditCampaign(input)}catch(error){throw new ReviewError(error instanceof Error?error.message:'Invalid campaign.',400)}
  if(input.name.length>160||input.assets.some(a=>a.name.length>180||a.regions.some(r=>r.name.length>150)))
    throw new ReviewError('Use shorter campaign, artwork and region names.',400)
  const workspace={name:input.name,...(input.template?{template:cleanTemplate(input.template)}:{}),
    assets:input.assets.map(a=>({id:a.id,name:a.name,w:a.w,h:a.h,src:a.src,regions:a.regions.map(r=>({
      id:r.id,name:r.name,type:r.type,required:r.required,threshold:r.threshold,x:r.x,y:r.y,w:r.w,h:r.h}))})),
    placements:input.placements.map(p=>({rule:resolveRule(p.rule.id,p.rule.version)!,assetId:p.assetId,position:{x:p.position.x,y:p.position.y,zoom:p.position.zoom}}))}
  if(workspace.assets.some(a=>typeof a.src!=='string'||!a.src.startsWith(assetUrl(''))||!validHash(a.src.slice(assetUrl('').length))))
    throw new ReviewError('Upload and verify each artwork before saving.',400)
  return workspace
}
export async function saveDraft(actor:Actor,input:SaveInput):Promise<Revision>{
  requireRole(actor,'marketer')
  const workspace=cleanWorkspace(input.workspace)
  const digest=hash(stable(workspace)),audit=auditCampaign(workspace)
  return transaction(async client=>{
    await client.query('select id from fa_campaigns where id=$1 for update',[actor.campaign])
    const latest=(await client.query(selectRevision+' where r.campaign=$1 order by number desc limit 1',[actor.campaign])).rows[0]
    if(latest?.hash===digest)return toRevision(latest)
    if(latest&&(!input.base||input.base.id!==latest.id||input.base.hash!==latest.hash))
      throw new ReviewError('The campaign changed in another session. Load the latest revision before saving.',409,toRevision(latest))
    const persisted=(await client.query('select hash,width,height from fa_artwork where campaign=$1 and hash=any($2::text[])',
      [actor.campaign,workspace.assets.map(a=>a.src.slice(assetUrl('').length))])).rows
    for(const asset of workspace.assets){
      const stored=persisted.find(r=>assetUrl(r.hash)===asset.src)
      if(!stored||asset.w!==stored.width||asset.h!==stored.height)throw new ReviewError('Artwork dimensions must match the uploaded file.',400)
    }
    const id=latest&&!latest.submitted_at?latest.id:randomUUID()
    const prior=latest&&!latest.submitted_at?
      (await client.query('select workspace from fa_revisions where campaign=$1 and number=$2',[actor.campaign,latest.number-1])).rows[0]?.workspace:latest?.workspace
    const changes=changeSummary(prior??null,workspace)
    if(latest&&!latest.submitted_at){
      await client.query('update fa_revisions set hash=$2,workspace=$3,audit=$4,changes=$5,edited_by=$6,edited_at=now() where id=$1',[id,digest,workspace,audit,JSON.stringify(changes),actor.id])
    }else{
      await client.query('insert into fa_revisions(id,campaign,number,hash,workspace,audit,changes,edited_by,edited_at) values($1,$2,$3,$4,$5,$6,$7,$8,now())',
        [id,actor.campaign,(latest?.number??0)+1,digest,workspace,audit,JSON.stringify(changes),actor.id])
    }
    return toRevision(await findRevision(id,actor,client))
  })
}
async function jpeg(bytes:Buffer,box:Rect,w:number,h:number){
  const left=Math.max(0,Math.min(w-1,Math.floor(box.x))),top=Math.max(0,Math.min(h-1,Math.floor(box.y)))
  return sharp(bytes,{limitInputPixels:48_000_000}).extract({left,top,width:Math.max(1,Math.min(w-left,Math.ceil(box.w))),height:Math.max(1,Math.min(h-top,Math.ceil(box.h)))})
    .resize({width:720,height:720,fit:'inside',withoutEnlargement:true}).jpeg({quality:85}).toBuffer()
}
export async function submit(actor:Actor,id:string,expected:string){
  requireRole(actor,'marketer')
  if(!validUuid(id)||!validHash(expected))throw new ReviewError('Invalid revision.',400)
  const current=await findRevision(id,actor)
  if(!current)throw new ReviewError('Revision not found.',404)
  if(current.hash!==expected)throw new ReviewError('The draft changed before submission.',409,toRevision(current))
  if(current.submitted_at)return toRevision(current)
  const freshAudit=auditCampaign(current.workspace)
  if(freshAudit.summary.verdict!=='Ready for review')throw new ReviewError('Resolve all selected placements before submitting.',422,toRevision(current))
  const workspace=current.workspace as Campaign
  const evidence:{id:string,before:Buffer,applied:Buffer}[]=[]
  for(const item of workspace.placements){
    const asset=workspace.assets.find(a=>a.id===item.assetId)!
    const bytes=(await db().query('select bytes from fa_artwork where campaign=$1 and hash=$2',[actor.campaign,asset.src.slice(assetUrl('').length)])).rows[0].bytes
    evidence.push({id:item.rule.id,before:await jpeg(bytes,cropFor(asset,item.rule,asset.id==='flagship'&&item.rule.id==='vertical-story'?{...initial,x:0}:initial),asset.w,asset.h),
      applied:await jpeg(bytes,cropFor(asset,item.rule,item.position),asset.w,asset.h)})
  }
  return transaction(async client=>{
    await client.query('select id from fa_campaigns where id=$1 for update',[actor.campaign])
    const row=await findRevision(id,actor,client)
    if(row.hash!==expected)throw new ReviewError('The draft changed before submission.',409,toRevision(row))
    if(row.submitted_at)return toRevision(row)
    await ensureNoBlockers(client,actor.campaign,row.number)
    for(const item of evidence){
      await client.query("insert into fa_evidence values($1,$2,'before',$3),($1,$2,'applied',$4)",[id,item.id,item.before,item.applied])
    }
    await client.query('update fa_revisions set submitted_at=now(),submitted_by=$2,audit=$3 where id=$1',[id,actor.id,freshAudit])
    return toRevision(await findRevision(id,actor,client))
  })
}
async function ensureNoBlockers(client:PoolClient,campaign:string,number:number){
  const blockers=await client.query(`select 1 from fa_revision_comments c join fa_revisions r on r.id=c.revision
    where r.campaign=$1 and r.number<=$2 and c.blocking and c.resolved_at is null limit 1`,[campaign,number])
  if(blockers.rowCount)throw new ReviewError('Ask a reviewer to resolve the open blocking feedback before proceeding.',409)
}
export async function addComment(actor:Actor,id:string,input:{placement?:unknown,regionId?:unknown,x?:unknown,y?:unknown,message?:unknown,blocking?:unknown}){
  requireRole(actor,'reviewer')
  const message=typeof input?.message==='string'?input.message.trim():''
  const {x,y,placement,regionId,blocking}=input??{}
  if(!validUuid(id)||!message||message.length>1000||typeof x!=='number'||!Number.isFinite(x)||x<0||x>1||
    typeof y!=='number'||!Number.isFinite(y)||y<0||y>1||typeof placement!=='string'||
    (regionId!==null&&regionId!==undefined&&typeof regionId!=='string')||typeof blocking!=='boolean')
    throw new ReviewError('Provide a valid placement, pin location and comment of up to 1,000 characters.',400)
  await transaction(async client=>{
    await client.query('select id from fa_campaigns where id=$1 for update',[actor.campaign])
    const row=await findRevision(id,actor,client)
    if(!row?.submitted_at)throw new ReviewError('No submitted revision was found.',404)
    if(row.kind)throw new ReviewError('This revision already has a decision.',409)
    if(row.submitted_by===actor.id)throw new ReviewError('A reviewer cannot comment on their own submission.',403)
    const snapshot=row.workspace as Campaign
    const assignment=snapshot.placements.find(item=>item.rule.id===placement)
    const asset=snapshot.assets.find(item=>item.id===assignment?.assetId)
    if(!asset)throw new ReviewError('The submitted placement has no assigned artwork.',400)
    const region=asset.regions.find(item=>item.id===regionId)
    if(regionId&&!region)throw new ReviewError('This region is absent from the submitted artwork.',400)
    const crop=cropFor(asset,assignment!.rule,assignment!.position)
    const pinnedX=region?Math.max(0,Math.min(1,((region.x+region.w/2)*asset.w-crop.x)/crop.w)):x
    const pinnedY=region?Math.max(0,Math.min(1,((region.y+region.h/2)*asset.h-crop.y)/crop.h)):y
    const count=await client.query('select count(*)::integer as count from fa_revision_comments where revision=$1',[id])
    if(count.rows[0].count>=80)throw new ReviewError('A revision can hold up to 80 comments.',409)
    await client.query(`insert into fa_revision_comments(id,revision,placement,fingerprint,region_id,x,y,author,message,blocking)
      values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [randomUUID(),id,placement,asset.src.slice(assetUrl('').length),region?.id??null,pinnedX,pinnedY,actor.id,message,blocking])
  })
}
export async function resolveComment(actor:Actor,id:string,comment:unknown){
  requireRole(actor,'reviewer')
  if(!validUuid(id)||typeof comment!=='string'||!validUuid(comment))throw new ReviewError('Invalid review comment.',400)
  await transaction(async client=>{
    await client.query('select id from fa_campaigns where id=$1 for update',[actor.campaign])
    const changed=await client.query(`update fa_revision_comments c set resolved_at=coalesce(c.resolved_at,now()),
      resolved_by=coalesce(c.resolved_by,$4) from fa_revisions r where r.id=c.revision and r.campaign=$1 and r.id=$2 and c.id=$3`,
    [actor.campaign,id,comment,actor.id])
    if(!changed.rowCount)throw new ReviewError('Comment not found.',404)
  })
}

export async function decide(actor:Actor,id:string,action:ReviewAction){
  requireRole(actor,'reviewer')
  if(!validUuid(id)||typeof action?.requestId!=='string'||!validUuid(action.requestId)||!['approve','request_changes'].includes(action.kind))
    throw new ReviewError('Invalid review decision.',400)
  let reason:string|null=null
  if(action.kind==='request_changes')try{reason=reviewReason(action.reason)}catch(error){throw new ReviewError((error as Error).message,400)}
  return transaction(async client=>{
    await client.query('select id from fa_campaigns where id=$1 for update',[actor.campaign])
    const row=await findRevision(id,actor,client)
    if(!row?.submitted_at)throw new ReviewError('No submitted revision was found.',404)
    if(row.submitted_by===actor.id)throw new ReviewError('A reviewer cannot decide on their own submission.',403)
    if(row.request_id===action.requestId&&row.actor===actor.id&&row.kind===action.kind&&row.reason===reason)return toRevision(row)
    if(row.kind)throw new ReviewError('A decision has already been recorded for this revision.',409,toRevision(row))
    if(action.kind==='approve')await ensureNoBlockers(client,actor.campaign,row.number)
    await client.query('insert into fa_revision_decisions(revision,request_id,actor,kind,reason) values($1,$2,$3,$4,$5)',[id,action.requestId,actor.id,action.kind,reason])
    return toRevision(await findRevision(id,actor,client))
  })
}
export async function getEvidence(id:string,placement:string,kind:string,actor:Actor){
  const row=await revision(id,actor)
  if(!row.evidence||!['before','applied'].includes(kind))return undefined
  return (await db().query('select jpeg from fa_evidence where revision=$1 and placement=$2 and kind=$3',[id,placement,kind])).rows[0]?.jpeg as Buffer|undefined
}

export async function artworkPart(id:string,part:number,actor:Actor){
  if(!Number.isInteger(part)||part<0||part>=Math.ceil(maxBytes/chunkBytes))return undefined
  if(!await getArtwork(id,actor))return undefined
  const row=(await db().query('select substring(bytes from $3 for $4) as chunk from fa_artwork where campaign=$1 and hash=$2',
    [actor.campaign,id,part*chunkBytes+1,chunkBytes])).rows[0]
  return row?.chunk?.length?row.chunk as Buffer:undefined
}


export async function launchPack(id:string,actor:Actor){
  const data=await revision(id,actor)
  if(data.status!=='Approved')throw new ReviewError('This revision needs its own approval before a launch pack can be downloaded.',409)
  try{
    const read=async()=>(await db().query('select bytes,filename as name,export_id as "exportId" from fa_launch_packs where revision=$1 and format=1',[id])).rows[0]
    const cached=await read()
    if(cached)return cached as Awaited<ReturnType<typeof createLaunchPack>>
    const generated=await createLaunchPack(data,actor.campaign,async digest=>(await db().query(
      'select bytes from fa_artwork where campaign=$1 and hash=$2',[actor.campaign,digest])).rows[0]?.bytes)
    const inserted=await db().query('insert into fa_launch_packs(revision,format,filename,export_id,bytes) values($1,1,$2,$3,$4) on conflict do nothing',
      [id,generated.name,generated.exportId,generated.bytes])
    return inserted.rowCount?generated:await read() as typeof generated
  }catch(error){
    throw new ReviewError('Launch pack could not be generated. '+(error as Error).message,422)
  }
}


export async function templates(actor:Actor){
  requireRole(actor,'marketer')
  return (await db().query('select name,version,settings from fa_templates where campaign=$1 order by name,version desc',[actor.campaign])).rows
}
export async function saveTemplate(actor:Actor,input:TemplateSettings){
  requireRole(actor,'marketer')
  let settings:TemplateSettings
  try{settings=cleanTemplate(input)}catch(error){throw new ReviewError((error as Error).message,400)}
  return transaction(async client=>{
    await client.query('select id from fa_campaigns where id=$1 for update',[actor.campaign])
    const prior=(await client.query('select version,settings from fa_templates where campaign=$1 and name=$2 order by version desc limit 1',
      [actor.campaign,settings.name])).rows[0]
    if(prior&&stable(prior.settings)===stable(settings))return {name:settings.name,version:prior.version,settings}
    const version=(prior?.version??0)+1
    await client.query('insert into fa_templates(campaign,name,version,settings) values($1,$2,$3,$4)',[actor.campaign,settings.name,version,settings])
    return {name:settings.name,version,settings}
  })
}
export async function createCampaign(actor:Actor,name:unknown,templateName:unknown,version:unknown){
  requireRole(actor,'marketer')
  if(typeof name!=='string'||!name.trim()||name.length>160||typeof templateName!=='string'||!Number.isSafeInteger(version))
    throw new ReviewError('Name the campaign and pick a saved template version.',400)
  return transaction(async client=>{
    const settings=(await client.query('select settings from fa_templates where campaign=$1 and name=$2 and version=$3',
      [actor.campaign,templateName,version])).rows[0]?.settings as TemplateSettings|undefined
    if(!settings)throw new ReviewError('Template version not found.',404)
    const id=randomUUID(),revisionId=randomUUID()
    const workspace:Campaign={name:name.trim(),template:settings,assets:[],placements:settings.placements.map(
      rule=>({rule:resolveRule(rule.id,rule.version)!,assetId:null,position:initial}))}
    await client.query('insert into fa_campaigns(id,name) values($1,$2)',[id,workspace.name])
    await client.query(`insert into fa_members(campaign,user_id,role,administrator)
      select $1,user_id,role,administrator or user_id=$3 from fa_members where campaign=$2`,[id,actor.campaign,actor.id])
    await client.query(`insert into fa_revisions(id,campaign,number,hash,workspace,audit,changes,edited_by,edited_at)
      values($1,$2,1,$3,$4,$5,$6,$7,now())`,
    [revisionId,id,hash(stable(workspace)),workspace,auditCampaign(workspace),JSON.stringify(['Campaign created from '+settings.name+'.']),actor.id])
    return {id}
  })
}
