import {scoped} from './review/scope'
import {pct,projectGuide,type Rect} from './audit'
import {explainRegion,sourceBox,type Asset,type BatchResult,type Campaign,type PlacementResult} from './batch'
const escape=(value:string)=>value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!))
async function preview(asset:Asset,row:PlacementResult,crop:Rect){
  const image=new Image()
  image.src=asset.src.startsWith('/api/review/')?scoped(asset.src):asset.src
  await image.decode()
  const canvas=document.createElement('canvas')
  const scale=600/Math.max(crop.w,crop.h)
  canvas.width=Math.max(1,Math.round(crop.w*scale));canvas.height=Math.max(1,Math.round(crop.h*scale))
  const ctx=canvas.getContext('2d')
  if(!ctx)throw new Error('Could not draw the placement preview.')
  ctx.drawImage(image,crop.x,crop.y,crop.w,crop.h,0,0,canvas.width,canvas.height)
  const draw=(box:Rect,stroke:boolean)=>{
    const args:[number,number,number,number]=[(box.x-crop.x)*scale,(box.y-crop.y)*scale,box.w*scale,box.h*scale]
    if(stroke)ctx.strokeRect(...args);else ctx.fillRect(...args)
  }
  ctx.fillStyle='#291430df'
  for(const mask of row.rule.masks)draw(projectGuide(mask,crop),false)
  ctx.strokeStyle='#bafcff';ctx.lineWidth=1.5;ctx.setLineDash([4,3])
  draw(projectGuide(row.rule.safe,crop),true)
  ctx.setLineDash([])
  for(const region of asset.regions.filter(r=>r.required))draw(sourceBox(region,asset),true)
  return canvas.toDataURL('image/jpeg',.86)
}
const describeCrop=(crop:Rect|null)=>crop?`x ${crop.x.toFixed(1)}, y ${crop.y.toFixed(1)}, ${crop.w.toFixed(1)} × ${crop.h.toFixed(1)} px`:'Unassigned'
export async function reportHtml(campaign:Campaign,batch:BatchResult){
  const sections=await Promise.all(batch.placements.map(async row=>{
    const asset=campaign.assets.find(a=>a.id===row.asset?.id)
    const figure=async (crop:Rect|null,label:string)=>asset&&crop?
      `<figure><img alt="${escape(label)} crop preview for ${escape(row.rule.name)}" src="${await preview(asset,row,crop)}"><figcaption>${escape(label)} · ${describeCrop(crop)}</figcaption></figure>`:''
    const guide=row.rule.sourceUrl?`<a href="${escape(row.rule.sourceUrl)}">Rule source</a>`:''+escape(row.rule.note)+''
    return `<section><h2>${escape(row.rule.name)} · ${escape(row.verdict)}</h2>
      <p>${escape(row.rule.ratio)} · ${escape(row.rule.id)} @ ${escape(row.rule.version)} · ${escape(row.rule.verification)} guide · Checked ${escape(row.rule.checked)}</p>
      <p>${guide} ${asset?`· ${escape(asset.name)} (${asset.w} × ${asset.h})`:''}</p>
      <p>${escape(row.reason)}</p><div class="previews">${await figure(row.crop,'Applied')}${row.recommendation?await figure(row.recommendation.crop,'Recommended'):''}</div>
      ${row.recommendation?`<p>${escape(row.recommendation.reason)}</p>`:''}
      <ul>${row.regions.map(r=>`<li><strong>${escape(r.region.name)}</strong> (${r.region.required?'required':'optional'}) · ${pct(r.visible)} visible · ${pct(r.threshold)} threshold${row.recommendation?' · '+pct(row.recommendation.regions.find(item=>item.region.id===r.region.id)!.visible)+' recommended':''}. ${escape(explainRegion(r))}</li>`).join('')}</ul></section>`
  }))
  const json=JSON.stringify(batch,null,2)
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Frame Audit campaign report</title>
  <style>body{max-width:950px;margin:3rem auto;padding:0 1rem;background:#140d20;color:#f4eaff;font:17px/1.5 system-ui}a{color:#bafcff}section{border-top:1px solid #685784;margin:2rem 0;padding:1rem 0}img{max-width:100%;max-height:360px}figure{margin:0;flex:1;min-width:180px}.previews{display:flex;flex-wrap:wrap;gap:1rem}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px}</style>
  <main><h1>${escape(batch.campaign)} · Campaign release report</h1><p><strong>${batch.summary.verdict}</strong> · ${batch.summary.qualified}</p>
  <p>${Object.entries(batch.summary.counts).map(([name,count])=>escape(name)+' '+count).join(' · ')}</p>
  <p><a download="frame-audit-results.json" href="data:application/json;charset=utf-8,${encodeURIComponent(json)}">Download machine-readable JSON</a></p>
  ${sections.join('')}<details><summary>Embedded result JSON</summary><pre>${escape(json)}</pre></details>
  <script type="application/json" id="frame-audit-result">${json.replace(/</g,'\\u003c')}</script></main></html>`
}
export async function exportAudit(campaign:Campaign,batch:BatchResult){
  const html=await reportHtml(campaign,batch)
  const url=URL.createObjectURL(new Blob([html],{type:'text/html'}))
  const anchor=document.createElement('a')
  anchor.href=url;anchor.download='frame-audit-campaign.html';anchor.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),1500)
}
