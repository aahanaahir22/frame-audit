'use client'
import {scoped} from '../lib/review/scope'
import {animate,LayoutGroup,motion,useReducedMotion} from 'motion/react'
import {useCallback,useEffect,useMemo,useRef,useState,type KeyboardEvent,type PointerEvent} from 'react'
import {Hero} from './hero'
import {BatchMatrix} from './batch-matrix'
import {ReviewControls} from './review-controls'
import Link from 'next/link'
import {Frame} from './canvas'
import {drawRegion,initial,limit,pct,projectGuide,type Position,type Rect} from '../lib/audit'
import {auditCampaign,cropFor,explainRegion,pan,regionTypes,ruleRegistry,rules,sourcedRules,sourceBox,validate,type Asset,type Campaign,type Mark,type PlacementResult,type RegionType,type Verdict} from '../lib/batch'
import {batchDemo,demo,redesign} from '../lib/fixture'
import {loadAudit,readLocalImage,saveAudit,saveDemoReview} from '../lib/storage'
import {exportAudit} from '../lib/export'

type Gesture={kind:'pan'|'draw'|'resize',left:number,top:number,width:number,height:number,x:number,y:number,
  position:Position,next:Position,mark?:Mark,box?:Rect}
const statusClass=(verdict:Verdict)=>verdict==='Ready'?'pass':verdict==='Blocked'?'flag':verdict==='Needs edit'?'needs':'review'
const statusText=(row:PlacementResult)=>row.verdict==='Ready'?`Ready under ${row.rule.verification.toLowerCase()} guide`:row.verdict
const same=(a:Position,b:Position)=>a.x===b.x&&a.y===b.y&&a.zoom===b.zoom
const uid=()=>Array.from(crypto.getRandomValues(new Uint32Array(3)),n=>n.toString(16)).join('-')

function ProofMap({asset,row}:{asset:Asset,row:PlacementResult}){
  if(!row.proof||!row.crop)return null
  const {proof}=row
  const box=projectGuide(row.rule.safe,cropFor(asset,row.rule,{...row.position,zoom:row.rule.zoom[0]}))
  const regions=asset.regions.filter(region=>proof.conflicts.includes(region.id))
  const boxes=regions.map(region=>sourceBox(region,asset))
  const vertical=proof.axis==='height'
  const start=Math.min(...boxes.map(region=>vertical?region.y:region.x))
  const edge=(from:number,to:number,inset:number)=>vertical
    ? {x1:asset.w*inset,x2:asset.w*inset,y1:from,y2:to}
    : {y1:asset.h*inset,y2:asset.h*inset,x1:from,x2:to}
  const safeStart=vertical?box.y:box.x
  return <figure className="proof-map">
    <svg viewBox={`0 0 ${asset.w} ${asset.h}`} role="img" aria-label="Source image showing the conflicting regions and the largest usable safe area">
      <image href={asset.src.startsWith('/api/review/')?scoped(asset.src):asset.src} width={asset.w} height={asset.h} preserveAspectRatio="none" opacity=".68"/>
      <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="#bafcff26" stroke="#bbfcff" strokeDasharray="6 4" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>
      {regions.map((r,index)=>{
        const b=boxes[index]
        return <rect key={r.id} x={b.x} y={b.y} width={b.w} height={b.h} fill="#ffacc844" stroke="#ffacc8" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
      })}
      <line {...edge(safeStart,safeStart+proof.available,.06)} stroke="#bbfcff" strokeWidth="3" vectorEffect="non-scaling-stroke"/>
      <line {...edge(start,start+proof.span,.94)} stroke="#ffacc8" strokeWidth="3" vectorEffect="non-scaling-stroke"/>
    </svg>
    <figcaption><span className="pass">{Number(proof.available.toFixed(1))} px usable {proof.axis}</span><span className="flag">{Number(proof.span.toFixed(1))} px required span</span></figcaption>
  </figure>
}

export function Studio(){
  const [campaign,setCampaign]=useState(demo)
  const [shared,setShared]=useState(false)
  const [demoActive,setDemoActive]=useState(false)
  const [workspaceVisible,setWorkspaceVisible]=useState(false)
  const [showTools,setShowTools]=useState(false)
  const guided=demoActive&&!showTools
  const loadShared=useCallback((value:Campaign)=>{setDemoActive(false);setWorkspaceVisible(true);setCampaign(value);setActive(value.placements[0].rule.id);setRegion(undefined);if(!value.assets.length)setBatchOpen(true)},[])
  const [active,setActive]=useState('vertical-story')
  const [region,setRegion]=useState<string>()
  const [marking,setMarking]=useState(false)
  const [preview,setPreview]=useState<number|null>(null)
  const [variantPreview,setVariantPreview]=useState(false)
  const [overlays,setOverlays]=useState({safe:true,masks:true,regions:true})
  const [positionPreview,setPositionPreview]=useState<Position|null>(null)
  const [draft,setDraft]=useState<Rect|null>(null)
  const [busy,setBusy]=useState(false)
  const [batchOpen,setBatchOpen]=useState(false)
  const [batchFiles,setBatchFiles]=useState<{name:string,message:string}[]>([])
  const batchPicker=useRef<HTMLInputElement>(null)
  const decoding=useRef(false)
  const [notice,setNotice]=useState('')
  const [ready,setReady]=useState(false)
  const [previous,setPrevious]=useState<Position|null>(null)
  const enteredWorkspace=useRef(false)
  const uploadMode=useRef<'new'|'variant'|'replace'>('new')
  const gesture=useRef<Gesture|null>(null)
  const file=useRef<HTMLInputElement>(null)
  const section=useRef<HTMLElement>(null)
  const name=useRef<HTMLInputElement>(null)
  const reduced=useReducedMotion()

  useEffect(()=>{
    let mounted=true
    const query=new URLSearchParams(location.search)
    if(query.get('demo')==='1'){
      setDemoActive(true);setReady(true);openWorkspace();return
    }
    if(location.hash==='#audit'||query.get('edit')==='latest')setWorkspaceVisible(true)
    loadAudit().then(saved=>{
      if(!mounted||enteredWorkspace.current||!saved||new URLSearchParams(location.search).get('edit')==='latest')return
      validate(saved)
      setCampaign(saved)
      if(saved.assets.some(asset=>asset.src.startsWith('data:image/'))||saved.assets.length===3)setWorkspaceVisible(true)
      if(!saved.placements.some(p=>p.rule.id==='vertical-story'))setActive(saved.placements[0].rule.id)
    }).catch(()=>{if(mounted)setNotice('The saved workspace could not be loaded. Start a demo or upload a creative.')})
      .finally(()=>{if(mounted)setReady(true)})
    return ()=>{mounted=false}
  },[])
  useEffect(()=>{
    if(ready&&!shared&&!demoActive)void saveAudit(campaign).catch(()=>setNotice('The browser could not save this workspace. Export a report to keep its results.'))
  },[campaign,ready,shared,demoActive])
  const batch=useMemo(()=>auditCampaign(campaign),[campaign])
  const row=batch.placements.find(row=>row.rule.id===active)??batch.placements[0]
  const assignment=campaign.placements.find(p=>p.rule.id===row.rule.id)!
  const asset=campaign.assets.find(a=>a.id===assignment.assetId)
  const rule=row.rule
  const selected=asset?.regions.find(r=>r.id===region)
  const compare=preview!==null&&row.recommendation
  const offered=row.regions.find(entry=>entry.region.id==='offer')
  const suggestedOffer=compare&&compare.regions.find(entry=>entry.region.id==='offer')
  const target=assignment.position
  const displayed=positionPreview??target
  const crop=asset?cropFor(asset,rule,displayed):null
  const wideVariant=rule.id==='wide-preroll'&&asset?.id==='flagship'&&campaign.assets.find(item=>item.id===redesign.id)
  const storyReady=batch.placements.some(item=>item.rule.id==='vertical-story'&&item.verdict==='Ready')
  const wideReady=batch.placements.some(item=>item.rule.id==='wide-preroll'&&item.verdict==='Ready')
  const guideStep=!storyReady?0:!wideReady?1:2
  const previousCrop=useRef<{rule:string,asset:string,crop:Rect}|null>(null)
  const [transitionCrop,setTransitionCrop]=useState<Rect|null>(null)
  const [repairCount,setRepairCount]=useState(0)
  useEffect(()=>{
    const next=asset?cropFor(asset,rule,target):null
    const from=previousCrop.current
    if(!next||!asset){previousCrop.current=null;setTransitionCrop(null);return}
    previousCrop.current={rule:rule.id,asset:asset.src,crop:next}
    if(reduced||!from||from.asset!==asset.src||from.rule===rule.id){
      setTransitionCrop(null);return
    }
    setTransitionCrop(from.crop)
    const animation=animate(0,1,{duration:.25,ease:[.23,.82,.21,1],onUpdate(t){
      const lerp=(a:number,b:number)=>a+(b-a)*t
      const shown={x:lerp(from.crop.x,next.x),y:lerp(from.crop.y,next.y),w:lerp(from.crop.w,next.w),h:lerp(from.crop.h,next.h)}
      previousCrop.current={rule:rule.id,asset:asset.src,crop:shown}
      setTransitionCrop(shown)
    },onComplete(){setTransitionCrop(null)}})
    return ()=>animation.stop()
  },[asset,rule,target,reduced])
  function focus(){
    section.current?.scrollIntoView({behavior:reduced?'instant':'smooth',block:'start'})
    section.current?.focus({preventScroll:true})
  }
  function openWorkspace(){
    setWorkspaceVisible(true)
    requestAnimationFrame(focus)
  }
  function clearPreview(){
    setPreview(null);setVariantPreview(false);setPositionPreview(null);setDraft(null)
  }
  function select(id:string){
    gesture.current=null;setRepairCount(0);setTransitionCrop(null);clearPreview();setActive(id);setRegion(undefined);setMarking(false);setPrevious(null);setNotice('')
  }
  function launchDemo(){
    enteredWorkspace.current=true
    setDemoActive(!shared&&!new URLSearchParams(location.search).has('edit'));setShowTools(false);setCampaign(demo());select('vertical-story');openWorkspace()
  }
  function openUpload(mode:'new'|'variant'){
    uploadMode.current=mode;file.current?.click()
  }
  async function uploadBatch(files:FileList|null){
    if(!files?.length||decoding.current||busy)return
    decoding.current=true
    setBusy(true)
    const starting=demoActive||!workspaceVisible
    const assets=starting?[]:campaign.assets
    const accepted:Asset[]=[]
    const total=files.length
    const chosen=Array.from(files).slice(0,24)
    setBatchFiles(chosen.map(file=>({name:file.name,message:'Queued'})))
    try{
      for(const [index,image] of chosen.entries()){
        function result(message:string){
          setBatchFiles(rows=>rows.map((row,i)=>i===index?{...row,message}:row))
        }
        result('Checking image')
        try{
          const candidate=await readLocalImage(image)
          const existing=[...assets,...accepted]
          const fingerprint=existing.some(item=>item.src.startsWith('/api/review/artwork/'))?
            Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await image.arrayBuffer())),byte=>byte.toString(16).padStart(2,'0')).join(''):null
          if(existing.some(item=>item.src===candidate.src||item.src==='/api/review/artwork/'+fingerprint)){
            result('Duplicate file skipped')
          }else if(assets.length+accepted.length>=12){
            result('Campaign limit reached')
          }else{
            accepted.push(candidate)
            result('Added')
          }
        }catch(error){result((error as Error).message)}
      }
      if(accepted.length){
        enteredWorkspace.current=true
        setDemoActive(false)
        setCampaign(old=>starting?{name:'Untitled campaign',assets:accepted,
          placements:rules.map(rule=>({rule,assetId:null,position:initial}))}:
          {...old,assets:[...old.assets,...accepted]})
        openWorkspace()
      }
      setNotice(chosen.length<total?'Select up to 24 files per import. A campaign can hold 12 variants.':'')
    }finally{
      decoding.current=false
      setBusy(false)
    }
  }
  async function upload(image:File){
    if(uploadMode.current==='variant'&&campaign.assets.length>=12){setNotice('A campaign can hold up to 12 creative variants.');return}
    setBusy(true);setNotice('')
    try{
      const variant=await readLocalImage(image)
      if(uploadMode.current==='new'){
        enteredWorkspace.current=true
        setDemoActive(false)
        setCampaign(old=>old.template?{...old,assets:[variant],placements:old.placements.map(item=>({...item,assetId:variant.id,position:initial}))}:
          {name:variant.name,assets:[variant],placements:rules.map(rule=>({rule,assetId:variant.id,position:initial}))})
        select('square-feed')
      }else if(uploadMode.current==='replace'&&asset){
        setCampaign(old=>({...old,assets:old.assets.map(item=>item.id===asset.id?{...variant,id:item.id,regions:item.regions}:item)}))
        clearPreview();setNotice('Artwork replaced. Review the existing marked regions.')
      }else{
        setCampaign(old=>({...old,assets:[...old.assets,variant],placements:old.placements.map(p=>
          p.rule.id===active?{...p,assetId:variant.id,position:initial}:p)}))
        clearPreview();setRegion(undefined);setPrevious(null)
      }
      setMarking(true);openWorkspace()
    }catch(error){setNotice((error as Error).message);openWorkspace()}
    finally{setBusy(false)}
  }
  function pinRule(key:string){
    const next=ruleRegistry.find(entry=>entry.id+'@'+entry.version===key)
    if(!next||campaign.placements.some(p=>p.rule.id===next.id&&p.rule.id!==rule.id))return
    clearPreview();setActive(next.id)
    setCampaign(old=>({...old,placements:old.placements.map(p=>p.rule.id===rule.id?{...p,rule:next,position:next.id===rule.id?p.position:initial}:p)}))
  }
  function replaceArtwork(){
    if(!asset)return
    uploadMode.current='replace';file.current?.click()
  }
  function assign(assetId:string|null){

    clearPreview();setRegion(undefined);setMarking(false);setPrevious(null)
    setCampaign(old=>({...old,placements:old.placements.map(p=>p.rule.id===rule.id?{...p,assetId,position:initial}:p)}))
  }
  function commit(position:Position,saveUndo=true){
    if(same(position,assignment.position)){clearPreview();return}
    if(compare){
      setRepairCount(count=>count+1)
      requestAnimationFrame(()=>document.getElementById(demoActive?'guide-next':'artwork-editor')?.focus())
    }
    if(saveUndo)setPrevious(assignment.position)
    clearPreview()
    setCampaign(old=>({...old,placements:old.placements.map(p=>p.rule.id===rule.id?{...p,position}:p)}))
  }
  function updateRegions(regions:Mark[]){
    if(!asset)return
    setCampaign(old=>({...old,assets:old.assets.map(a=>a.id===asset.id?{...a,regions}:a)}))
  }
  function addRegion(box:Rect){
    if(!asset||asset.regions.length>=24){setNotice('Use up to 24 regions per creative.');return}
    const item={...box,id:uid(),name:`Region ${asset.regions.length+1}`,type:'Offer' as const,required:true}
    setRegion(item.id);updateRegions([...asset.regions,item])
    window.requestAnimationFrame(()=>name.current?.focus())
  }
  function editSelected(fields:Partial<Mark>){
    if(!asset||!selected)return
    updateRegions(asset.regions.map(r=>r.id===selected.id?{...r,...fields}:r))
  }
  function key(event:KeyboardEvent<SVGSVGElement>){
    if(!asset||marking||compare||variantPreview)return
    const nudge=event.shiftKey?32:8
    const movements:Record<string,[number,number]>={ArrowLeft:[-nudge,0],ArrowRight:[nudge,0],ArrowUp:[0,-nudge],ArrowDown:[0,nudge]}
    const vector=movements[event.key]
    if(vector){event.preventDefault();commit(pan(asset,rule,assignment.position,...vector))}
    if(event.key==='+'||event.key==='='||event.key==='-'){
      event.preventDefault()
      commit({...assignment.position,zoom:limit(assignment.position.zoom+(event.key==='-'?-.05:.05),...rule.zoom)})
    }
  }
  function down(event:PointerEvent<SVGSVGElement>){
    if(!asset||!event.isPrimary||event.button!==0||compare||variantPreview)return
    const b=event.currentTarget.getBoundingClientRect()
    const resize=marking&&selected&&(event.target as Element).closest('[data-resize]')
    gesture.current={kind:resize?'resize':marking?'draw':'pan',left:b.left,top:b.top,width:b.width,height:b.height,
      x:event.clientX-b.left,y:event.clientY-b.top,position:assignment.position,next:assignment.position,mark:resize?selected:undefined}
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function move(event:PointerEvent<SVGSVGElement>){
    const g=gesture.current
    if(!g||!asset||!event.isPrimary)return
    const x=event.clientX-g.left,y=event.clientY-g.top
    if(g.kind==='pan'){
      const from=cropFor(asset,rule,g.position)
      g.next=pan(asset,rule,g.position,(x-g.x)/g.width*from.w,(y-g.y)/g.height*from.h)
      setPositionPreview(g.next);return
    }
    if(Math.hypot(x-g.x,y-g.y)<3)return
    if(g.kind==='resize'&&g.mark){
      const {x:originX,y:originY,w,h}=g.mark
      g.box={x:originX,y:originY,w:limit(w+(x-g.x)/g.width,.005,1-originX),h:limit(h+(y-g.y)/g.height,.005,1-originY)}
    }else{
      g.box=drawRegion({x:limit(g.x/g.width),y:limit(g.y/g.height)},{x:limit(x/g.width),y:limit(y/g.height)})
    }
    setDraft(g.box)
  }
  function up(cancel=false){
    const g=gesture.current
    gesture.current=null
    if(!g)return
    setDraft(null)
    if(cancel){setPositionPreview(null);return}
    if(g.kind==='pan'){commit(g.next);return}
    if(!g.box||g.box.w<.005||g.box.h<.005)return
    if(g.kind==='resize')editSelected(g.box)
    else addRegion(g.box)
  }

  return <main className="public-studio">
    <Hero onSample={launchDemo} onUpload={()=>{
      if(!workspaceVisible||demoActive){
        enteredWorkspace.current=true
        setCampaign({name:'Untitled campaign',assets:[],placements:rules.map(rule=>({rule,assetId:null,position:initial}))})
        setDemoActive(false)
        select('square-feed')
      }
      setBatchOpen(true)
      openWorkspace()
    }}/>
    <input ref={file} type="file" aria-label="Creative image file" accept="image/png,image/jpeg,image/webp" className="visually-hidden" tabIndex={-1}
      onChange={e=>{const image=e.target.files?.[0];e.target.value='';if(image)void upload(image)}}/>
    <input ref={batchPicker} type="file" multiple accept="image/png,image/jpeg,image/webp" aria-label="Batch creative files"
      className="visually-hidden" tabIndex={-1} onChange={event=>{
        void uploadBatch(event.target.files)
        event.target.value=''
      }}/>
    {workspaceVisible&&<section className={`audit release ${guided?'guided-studio':''}`} id="audit" ref={section} tabIndex={-1} aria-labelledby="release-heading">
      <header className="audit-header">
        <div><h2 id="release-heading">{campaign.name}</h2>{guided&&<p className="guided-caption">Sample campaign · Simulated placement guides</p>}</div>
        {demoActive&&<button className="text-button" aria-expanded={showTools} aria-controls="inspector-tools" onClick={()=>setShowTools(!showTools)}>
          {showTools?'Back to guided view':'Show all placements and tools'}
        </button>}
        {!guided&&<div className="audit-actions">
          <button className="outline" aria-expanded={batchOpen} aria-controls="batch-audit" onClick={()=>setBatchOpen(!batchOpen)}>Multi-asset audit</button>
          <button className="outline" disabled={busy} onClick={()=>openUpload('variant')}>Upload variant</button>
          <button className="outline" disabled={busy} onClick={async()=>{
            setBusy(true);setNotice('')
            try{await exportAudit(campaign,batch);setNotice('Campaign report exported with embedded JSON.')}
            catch(error){setNotice((error as Error).message)}
            finally{setBusy(false)}
          }}>Export campaign report</button>
        </div>}
      </header>
      {!guided&&batchOpen&&<section id="batch-audit" className="batch-audit" aria-labelledby="batch-title">
        <h3 id="batch-title">Multi-asset audit</h3>
        {campaign.template&&<p><strong>{campaign.template.name}</strong> · {campaign.template.instructions||'Confirm each required region before submitting.'}</p>}
        <label>Campaign name <input maxLength={160} value={campaign.name==='Untitled campaign'?'':campaign.name}
          placeholder="Untitled campaign" onChange={event=>setCampaign(old=>({...old,name:event.target.value.trim()?event.target.value:'Untitled campaign'}))}/></label>
        <div className="batch-drop" onDragOver={event=>event.preventDefault()} onDrop={event=>{
          event.preventDefault();void uploadBatch(event.dataTransfer.files)
        }}>
          <button className="outline" disabled={busy} onClick={()=>batchPicker.current?.click()}>Add campaign images</button>
          {!campaign.assets.length&&<><button className="text-button" disabled={busy} onClick={()=>openUpload('new')}>Check one image</button>
            {!shared&&<button className="text-button" disabled={busy} onClick={()=>{setCampaign(batchDemo());select('vertical-story')}}>Load three sample creatives</button>}</>}
          <p>Or drop PNG, JPEG, or WebP files here. Up to 12 creatives per campaign.</p>
        </div>
        {batchFiles.length>0&&<ul aria-label="Upload results" aria-live="polite">
          {batchFiles.map((item,index)=><li key={index}><strong>{item.name}</strong> · {item.message}</li>)}
        </ul>}
        <details className="rule-details">
          <summary>Choose placements ({campaign.placements.length})</summary>
          {[...rules,...sourcedRules].map(guide=>{
            const included=campaign.placements.some(item=>item.rule.id===guide.id)
            return <label className="batch-placement" key={guide.id}><input type="checkbox" checked={included}
              disabled={included?campaign.placements.length===1:campaign.placements.length===6}
              onChange={()=>setCampaign(old=>({...old,placements:included?old.placements.filter(item=>item.rule.id!==guide.id):
                [...old.placements,{rule:guide,assetId:null,position:initial}]}))}/> {guide.name}</label>
          })}
        </details>
        {batch.placements.some(item=>item.verdict!=='Ready')&&<button className="text-button" onClick={()=>{
          const unresolved=batch.placements.find(item=>item.verdict!=='Ready')!
          select(unresolved.rule.id)
          requestAnimationFrame(()=>document.getElementById('inspector-tools')?.focus())
        }}>Go to next placement that needs attention</button>}
        <BatchMatrix campaign={campaign} audit={batch} open={(placement,assetId)=>{
          select(placement)
          if(assetId&&campaign.placements.find(item=>item.rule.id===placement)?.assetId!==assetId){
            setCampaign(old=>({...old,placements:old.placements.map(item=>item.rule.id===placement?
              {...item,assetId,position:initial}:item)}))
          }
          requestAnimationFrame(()=>document.getElementById('inspector-tools')?.focus())
        }}/>
      </section>}
      {demoActive&&<section className="sample-guide" aria-labelledby="sample-guide-title">
        <div>
          <p className="mono">Step {guideStep+1} of 3</p>
          <h3 id="sample-guide-title">{['Bring the offer back','Make the wide ad fit','Review the repaired campaign'][guideStep]}</h3>
          <ol aria-label="Sample steps">
            {['Fix the Story crop','Fit the wide ad','Review the result'].map((label,index)=><li key={label}
              aria-current={index===guideStep?'step':undefined}>
              <span aria-hidden="true">{index<guideStep?'✓':index+1}</span>{label}
            </li>)}
          </ol>
        </div>
        <div className="guide-next" id="guide-next" tabIndex={-1}>
          <p role="status">{guideStep===0?'The vertical Story cuts off part of the offer and hides the disclaimer. Compare it with a crop that keeps both visible.':
            guideStep===1?'The wide frame can’t fit the offer and disclaimer together. Try the alternate artwork designed for this shape.':
            batch.summary.verdict==='Ready for review'?'All six formats passed the sample checks. See what happens when a reviewer approves this version.':
            'Another format still needs attention. Open a flagged format below to see what changed.'}</p>
          {guideStep===0&&batch.placements.some(item=>item.rule.id==='vertical-story'&&item.recommendation)&&<button className="primary" onClick={()=>{
            if(rule.id!=='vertical-story')select('vertical-story')
            setMarking(false);setPreview(50)
            document.getElementById('artwork-editor')?.focus()
          }}>Compare the Story fix</button>}
          {guideStep===1&&batch.placements.some(item=>item.rule.id==='wide-preroll'&&item.asset?.id==='flagship')&&campaign.assets.some(item=>item.id===redesign.id)&&<button className="primary" onClick={()=>{
            if(rule.id!=='wide-preroll')select('wide-preroll')
            setMarking(false);setVariantPreview(true)
            document.getElementById('artwork-editor')?.focus()
          }}>Preview the wide fix</button>}
          {guideStep===2&&batch.summary.verdict==='Ready for review'&&<button className="primary" onClick={async()=>{
            try {await saveDemoReview(campaign);location.assign('/review?demo=1&from=inspector')}
            catch {setNotice('The browser could not transfer this demo. Try again or open guided review from the footer.')}
          }}>Continue to simulated review <span aria-hidden="true">↗</span></button>}
        </div>
      </section>}
      {!demoActive&&<ReviewControls workspace={campaign} onLoad={loadShared} onShared={setShared} canSubmit={batch.summary.verdict==='Ready for review'}/>}
      <div className="release-summary">
        <div><p className="mono">CAMPAIGN STATUS</p><strong className={batch.summary.verdict==='Ready for review'?'pass':'flag'} role="status">{batch.summary.verdict}</strong><span>{batch.summary.qualified}</span></div>
        <ul aria-label="Placement counts">{(Object.entries(batch.summary.counts) as [Verdict,number][]).map(([status,n])=>
          <li className={statusClass(status)} key={status}><strong>{n}</strong> {status}</li>)}</ul>
      </div>
      {notice&&<p className="notice" role="status">{notice}</p>}
      <div className="release-grid" id="inspector-tools" tabIndex={-1} hidden={guided&&batch.summary.verdict==='Ready for review'}>
        <aside className="placement-list" aria-label="Placements" hidden={guided}><h3>Placements</h3>
          <label className="mobile-placement">Placement <select aria-label="Placement" value={rule.id} onChange={e=>select(e.target.value)}>
            {batch.placements.map(item=><option key={item.rule.id} value={item.rule.id}>{item.rule.name} · {item.verdict}</option>)}
          </select></label>
          <LayoutGroup id="inspector">{batch.placements.map(item=><button key={item.rule.id} aria-pressed={item.rule.id===rule.id} onClick={()=>select(item.rule.id)}>
            {item.rule.id===rule.id&&<motion.i aria-hidden="true" className="active-placement" layoutId={reduced?undefined:'selected'}
              transition={{duration:.24}}/>}
            <span><strong>{item.rule.name}</strong><small>{item.rule.ratio} · v{item.rule.version}</small></span>
            <span className={statusClass(item.verdict)}>{item.verdict}</span>
          </button>)}</LayoutGroup>
        </aside>
        <section className="workbench" id="artwork-editor" tabIndex={-1} aria-label="Artwork workspace">
          <div className="stage-bar mono"><span>{marking?'SOURCE REGION EDITOR':rule.name.toUpperCase()}</span><span className={statusClass(row.verdict)}>{statusText(row)}</span></div>
          <div className="asset-line" hidden={guided}>
            <label>Assigned creative <select aria-label="Assigned creative" value={assignment.assetId??''} onChange={e=>assign(e.target.value||null)}>
              <option value="">Unassigned</option>{campaign.assets.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
            </select></label>
            {asset&&<><span>{asset.w} × {asset.h} px</span><button className="outline" onClick={replaceArtwork}>Replace artwork</button></>}
          </div>
          <div className="frame-stage">
            {repairCount>0&&<span className="repair-confirmation" key={repairCount} aria-hidden="true"/>}
            {asset&&crop?compare?<div className="crop-split" style={{'--split':`${preview}%`,'--frame-width':`${crop.w/crop.h*450}px`} as React.CSSProperties}>
              <Frame asset={asset} rule={rule} crop={cropFor(asset,rule,target)} selected={region} marking={false} overlays={overlays}
                binding={{role:'img','aria-label':'Original crop'}}/>
              <div className="split-suggestion"><Frame asset={asset} rule={rule} crop={cropFor(asset,rule,compare.position)} selected={region} marking={false} overlays={overlays}
                binding={{role:'img','aria-label':'Suggested crop'}}/></div>
              {preview!==0&&preview!==100&&<i className="split-divider" aria-hidden="true"/>}
            </div>:variantPreview&&wideVariant?<Frame asset={wideVariant} rule={rule} crop={cropFor(wideVariant,rule,initial)}
              marking={false} overlays={overlays} binding={{role:'img','aria-label':'Alternate wide artwork preview'}}/>
            :<motion.div className="stage-frame" key={asset.id+asset.src.slice(-32)} initial={reduced?false:{opacity:.65}} animate={{opacity:1}} transition={{duration:.22}}>
              <Frame asset={asset} rule={rule} crop={marking||positionPreview?crop:transitionCrop??crop} selected={region} conflicts={row.proof?.conflicts}
                draft={draft} marking={marking} overlays={overlays}
                binding={{role:'group',tabIndex:0,'aria-label':marking?'Source canvas. Draw a region or drag its resize handle.':'Crop canvas. Arrow keys pan and plus or minus zoom.',
                  onKeyDown:key,onPointerDown:down,onPointerMove:move,onPointerUp:()=>up(),onPointerCancel:()=>up(true),onLostPointerCapture:()=>up(true)}}/>
            </motion.div>:<p className="empty">Assign a creative to show its crop.</p>}
          </div>
          {demoActive&&offered&&suggestedOffer&&<p className="frame-note">Offer visible · <strong>{pct(offered.visible)} → {pct(suggestedOffer.visible)}</strong></p>}
          {demoActive&&row.proof&&<p className="frame-note">Required span · <strong>{row.proof.span} px</strong>. Available · <strong>{Number(row.proof.available.toFixed(1))} px</strong>.</p>}
          <div className="control-bar">
            {asset&&marking?<>
              <button className="outline" onClick={()=>addRegion({x:.32,y:.45,w:.36,h:.1})}>Add centered region</button>
              <button className="primary" onClick={()=>setMarking(false)}>Done marking</button>
            </>:asset&&<>
              {compare?<><div className="segmented" aria-label="Crop comparison">
                <button className="outline" aria-pressed={preview===0} onClick={()=>setPreview(0)}>Original</button>
                <button className="outline" aria-pressed={preview===100} onClick={()=>setPreview(100)}>Suggested</button>
              </div>
              <label className="scrubber">Compare <input aria-label="Suggested crop reveal" type="range" min="0" max="100" value={preview??50}
                aria-valuetext={`${preview}% suggested crop`} onChange={e=>setPreview(e.target.valueAsNumber)}/></label>
              <button className="primary" onClick={()=>commit(compare.position)}>Apply crop</button>
              <button className="outline" onClick={clearPreview}>Close comparison</button></>:variantPreview&&wideVariant?<>
                <button className="primary" onClick={()=>assign(wideVariant.id)}>Assign this artwork</button>
                <button className="outline" onClick={clearPreview}>Close preview</button>
              </>:<>
                {!guided&&<label className="scrubber">Zoom <input aria-label="Crop zoom" type="range" min={rule.zoom[0]} max={rule.zoom[1]} step=".01" value={target.zoom}
                  onChange={e=>commit({...target,zoom:e.target.valueAsNumber})}/><output>{Math.round(target.zoom*100)}%</output></label>}
                {!guided&&row.recommendation&&<button className="primary" onClick={()=>setPreview(50)}>Find best crop</button>}
                {(!guided||previous)&&<button className="outline" disabled={!previous} onClick={()=>{if(previous){commit(previous,false);setPrevious(null)}}}>Undo</button>}
                {!guided&&<details className="crop-options"><summary>Crop controls</summary>
                  <div className="nudge-controls" aria-label="Pan crop">{([['Left',-8,0],['Right',8,0],['Up',0,-8],['Down',0,8]] as const)
                    .map(([label,x,y])=><button className="outline" key={label} onClick={()=>commit(pan(asset,rule,target,x,y))}>Pan {label.toLowerCase()}</button>)}</div>
                  <button className="outline" onClick={()=>commit(initial)}>Reset crop</button>
                </details>}
              </>}
            </>}
          </div>
        </section>
        <aside className="findings" aria-label="Placement diagnostics" hidden={guided}>
          <div className="finding-header"><h3>Diagnostics</h3>{asset&&<button className="text-button" onClick={()=>{clearPreview();setMarking(!marking)}}>{marking?'Back to crop':'Mark regions'}</button>}</div>
          <p className="diagnostic-reason">{row.reason}</p>
          {asset&&!marking&&<details className="guide-options"><summary>Artwork overlays</summary>
            {(['safe','masks','regions'] as const).map((key,i)=><label key={key}><input type="checkbox" checked={overlays[key]}
              onChange={event=>setOverlays({...overlays,[key]:event.target.checked})}/> {['Safe area','Placement masks','Marked regions'][i]}</label>)}
          </details>}
          {row.proof&&asset&&<ProofMap asset={asset} row={row}/>}
          {wideVariant&&!variantPreview&&<button className="outline redesign" onClick={()=>setVariantPreview(true)}>Preview wide redesign</button>}
          {row.verdict==='Blocked'&&<button className="outline redesign" onClick={()=>{
            if(rule.id==='wide-preroll'&&asset?.id==='flagship'&&campaign.assets.some(a=>a.id===redesign.id))assign(redesign.id)
            else openUpload('variant')
          }}>Assign redesigned creative</button>}
          {compare&&<p className="recommendation">{compare.reason}</p>}
          <div className="finding-list">
            {row.regions.map((r,i)=>{
              const proposed=compare?compare.regions[i]:null
              return <div className="region-item" key={r.region.id}>
                <button className="finding-row" aria-pressed={region===r.region.id} onClick={()=>setRegion(region===r.region.id?undefined:r.region.id)}>
                  <span className={r.pass?'pass':r.region.required?'flag':'needs'} aria-hidden="true">{r.pass?'✓':'!'}</span>
                  <span>{r.region.name||'Unnamed region'}<small>{r.region.type} · {r.region.required?`Required ${pct(r.threshold)}`:'Optional'}</small></span>
                  <strong className={r.pass?'pass':r.region.required?'flag':'needs'}>{pct(r.visible)}{proposed&&` → ${pct(proposed.visible)}`}</strong>
                </button>
                {region===r.region.id&&!marking&&<p className="region-detail">{explainRegion(r)}</p>}
              </div>
            })}
          </div>
          {marking&&selected&&<div className="mark-tools">
            <label>Region name<input ref={name} value={selected.name} maxLength={55} onChange={e=>editSelected({name:e.target.value})}/></label>
            <label>Region type<select value={selected.type} onChange={e=>editSelected({type:e.target.value as RegionType})}>
              {regionTypes.map(a=><option key={a}>{a}</option>)}
            </select></label>
            <label className="required-toggle"><input type="checkbox" checked={selected.required} onChange={e=>editSelected({required:e.target.checked})}/> Required region</label>
            {selected.required&&<label>Visibility threshold (%)<input type="number" min="0" max="100" step=".1" value={Math.round((selected.threshold??1)*1000)/10}
              onChange={e=>{if(Number.isFinite(e.target.valueAsNumber))editSelected({threshold:limit(e.target.valueAsNumber/100)})}}/></label>}
            <fieldset className="region-bounds"><legend>Region bounds (%)</legend>
              {(['x','y','w','h'] as const).map((key,index)=>{
                const axis=key==='x'||key==='w'?'x':'y'
                const size=axis==='x'?'w':'h'
                const isSize=key===size
                return <label key={key}>{['Left','Top','Width','Height'][index]}<input type="number" min={isSize ? .5 : 0}
                  max={Math.round((1-selected[isSize?axis:size])*1000)/10} step=".1" value={Math.round(selected[key]*1000)/10}
                  onChange={event=>{const value=event.target.valueAsNumber;if(Number.isFinite(value))editSelected({
                    [key]:limit(value/100,isSize ? .005 : 0,1-selected[isSize?axis:size])
                  })}}/></label>
              })}
            </fieldset>
            <button className="text-button" onClick={()=>{updateRegions(asset!.regions.filter(r=>r.id!==selected.id));setRegion(undefined)}}>Remove region</button>
          </div>}
          {marking&&!selected&&<p className="small-note">Draw a box or add a centered region. Select a region to rename it or drag its lower-right handle to resize.</p>}
          <details className="rule-details"><summary>Placement rule · v{rule.version}</summary>
            <p><strong>{rule.id}</strong> · {rule.ratio} · {rule.verification} guide</p><p>{rule.note} Checked {rule.checked}.</p>
            {rule.sourceUrl&&<p><a href={rule.sourceUrl} target="_blank" rel="noreferrer">Open official specification</a></p>}
            <label>Pin a placement rule
              <select aria-label="Pin a placement rule" value={rule.id+'@'+rule.version} onChange={e=>pinRule(e.target.value)}>
                {[...new Set([...ruleRegistry.filter(item=>item.id===rule.id),...rules,...sourcedRules])].filter(item=>item.id===rule.id||!campaign.placements.some(p=>p.rule.id===item.id)).map(item=>
                  <option key={item.id+'@'+item.version} value={item.id+'@'+item.version}>{item.name} v{item.version}</option>)}
              </select>
            </label>
            <p>Safe area {pct(rule.safe.w)} wide × {pct(rule.safe.h)} high. {rule.masks.length?rule.masks.map(m=>m.name).join(', '):'No overlay masks.'}</p>
          </details>
        </aside>
      </div>
    </section>}
    <section className="launch-sequence" aria-labelledby="launch-sequence-title">
      <header>
        <h2 id="launch-sequence-title">From ad artwork<br/>to approved files.</h2>
        <p>Frame Audit follows the creative through each placement and keeps the final approval tied to the artwork that was checked.</p>
      </header>
      <ol>
        <li><span className="mono">01 / Inspect</span><h3>Find what’s missing.</h3><p>Pick a format and see if the crop hides your offer, logo, CTA, or disclaimer.</p></li>
        <li><span className="mono">02 / Repair</span><h3>See what the fix gets back.</h3><p>Compare the original with a suggested crop, or swap in artwork built for that format.</p></li>
        <li><span className="mono">03 / Approve</span><h3>Ship the reviewed files.</h3><p>Review the exact revision. Approved campaigns export placement-ready images and a signed manifest.</p></li>
      </ol>
      <div className="evidence-links">
        <Link href="/case-study">Read the engineering case study</Link>
        <Link href="/review/evaluation">See how the checks were tested</Link>
      </div>
    </section>
    <footer><a href="#top" className="brand"><i aria-hidden="true"/>Frame Audit</a><Link href="/review?demo=1">Guided review demo</Link><Link href="/review">Team workspace</Link><a href="#top">Back to top ↑</a></footer>
  </main>
}
