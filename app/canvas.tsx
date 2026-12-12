'use client'
import {scoped} from '../lib/review/scope'
import {useId,type SVGProps} from 'react'
import type {Rect} from '../lib/audit'
import type {Asset,Rule} from '../lib/batch'

export function Frame({asset,rule,crop,selected,conflicts=[],draft,marking,binding,overlays,pins=[]}:{
  asset:Asset,rule:Rule,crop:Rect,selected?:string,conflicts?:string[],draft?:Rect|null,marking:boolean,
  pins?:{x:number,y:number,active:boolean}[],
  binding:SVGProps<SVGSVGElement>,
  overlays?:{safe:boolean,masks:boolean,regions:boolean}
}){
  const id=useId()
  const rendered=marking?{x:0,y:0,w:asset.w,h:asset.h}:crop
  const ratio=rendered.w/rendered.h
  const project=(r:Rect)=>{
    const x=marking?r.x:(r.x*asset.w-crop.x)/crop.w
    const y=marking?r.y:(r.y*asset.h-crop.y)/crop.h
    return {x:x*1000,y:y*1000,width:r.w*asset.w/rendered.w*1000,height:r.h*asset.h/rendered.h*1000}
  }
  const rect=(r:Rect)=>({x:r.x*1000,y:r.y*1000,width:r.w*1000,height:r.h*1000})
  const safe=rule.safe
  const focus=asset.regions.find(r=>r.id===selected)
  const active=focus?project(focus):null
  const conflictBoxes=conflicts.flatMap(key=>asset.regions.find(r=>r.id===key)??[]).map(project)
  return <div className="frame-shell batch-frame" style={{width:`min(100%, ${ratio*450}px)`,aspectRatio:ratio}}>
    <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className={marking?'art-frame marking':binding.onPointerDown?'art-frame interactive':'art-frame'} {...binding}>
      <defs><pattern id={id} width="13" height="13" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="13" height="13" fill="#261127" fillOpacity=".86"/><rect width="4" height="13" fill="#d8628d" fillOpacity=".42"/>
      </pattern></defs>
      <image href={asset.src.startsWith('/api/review/')?scoped(asset.src):asset.src} x={-rendered.x/rendered.w*1000} y={-rendered.y/rendered.h*1000}
        width={asset.w/rendered.w*1000} height={asset.h/rendered.h*1000} preserveAspectRatio="none"/>
      {conflictBoxes.length>0&&!marking&&<rect x={Math.min(...conflictBoxes.map(b=>b.x))} y={Math.min(...conflictBoxes.map(b=>b.y))}
        width={Math.max(...conflictBoxes.map(b=>b.x+b.width))-Math.min(...conflictBoxes.map(b=>b.x))}
        height={Math.max(...conflictBoxes.map(b=>b.y+b.height))-Math.min(...conflictBoxes.map(b=>b.y))}
        fill="#ff91ba24" stroke="#ff91ba" strokeWidth="1.3" strokeDasharray="6 5" vectorEffect="non-scaling-stroke"/>}
      {!marking&&<>
        {overlays?.safe!==false&&<path d={`M0 0h1000v1000H0z M${safe.x*1000} ${safe.y*1000}h${safe.w*1000}v${safe.h*1000}h${-safe.w*1000}z`}
          fill="#130c20" opacity=".56" fillRule="evenodd"/>}
        {overlays?.masks!==false&&rule.masks.map(m=><rect key={m.name} {...rect(m)} fill={`url(#${id})`} />)}
        {overlays?.safe!==false&&<rect {...rect(safe)} fill="none" vectorEffect="non-scaling-stroke" stroke={conflicts.length?'#ffacc8':'#bbfcff'} strokeDasharray="5 4" strokeWidth="1.4"/>}
      </>}
      {(marking||overlays?.regions!==false)&&asset.regions.map(region=>{
        const active=region.id===selected||conflicts.includes(region.id), box=project(region)
        return <rect key={region.id} {...box} fill="none" vectorEffect="non-scaling-stroke"
          stroke={conflicts.includes(region.id)?'#ffacc8':active?'#bbfcff':'#e5d2fa'} strokeOpacity={active?1:.65}
          strokeWidth={active?2.4:1} strokeDasharray={region.required?'none':'4 4'}/>
      })}
      {marking&&active&&!draft&&<g data-resize="true"><rect x={active.x+active.width-30} y={active.y+active.height-30}
        width="57" height="57" fill="transparent"/><rect x={active.x+active.width-9} y={active.y+active.height-9}
        width="18" height="18" fill="#bbfcff" pointerEvents="none"/></g>}
      {pins.map((pin,index)=><path key={index} d="M0 0v20m-10-10h20" transform={`translate(${pin.x*1000} ${pin.y*1000-10})`}
        stroke={pin.active?'#ffacdb':'#bafcff'} strokeWidth={pin.active?4:2} vectorEffect="non-scaling-stroke" pointerEvents="none" />)}
      {draft&&<rect {...project(draft)} fill="#bbfcff22" stroke="#bbfcff" strokeWidth="2" vectorEffect="non-scaling-stroke"/>}
    </svg>
  </div>
}
