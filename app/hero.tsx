'use client'

import {animate} from 'motion/react'
import {useEffect,useRef,useState,useSyncExternalStore} from 'react'
import {getCrop,initial,placements,sample} from '../lib/audit'

export function Wordmark(){
  return <a className="brand" href="#top"><i aria-hidden="true"/>FRAME<span>AUDIT</span></a>
}

const reduceQuery='(prefers-reduced-motion: reduce)'
function subscribeReducedMotion(update:()=>void){
  const media=window.matchMedia(reduceQuery)
  media.addEventListener('change',update)
  return ()=>media.removeEventListener('change',update)
}

export function Hero({onSample,onUpload}:{onSample:()=>void,onUpload:()=>void}){
  const reduced=useSyncExternalStore(subscribeReducedMotion,()=>window.matchMedia(reduceQuery).matches,()=>false)
  const [playing,setPlaying]=useState(true)
  const [index,setIndex]=useState(0)
  const placement=placements[index]
  const [crop,setCrop]=useState(()=>getCrop(sample,placements[0],initial))
  const latest=useRef(crop)
  const rect={x:crop.x,y:crop.y,width:crop.w,height:crop.h}
  useEffect(()=>{
    const target=getCrop(sample,placement,initial)
    if(reduced){latest.current=target;setCrop(target);return}
    const from=latest.current
    const lerp=(a:number,b:number,t:number)=>a+(b-a)*t
    const animation=animate(0,1,{duration:.7,ease:[.24,.76,.2,1],onUpdate(t){
      const next={x:lerp(from.x,target.x,t),y:lerp(from.y,target.y,t),w:lerp(from.w,target.w,t),h:lerp(from.h,target.h,t)}
      latest.current=next
      setCrop(next)
    }})
    return ()=>animation.stop()
  },[placement,reduced])

  useEffect(()=>{
    if(!playing||reduced)return
    const timer=window.setInterval(()=>setIndex(current=>(current+1)%placements.length),2900)
    return ()=>window.clearInterval(timer)
  },[playing,reduced])

  return <section className="hero" id="top" aria-labelledby="hero-title">
    <header className="masthead"><Wordmark/><a className="masthead-link" href="#audit">Placement inspector</a></header>
    <div className="hero-body">
      <div className="hero-copy">
        <p className="mono kicker"><span/> CREATIVE PLACEMENT QA</p>
        <h1 id="hero-title">Your ad changed shape. <em>Did your message survive?</em></h1>
        <p>Audit six placements, repair the crop, and see which creative needs a redesign.</p>
        <div className="hero-actions">
          <button className="primary" onClick={onSample}><span aria-hidden="true">⌗</span> Run NIGHT SIGNAL demo</button>
          <a className="outline" href="/review">Open review workspace</a>
          <button className="text-button" onClick={onUpload}>Upload creative</button>
        </div>
      </div>
      <div className="projection">
        <div className="projection-head mono"><span>NIGHT SIGNAL</span><span>PLACEMENT PREVIEW</span></div>
        <div className="projection-window">
          <svg viewBox="-26 -26 1052 1052" role="img" aria-label={`Night Signal artwork in ${placement.label}`}>
            <defs><clipPath id="aperture"><rect {...rect}/></clipPath></defs>
            <image href={sample.src} width="1000" height="1000" opacity=".18" />
            <image href={sample.src} width="1000" height="1000" clipPath="url(#aperture)"/>
            <g clipPath="url(#aperture)">
              {placement.guides.map(g=><rect key={g.name} x={crop.x+g.x*crop.w} y={crop.y+g.y*crop.h} width={g.w*crop.w} height={g.h*crop.h} fill="#0d0a16" opacity=".9"/>)}
            </g>
            <rect {...rect} fill="none" stroke="#bafcff" strokeWidth="3" />
            <path d="M-24 22v-46h46m956 0h46v46m0 956v46h-46m-956 0h-46v-46" fill="none" stroke="#b197ff" strokeWidth="2"/>
          </svg>
        </div>
        <div className="project-controls mono">
          <div className="ratio-switch" aria-label="Aperture preview">{placements.map((item,i)=>
            <button key={item.id} aria-label={`Preview ${item.label}`} aria-pressed={index===i} onClick={()=>{setIndex(i);setPlaying(false)}}>{item.ratio}</button>)}</div>
          {!reduced&&<button className="play-toggle" aria-label={playing?'Pause aperture animation':'Play aperture animation'} onClick={()=>setPlaying(!playing)}>{playing?'Ⅱ Pause':'▷ Play'}</button>}
          {reduced&&<span>Manual preview</span>}
        </div>
      </div>
    </div>
  </section>
}
