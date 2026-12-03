export type Rect = {x:number,y:number,w:number,h:number}
export type Size = {w:number,h:number}
export type Region = Rect & {id:string,name:string}
export type Position = {x:number,y:number,zoom:number}
type Guide=Rect & {name:string}
export const placements = [
  {id:'feed',label:'Square feed',ratio:'1:1',w:1,h:1,guides:[]},
  {id:'vertical',label:'Vertical',ratio:'9:16',w:9,h:16,guides:[
    {x:.955,y:.27,w:.045,h:.10,name:'Actions'}, {x:0,y:.94,w:1,h:.06,name:'Caption'}
  ]},
  {id:'landscape',label:'Landscape',ratio:'16:9',w:16,h:9,guides:[
    {x:.45,y:.695,w:.38,h:.23,name:'Interface overlay'}, {x:.8,y:.86,w:.16,h:.12,name:'Playback'}
  ]}
] as const satisfies ReadonlyArray<Size & {id:string,label:string,ratio:string,guides:readonly Guide[]}>
export type Placement = typeof placements[number]
export type PlacementId = Placement['id']
export type Creative = Size & {src:string,name:string,sample:boolean,regions:Region[]}
export const sample:Creative={
  w:1000,h:1000,src:'/night-signal.webp',name:'NIGHT SIGNAL',sample:true,
  regions:[
    {id:'artist',name:'Artist name',x:250,y:402,w:416,h:104},
    {id:'date',name:'Event date',x:143,y:551,w:215,h:44},
    {id:'cta',name:'Book tickets',x:452,y:647,w:210,h:55}
  ]
}
export const initial:Position={x:.5,y:.5,zoom:1}
export const limit=(n:number,min=0,max=1)=>Math.max(min,Math.min(max,n))
export function getCrop(source:Size,placement:Size,position:Position):Rect {
  const scale=Math.min(source.w/placement.w,source.h/placement.h)/position.zoom
  const w=placement.w*scale,h=placement.h*scale
  return {x:(source.w-w)*position.x,y:(source.h-h)*position.y,w,h}
}
export function dragCrop(source:Size, placement:Size, position:Position, dx:number, dy:number):Position {
  const crop=getCrop(source,placement,position)
  return {
    ...position,
    x:source.w>crop.w+1e-8?limit(position.x-dx/(source.w-crop.w)):position.x,
    y:source.h>crop.h+1e-8?limit(position.y-dy/(source.h-crop.h)):position.y
  }
}
export function projectGuide(guide:Rect,crop:Rect):Rect {
  return {x:crop.x+guide.x*crop.w,y:crop.y+guide.y*crop.h,w:guide.w*crop.w,h:guide.h*crop.h}
}
function intersect(a:Rect,b:Rect):Rect|null {
  const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y)
  const w=Math.min(a.x+a.w,b.x+b.w)-x,h=Math.min(a.y+a.h,b.y+b.h)-y
  return w>0&&h>0?{x,y,w,h}:null
}
export function unionArea(rects:Rect[]) {
  const edges=[...new Set(rects.flatMap(r=>[r.x,r.x+r.w]))].sort((a,b)=>a-b)
  let area=0
  for(let i=1;i<edges.length;i++){
    const left=edges[i-1],right=edges[i]
    const spans=rects.filter(r=>r.x<right&&r.x+r.w>left).map(r=>[r.y,r.y+r.h]).sort((a,b)=>a[0]-b[0])
    let end=-Infinity,total=0
    for(const [start,next] of spans){
      total+=Math.max(0,next-Math.max(end,start))
      end=Math.max(end,next)
    }
    area+=(right-left)*total
  }
  return area
}
export function measure(region:Region,crop:Rect,guides:readonly Rect[]) {
  const area=region.w*region.h,within=intersect(region,crop)
  const inside=within?within.w*within.h:0
  const overlaps=within?guides.flatMap(g=>intersect(within,projectGuide(g,crop))??[]):[]
  const blocked=unionArea(overlaps)
  const clipped=limit(1-inside/area),covered=limit(blocked/area)
  const visible=limit((inside-blocked)/area)
  return {region,visible,clipped,covered,pass:clipped<1e-8&&covered<1e-8}
}
export function checks(creative:Creative,placement:Placement,position:Position){
  const crop=getCrop(creative,placement,position)
  return creative.regions.map(region=>measure(region,crop,placement.guides))
}
export type Result=ReturnType<typeof measure>
export function pct(value:number){
  if(value>0&&value<.001) return '<0.1%'
  if(value<1&&value>.999) return '>99.9%'
  return `${Number((value*100).toFixed(1))}%`
}
export function explain(result:Result) {
  if(result.pass) return 'Fully visible in this placement.'
  const reasons=[]
  if(result.clipped>1e-8) reasons.push(`${pct(result.clipped)} of the region sits outside the crop`)
  if(result.covered>1e-8) reasons.push(`${pct(result.covered)} is covered by a simulated interface overlay`)
  return reasons.join(' and ')+'.'
}
export function drawRegion(a:{x:number,y:number},b:{x:number,y:number}):Rect{
  return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(b.x-a.x),h:Math.abs(b.y-a.y)}
}
