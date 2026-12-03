'use client'
import {Members} from './members'
import {scoped,workspacePath} from '../../lib/review/scope'
import Link from 'next/link'
import {useEffect,useState,useRef,type FormEvent} from 'react'
import {Frame} from '../canvas'
import {initial,pct} from '../../lib/audit'
import {auditCampaign,cropFor,explainRegion} from '../../lib/batch'
import {demo} from '../../lib/fixture'
import {getHistory,getPerson,getRevision,RequestError,reviewRequest,type WorkspaceChoice} from '../../lib/review/client'
import {changeSummary,people,reviewReason,type DetailedRevision,type Person,type Revision,type ReviewAction} from '../../lib/review/model'

function Clock({value}:{value:string}){
  return <time dateTime={value}>{new Date(value).toUTCString()}</time>
}
export function Evidence({data,simulated=false}:{data:DetailedRevision,simulated?:boolean}){
  const [active,setActive]=useState('vertical-story')
  const [mode,setMode]=useState<'before'|'applied'>('applied')
  const [marked,setMarked]=useState<string>()
  const row=data.audit.placements.find(r=>r.rule.id===active)??data.audit.placements[0]
  const asset=data.workspace.assets.find(a=>a.id===row.asset?.id)
  const original=asset?.id==='flagship'&&row.rule.id==='vertical-story'?{...initial,x:0}:initial
  const crop=asset?cropFor(asset,row.rule,mode==='before'?original:row.position):null
  return <div className="release-grid review-grid">
    <aside className="placement-list" aria-label="Revision placements"><h3>Placement evidence</h3>
      {data.audit.placements.map(item=><button key={item.rule.id} aria-pressed={row.rule.id===item.rule.id} onClick={()=>{setActive(item.rule.id);setMarked(undefined)}}>
        <span><strong>{item.rule.name}</strong><small>{item.rule.ratio} · v{item.rule.version}</small></span><span className={item.verdict==='Ready'?'pass':'flag'}>{item.verdict}</span>
      </button>)}
    </aside>
    <section className="workbench" aria-label="Revision artwork">
      <div className="stage-bar mono"><span>{row.rule.name}</span><span>{row.rule.verification} guide</span></div>
      <div className="frame-stage">{asset&&crop?<Frame asset={asset} rule={row.rule} crop={crop} selected={marked} conflicts={row.proof?.conflicts} marking={false}
        binding={{role:'img','aria-label':row.rule.name+' '+mode+' artwork with diagnostic guides'}}/>:<p>No artwork assigned.</p>}</div>
      <div className="control-bar">
        <button className="outline" aria-pressed={mode==='before'} onClick={()=>setMode('before')}>Original crop</button>
        <button className="outline" aria-pressed={mode==='applied'} onClick={()=>setMode('applied')}>Applied crop</button>
        {!simulated&&data.evidence&&<a className="outline" href={scoped('/api/review/revisions/'+data.id+'/'+row.rule.id+'/'+mode)} target="_blank" rel="noreferrer">Open saved preview</a>}
      </div>
    </section>
    <aside className="findings" aria-label="Revision diagnostics">
      <h3>Applied crop checks</h3><p className="diagnostic-reason">{row.reason}</p>
      {row.regions.map(item=><div className="region-item" key={item.region.id}>
        <button className="finding-row" aria-pressed={marked===item.region.id} onClick={()=>setMarked(item.region.id)}>
          <span className={item.pass?'pass':'flag'} aria-hidden="true">{item.pass?'✓':'!'}</span>
          <span>{item.region.name}<small>{item.region.required?'Required '+pct(item.threshold):'Optional'}</small></span><strong>{pct(item.visible)}</strong>
        </button>{marked===item.region.id&&<p className="region-detail">{explainRegion(item)}</p>}
      </div>)}
      <details className="rule-details"><summary>Pinned rule · v{row.rule.version}</summary>
        <p>{row.rule.verification} guide. {row.rule.note} Checked {row.rule.checked}.</p>
        {row.rule.sourceEvidence&&<p>{row.rule.sourceEvidence.overlayGeometry} {row.rule.sourceEvidence.preview} <a href={row.rule.sourceEvidence.creationGuideUrl} target="_blank" rel="noreferrer">Open official creation guide</a></p>}
        {row.rule.sourceUrl&&<p><a href={row.rule.sourceUrl} target="_blank" rel="noreferrer">Open official placement specification</a></p>}
      </details>
    </aside>
  </div>
}
function Detail({data,simulated=false,children}:{data:DetailedRevision,simulated?:boolean,children?:React.ReactNode}){
  return <article className="revision-detail">
    <div className="release-summary"><div><p className="mono">REVISION {data.number} {simulated?'· SIMULATED':''}</p>
      <span>{data.name}</span><strong className={data.status==='Approved'?'pass':''}>{data.status}</strong><span>{data.verdict} · {data.audit.summary.qualified}</span></div>
      <div className="revision-time">{data.editedAt&&<span>Edited by {data.editedBy?.name} · <Clock value={data.editedAt}/></span>}{data.submittedAt&&<span>Submitted by {data.submittedBy?.name} · <Clock value={data.submittedAt}/></span>}
        {data.decision&&<span>Reviewed by {data.decision.by.name} · <Clock value={data.decision.at}/></span>}</div>
    </div>
    {data.decision?.reason&&<p className="notice">Requested changes: {data.decision.reason}</p>}
    <ul className="change-list" aria-label="Revision changes">{data.changes.map(change=><li key={change}>{change}</li>)}</ul>
    {children}
    <Evidence data={data} simulated={simulated}/>
  </article>
}
function Demo(){
  const [first]=useState(()=>{
    const workspace=structuredClone(demo())
    const row=auditCampaign(workspace).placements.find(item=>item.rule.id==='vertical-story')!
    workspace.placements.find(item=>item.rule.id===row.rule.id)!.position=row.recommendation!.position
    workspace.placements.find(item=>item.rule.id==='wide-preroll')!.assetId='wide-redesign'
    const audit=auditCampaign(workspace)
    return {id:'demo-1',number:1,hash:'demo',status:'Draft',name:'NIGHT SIGNAL',verdict:audit.summary.verdict,
      createdAt:'2026-12-03T12:00:00.000Z',submittedAt:null,submittedBy:null,decision:null,changes:changeSummary(null,workspace),workspace,audit,evidence:false} satisfies DetailedRevision
  })
  const [history,setHistory]=useState<DetailedRevision[]>([first])
  const [active,setActive]=useState(1)
  const current=history.find(row=>row.number===active)!
  const update=(next:DetailedRevision)=>setHistory(items=>items.map(item=>item.id===next.id?next:item))
  return <>
    <p className="notice">Simulated walkthrough. The artwork, audit and evidence use the real crop engine. Decisions here are illustrative.</p>
    <nav className="audit-actions" aria-label="Demo revision history">{history.map(row=><button className="outline" key={row.id} aria-pressed={active===row.number}
      onClick={()=>setActive(row.number)}>Revision {row.number} · {row.status}</button>)}</nav>
    <Detail data={current} simulated>
      <div className="review-decision">
        {current.status==='Draft'&&<button className="primary" onClick={()=>update({...current,status:'In review',submittedAt:'2026-12-03T12:01:00.000Z',submittedBy:people.marketer})}>Submit simulated revision</button>}
        {current.status==='In review'&&<button className="primary" onClick={()=>update({...current,status:'Approved',decision:{kind:'approve',reason:null,by:people.reviewer,at:'2026-12-03T12:02:00.000Z'}})}>Approve as demo reviewer</button>}
        {current.number===1&&current.status==='Approved'&&history.length===1&&<button className="primary" onClick={()=>{
          const workspace=structuredClone(current.workspace)
          const asset=workspace.assets.find(item=>item.id==='wide-redesign')!
          asset.src='/night-signal-disclaimer.webp'
          const second:DetailedRevision={...current,id:'demo-2',number:2,hash:'demo-2',status:'Draft',workspace,audit:auditCampaign(workspace),
            createdAt:'2026-12-03T12:03:00.000Z',submittedAt:null,submittedBy:null,decision:null,changes:changeSummary(current.workspace,workspace)}
          setHistory([...history,second]);setActive(2)
        }}>Replace disclaimer artwork</button>}
      </div>
    </Detail>
  </>
}
export function ReviewWorkspace({requested,demoMode,openEditor}:{requested?:string,demoMode:boolean,openEditor:boolean}){
  const [person,setPerson]=useState<(Person&{administrator:boolean})|null>(null)
  const [workspaces,setWorkspaces]=useState<WorkspaceChoice[]>([])
  const [workspace,setWorkspace]=useState<WorkspaceChoice>()
  const [invitation,setInvitation]=useState('')
  const [email,setEmail]=useState('')
  const actionId=useRef<{key:string,id:string}|null>(null)
  const alert=useRef<HTMLParagraphElement>(null)
  const [history,setHistory]=useState<Revision[]>([])
  const [chosen,setChosen]=useState<string|undefined>(requested)
  const [detail,setDetail]=useState<DetailedRevision|null>(null)
  const [loading,setLoading]=useState(!demoMode)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [reason,setReason]=useState('')
  const [change,setChange]=useState(false)
  const [copied,setCopied]=useState(false)
  async function refresh(id?:string){
    const {revisions}=await getHistory()
    setHistory(revisions)
    const selected=id??revisions[0]?.id
    if(selected){setChosen(selected);setDetail((await getRevision(selected)).revision)}
    else{setChosen(undefined);setDetail(null)}
  }
  useEffect(()=>{
    if(demoMode)return
    getPerson().then(async({person,workspace,workspaces})=>{setPerson(person);setWorkspace(workspace);setWorkspaces(workspaces);if(person)await refresh(requested)})
      .catch(e=>setError(e.message)).finally(()=>setLoading(false))
  },[requested,demoMode])

  useEffect(()=>{
    const token=new URLSearchParams(location.hash.slice(1)).get('invite')
    if(token){setInvitation(token);window.history.replaceState(null,'',location.pathname+location.search)}
  },[])
  useEffect(()=>{if(error)alert.current?.focus()},[error])

  async function signIn(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const values=new FormData(event.currentTarget)
    setBusy(true);setError('')
    try{
      await reviewRequest('login',{member:values.get('member'),password:values.get('password')})
      const result=await getPerson()
      setPerson(result.person);setWorkspaces(result.workspaces);setWorkspace(result.workspace)
      if(openEditor&&result.person?.role==='marketer'){location.assign(scoped('/?edit=latest#audit'));return}
      if(result.person)await refresh(requested)
      else setError('Your account is signed in. Choose a workspace you belong to or accept an invitation.')
    }catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }
  async function decide(kind:ReviewAction['kind']){
    if(!detail)return
    setBusy(true);setError('')
    try{
      const message=kind==='request_changes'?reviewReason(reason):undefined
      const key=JSON.stringify([detail.id,kind,message])
      if(actionId.current?.key!==key)actionId.current={key,id:crypto.randomUUID()}
      await reviewRequest('revisions/'+detail.id+'/decision',{kind,reason:message,requestId:actionId.current.id})
      await refresh(detail.id);setChange(false);setReason('')
    }catch(e){
      setError((e as Error).message)
      if(e instanceof RequestError&&e.status===409)await refresh(detail.id)
    }finally{setBusy(false)}
  }
  return <main className="audit release review-page" id="top">
    <header className="audit-header"><div><p className="mono kicker"><span/> CREATIVE APPROVAL</p><h1>{demoMode?'NIGHT SIGNAL REVIEW':'CAMPAIGN REVIEW'}</h1></div>
      <div className="audit-actions">
        <Link className="outline" href="/">Open crop inspector</Link>
        <Link className="outline" href={demoMode?'/review':'/review?demo=1'}>{demoMode?'Shared review workspace':'Guided approval demo'}</Link>
        <Link className="outline" href="/review/evaluation">Evaluation results</Link>
        {person&&<button className="outline" onClick={async()=>{try{await reviewRequest('logout',{});setPerson(null);setDetail(null);setHistory([]);setError('')}catch(e){setError((e as Error).message)}}}>Sign out</button>}
      </div>
    </header>
    {demoMode?<Demo/>:loading?<p role="status">Loading review workspace…</p>:<>
      {error&&<p ref={alert} tabIndex={-1} className="notice" role="alert">{error}</p>}
      {workspaces.length>0&&<nav className="audit-actions" aria-label="Your workspaces">
        {workspaces.map(item=><Link className="outline" key={item.id} href={workspacePath('/review',item.id)}>{item.name}</Link>)}
      </nav>}
      {invitation&&<form className="review-login" onSubmit={async event=>{
        event.preventDefault()
        const values=new FormData(event.currentTarget)
        setBusy(true);setError('')
        try{
          const result=await reviewRequest<{workspace:string,email:string}>('invites/accept',
            {token:invitation,name:values.get('name'),password:values.get('password')})
          setInvitation('');setEmail(result.email)
          if(person){location.assign(workspacePath('/review',result.workspace));return}
          setError('Invitation accepted. Sign in with your workspace email and password.')
        }catch(error){setError((error as Error).message)}finally{setBusy(false)}
      }}>
        <h2>Accept workspace invitation</h2>
        <label>Full name<input name="name" autoComplete="name" maxLength={100}/></label>
        <label>Choose or enter your password<input name="password" type="password" minLength={12} maxLength={128}/></label>
        <button className="primary" disabled={busy}>Accept invitation</button>
      </form>}
      {!person?<form className="review-login" onSubmit={signIn}>
        <h2>{requested?'Sign in to view this revision':'Sign in to the campaign'}</h2>
        <label>Workspace email<input name="member" autoComplete="username" defaultValue={email} key={email} required maxLength={254}/></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required maxLength={200}/></label>
        <button className="primary" disabled={busy}>Sign in</button>
      </form>:<>
        <p className="review-identity">Signed in as <strong>{person.name}</strong>{person.role==='marketer'&&<> · <Link href={scoped('/?edit=latest#audit')}>Edit latest revision</Link></>}</p>
        {person.administrator&&workspace&&<Members workspace={workspace.id}/>}
        <nav className="review-history" aria-label="Campaign revision history">{history.map(row=><button className="outline" aria-pressed={row.id===chosen} key={row.id}
          onClick={async()=>{setError('');setReason('');setChange(false);setCopied(false);try{await refresh(row.id);window.history.replaceState(null,'',scoped('/review?revision='+row.id))}catch(e){setError((e as Error).message)}}}>
          Revision {row.number} · {row.status}{row.decision&&<small>{row.decision.by.name} · <Clock value={row.decision.at}/></small>}
        </button>)}</nav>
        {!detail?<p>There are no visible revisions yet.</p>:<Detail data={detail}>
          <div className="review-decision">
            {detail.status==='Approved'&&(['html','json'] as const).map(format=><a key={format} className="outline"
              href={scoped('/api/review/revisions/'+detail.id+'/receipt/'+format)}>Release receipt · {format.toUpperCase()}</a>)}
            {detail.submittedAt&&<button className="outline" onClick={async()=>{try{await navigator.clipboard.writeText(location.origin+scoped('/review?revision='+detail.id));setCopied(true)}catch{setError('Copy the revision URL from your address bar.')}}}>{copied?'Link copied':'Copy review link'}</button>}
            {person.role==='reviewer'&&detail.status==='In review'&&<>
              <button className="primary" disabled={busy} onClick={()=>void decide('approve')}>Approve revision</button>
              <button className="outline" aria-expanded={change} onClick={()=>setChange(!change)}>Request changes</button>
              {change&&<form onSubmit={e=>{e.preventDefault();void decide('request_changes')}}>
                <label>Reason for changes<textarea value={reason} onChange={e=>setReason(e.target.value)} required minLength={12} maxLength={1000}/></label>
                <button className="primary" disabled={busy}>Send change request</button>
              </form>}
            </>}
          </div>
        </Detail>}
      </>}
    </>}
  </main>
}
