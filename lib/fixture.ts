import {initial} from './audit.ts'
import {auditCampaign,rules,type Asset,type Campaign,type Mark,type RegionType} from './batch.ts'
const mark=(id:string,name:string,type:RegionType,required:boolean,x:number,y:number,w:number,h:number):Mark=>({id,name,type,required,x:x/1000,y:y/1000,w:w/1000,h:h/1000})
const regions=[
  mark('brand','NIGHT SIGNAL wordmark','Brand',false,83,100,655,105),
  mark('offer','LUMA PHASE offer','Offer',true,250,402,416,104),
  mark('cta','Book tickets CTA','CTA',true,452,647,210,55),
  mark('legal','Ticket disclaimer','Legal',true,565,863,185,40)
]
export const flagship:Asset={id:'flagship',name:'NIGHT SIGNAL / Original',src:'/night-signal.webp',w:1000,h:1000,regions}
export const redesign:Asset={id:'wide-redesign',name:'NIGHT SIGNAL / Wide redesign',src:'/night-signal-wide.webp',w:1000,h:1000,
  regions:regions.map(r=>r.id==='legal'?{...r,y:.559}:r)}
export function demo():Campaign{
  return {name:'NIGHT SIGNAL',assets:[flagship,redesign],placements:rules.map(rule=>({
    rule,assetId:'flagship',position:rule.id==='vertical-story'?{...initial,x:0}:initial
  }))}
}

export type FixtureStage='initial'|'repair'|'ready'

export function demoAt(stage:FixtureStage):Campaign{
  const campaign=demo()
  if(stage==='initial')return campaign
  const repair=auditCampaign(campaign).placements.find(row=>row.rule.id==='vertical-story')?.recommendation
  if(!repair)throw new Error('The seeded Story recommendation is missing.')
  return {...campaign,placements:campaign.placements.map(item=>{
    if(item.rule.id==='vertical-story')return {...item,position:repair.position}
    if(stage==='ready'&&item.rule.id==='wide-preroll')return {...item,assetId:redesign.id,position:initial}
    return item
  })}
}


export function batchDemo():Campaign{
  const campaign=demo()
  const disclaimer:Asset={...redesign,id:'disclaimer-variant',src:'/night-signal-disclaimer.webp',
    name:'NIGHT SIGNAL / Revised disclaimer'}
  return {...campaign,assets:[...campaign.assets,disclaimer],placements:campaign.placements.map(item=>
    item.rule.id==='square-feed'?{...item,assetId:disclaimer.id}:
    item.rule.id==='portrait-feed'?{...item,assetId:redesign.id}:item)}
}
