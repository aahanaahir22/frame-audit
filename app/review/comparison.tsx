'use client'

import {useEffect,useState} from 'react'
import {compareRevisions} from '../../lib/review/diff'
import {getRevision} from '../../lib/review/client'
import type {DetailedRevision,Revision} from '../../lib/review/model'
import type {PlacementResult} from '../../lib/batch'
import {scoped} from '../../lib/review/scope'
import {Frame} from '../canvas'

function Snapshot({data,row}:{data:DetailedRevision,row?:PlacementResult}){
  const asset=data.workspace.assets.find(asset=>asset.id===row?.asset?.id)
  const artworkHash=asset?.src.match(/^\/api\/review\/artwork\/([a-f0-9]{64})$/)?.[1]
  return <div className="snapshot">
    <div className="stage-bar mono"><span>Revision {data.number} · {data.status}</span><span>{row?.verdict??'No placement'}</span></div>
    {asset&&row?.crop&&<div className="snapshot-art">
      <Frame asset={asset} rule={row.rule} crop={row.crop} marking={false}
        binding={{role:'img','aria-label':`Revision ${data.number} · ${row.rule.name} crop`}}/>
    </div>}
    {row&&<p>{asset?.name??'Unassigned'} · {row.rule.ratio} · Guide v{row.rule.version}</p>}
    {artworkHash&&<p><code title={artworkHash}>SHA-256 {artworkHash.slice(0,12)}…</code></p>}
    {data.evidence&&row?.crop&&<a href={scoped(`/api/review/revisions/${data.id}/${row.rule.id}/applied`)}>Open saved preview</a>}
  </div>
}

export function Comparison({current, history, local, startOpen=false}:{
  current:DetailedRevision, history:Revision[], local?:DetailedRevision[], startOpen?:boolean
}){
  const choices=history.filter(row=>row.id!==current.id).sort((a,b)=>b.number-a.number)
  const preferred=choices.find(row=>row.status==='Approved')??choices[0]
  const [open,setOpen]=useState(startOpen)
  const [selected,setSelected]=useState(preferred?.id??'')
  const [loaded,setLoaded]=useState<{revision?:DetailedRevision,error?:string,id:string}>()
  const choice=choices.find(row=>row.id===selected)??preferred
  const before=local?.find(revision=>revision.id===choice?.id)??(loaded?.id===choice?.id?loaded?.revision:undefined)
  const error=loaded?.id===choice?.id?loaded?.error:undefined

  useEffect(()=>{
    if(!open||!choice||local)return
    let live=true
    const id=choice.id
    getRevision(id).then(result=>{if(live)setLoaded({revision:result.revision,id})},
      error=>{if(live)setLoaded({error:(error as Error).message,id})})
    return ()=>{live=false}
  },[open,choice?.id,choice?.hash,local])

  return <section className="comparison" aria-label="Revision comparison">
    {choices.length===0?<p className="small-note">A second visible revision is needed for comparison.</p>:<>
      <button className="outline" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Hide revision comparison':'Compare revisions'}</button>
      {open&&<div className="comparison-body">
        <label>Compare revision {current.number} with <select value={choice?.id} onChange={event=>setSelected(event.target.value)}>
          {choices.map(row=><option key={row.id} value={row.id}>Revision {row.number} · {row.status}</option>)}
        </select></label>
        {error?<p role="alert">{error} Close and reopen the comparison to retry.</p>:before?
          <PlacementChanges key={before.id} before={before} after={current}/>:<p role="status">Loading saved revision…</p>}
      </div>}
    </>}
  </section>
}

function PlacementChanges({before,after}:{before:DetailedRevision,after:DetailedRevision}){
  const placements=compareRevisions(before,after)
  const [selected,setSelected]=useState(placements[0]?.id)
  const item=placements.find(row=>row.id===selected)??placements[0]
  const changed=placements.filter(row=>row.changes.length).length
  if(!item)return <p>No placement snapshots are available.</p>
  return <>
    <p>{changed? `${changed} of ${placements.length} placements changed.`:'No placement changes between these revisions.'}</p>
    <label>Inspect placement <select value={item.id} onChange={event=>setSelected(event.target.value)}>
      {placements.map(row=><option key={row.id} value={row.id}>{row.name} · {row.changes.length?'Changed':'Unchanged'}</option>)}
    </select></label>
    {item.changes.length>0&&<ul className="comparison-changes">{item.changes.map((change,index)=><li key={index}>{change}</li>)}</ul>}
    <div className="snapshot-grid"><Snapshot data={before} row={item.prior}/><Snapshot data={after} row={item.next}/></div>
  </>
}
