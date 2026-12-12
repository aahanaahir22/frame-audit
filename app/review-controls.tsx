'use client'
import {scoped} from '../lib/review/scope'
import Link from 'next/link'
import {CampaignTemplates} from './campaign-templates'
import {useCallback,useEffect,useRef,useState} from 'react'
import type {Campaign} from '../lib/batch'
import {getHistory,getPerson,getRevision,putDraft,RequestError,reviewRequest,uploadWorkspace} from '../lib/review/client'
import type {Person,Revision} from '../lib/review/model'

export function ReviewControls({workspace,onLoad,onShared,canSubmit}:{
  workspace:Campaign,onLoad:(workspace:Campaign)=>void,onShared:(shared:boolean)=>void,canSubmit:boolean
}){
  const [person,setPerson]=useState<Person|null>(null)
  const [current,setCurrent]=useState<Revision|null>(null)
  const [connected,setConnected]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [saved,setSaved]=useState('')
  const [halt,setHalt]=useState(false)
  const [pending,setPending]=useState(false)
  const source=useRef(new Map<string,string>())
  const editing=useRef(false)
  const last=useRef<Campaign|null>(null)
  const base=useRef<Revision|null>(null)
  const task=useRef<Promise<Revision>|null>(null)
  const workspaceRef=useRef(workspace)
  workspaceRef.current=workspace
  const update=useCallback((next:Revision|null)=>{base.current=next;setCurrent(next)},[])
  const load=useCallback(async()=>{
    const {revisions}=await getHistory()
    const latest=revisions[0]
    if(latest){
      const {revision}=await getRevision(latest.id)
      editing.current=true;onShared(true);last.current=revision.workspace;onLoad(revision.workspace);update(revision)
    }
    setHalt(false);setPending(false);setError('');setSaved(latest?'Latest revision loaded.':'No shared revisions yet.')
  },[onLoad,onShared,update])

  useEffect(()=>{
    getPerson().then(async({person})=>{
      setPerson(person)
      if(person?.role==='marketer'){
        if(new URLSearchParams(location.search).get('edit')==='latest')await load()
        else update((await getHistory()).revisions[0]??null)
      }
    }).catch(e=>setError(e.message)).finally(()=>setConnected(true))
  },[load,update])

  const persist=useCallback(async(force=false)=>{
    if(task.current){
      await task.current
      if(!force||last.current===workspaceRef.current)return base.current
    }
    if(last.current===workspaceRef.current&&base.current)return base.current
    const snapshot=workspaceRef.current
    setBusy(true);setError('');setSaved('')
    const operation=(async()=>{
      const normalized=await uploadWorkspace(snapshot,source.current)
      const {revision}=await putDraft({workspace:normalized,base:base.current?{id:base.current.id,hash:base.current.hash}:undefined})
      last.current=snapshot;update(revision)
      editing.current=true;onShared(true);setSaved('Revision '+revision.number+' saved.')
      return revision
    })()
    task.current=operation
    try{return await operation}
    catch(e){setError((e as Error).message);if(e instanceof RequestError&&e.status===409)setHalt(true);throw e}
    finally{task.current=null;setBusy(false);setPending(last.current!==workspaceRef.current)}
  },[onShared,update])
  useEffect(()=>{
    if(!editing.current||halt||person?.role!=='marketer'||workspace===last.current)return
    if(!pending)setPending(true)
    const timer=setTimeout(()=>{void persist().catch(()=>{})},700)
    return ()=>clearTimeout(timer)
  },[workspace,person,halt,persist,pending])

  if(!connected)return <div className="review-actions"><Link className="outline" href="/review">Review workspace</Link></div>
  if(person?.role!=='marketer')return <div className="review-actions">
    <Link className="outline" href={scoped(person?'/review':'/review?editor=1')}>{person?'Open your review queue':'Team sign-in to submit'}</Link>
    <Link className="outline" href="/review?demo=1">Try sample review</Link>
    {error&&<p role="status">{error}</p>}
  </div>
  return <><section className="review-actions" aria-label="Campaign review actions">
    <div><strong>{current?'Revision '+current.number+' · '+current.status:'Shared review workspace'}</strong><br/><small>{pending?'Changes pending':saved||'Save the current audit as a shared draft.'}</small></div>
    <button className="outline" disabled={busy} onClick={()=>void load().catch(e=>setError(e.message))}>Load latest revision</button>
    <button className="outline" disabled={busy||halt} onClick={()=>void persist(true).catch(()=>{})}>Save draft</button>
    <button className="primary" disabled={busy||!canSubmit||halt} onClick={async()=>{
      try{
        const draft=await persist(true)
        if(!draft)return
        setBusy(true)
        const response=await reviewRequest<{revision:Revision}>('revisions/'+draft.id+'/submit',{hash:draft.hash})
        update(response.revision);setSaved('Submitted for review.')
      }catch(e){setError((e as Error).message)}
      finally{setBusy(false)}
    }}>Submit for review</button>
    <Link className="outline" href={scoped(current?'/review?revision='+current.id:'/review')}>{current?'Open revision':'Review history'}</Link>
    {error&&<p role="alert">{error}</p>}
  </section><CampaignTemplates campaign={workspace} onApply={onLoad}/></>
}
