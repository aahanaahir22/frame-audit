'use client'
import {scoped} from '../lib/review/scope'
import {useId,type SVGProps} from 'react'
import type {Rect} from '../lib/audit'
import type {Asset,Rule} from '../lib/batch'

export function Frame({asset,rule,crop,selected,conflicts=[],draft,marking,binding,visibilities}:{
  asset:Asset,rule:Rule,crop:Rect,selected?:string,conflicts?:string[],draft?:Rect|null,marking:boolean,
  binding:SVGProps<SVGSVGElement>,visibilities?:Map<string,string>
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
    <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className={marking?'art-frame marking':'art-frame'} {...binding}>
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
        <path d={`M0 0h1000v1000H0z M${safe.x*1000} ${safe.y*1000}h${safe.w*1000}v${safe.h*1000}h${-safe.w*1000}z`}
          fill="#130c20" opacity=".56" fillRule="evenodd"/>
        {rule.masks.map(m=><rect key={m.name} {...rect(m)} fill={`url(#${id})`} />)}
        <rect {...rect(safe)} fill="none" vectorEffect="non-scaling-stroke" stroke={conflicts.length?'#ffacc8':'#bbfcff'} strokeDasharray="5 4" strokeWidth="1.4"/>
      </>}
      {asset.regions.map(region=>{
        const active=region.id===selected||conflicts.includes(region.id), box=project(region)
        return <g key={region.id}><rect {...box} fill="none" vectorEffect="non-scaling-stroke"
          stroke={conflicts.includes(region.id)?'#ffacc8':active?'#bbfcff':'#e5d2fa'} strokeOpacity={active?1:.65}
          strokeWidth={active?2.4:1} strokeDasharray={region.required?'none':'4 4'}/>
          {!marking&&visibilities?.has(region.id)&&box.x+box.width>0&&box.y+box.height>0&&box.x<1000&&box.y<1000&&
            <svg x={Math.max(4,Math.min(805,box.x))} y={Math.max(7,Math.min(942,box.y+box.height+6))} width="190" height="55" viewBox="0 0 130 36">
              <rect width="130" height="36" fill="#180d2c" opacity=".95"/><text x="7" y="23" fill="#bbfcff" fontSize="17" fontFamily="monospace">{visibilities.get(region.id)}</text>
            </svg>}
        </g>
      })}
      {marking&&active&&!draft&&<g data-resize="true"><rect x={active.x+active.width-30} y={active.y+active.height-30}
        width="57" height="57" fill="transparent"/><rect x={active.x+active.width-9} y={active.y+active.height-9}
        width="18" height="18" fill="#bbfcff" pointerEvents="none"/></g>}
      {draft&&<rect {...project(draft)} fill="#bbfcff22" stroke="#bbfcff" strokeWidth="2" vectorEffect="non-scaling-stroke"/>}
    </svg>
  </div>
}
