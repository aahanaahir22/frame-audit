import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import type {Campaign} from '../lib/batch.ts';

const fixtures=JSON.parse(readFileSync('fixtures/review-evaluation.json','utf8')) as {name:string,category:string,campaign:Campaign}[]
const palette=['#332464','#38483f','#8e4335','#43295a','#233855','#68274e']
const escape=(s:string)=>s.replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]!))
mkdirSync('fixtures/creatives',{recursive:true})
for(const [i,entry] of fixtures.entries()){
  const image=entry.campaign.assets[0]
  const boxes=image.regions.map((r,j)=>{
    const x=r.x*image.w,y=r.y*image.h,w=r.w*image.w,h=r.h*image.h
    const size=Math.min(h*.36,w/(r.name.length*.66))
    return `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${j===1?'#ece8ff':'#171126'}" rx="4"/>
    <text x="${x+w/2}" y="${y+h*.56}" dominant-baseline="middle" text-anchor="middle" font-size="${size}" fill="${j===1?'#211633':'#ece8ff'}">${escape(r.name.toUpperCase())}</text></g>`
  })
  const xml=`<svg xmlns="http://www.w3.org/2000/svg" width="${image.w}" height="${image.h}" viewBox="0 0 ${image.w} ${image.h}" font-family="sans-serif">
  <defs><linearGradient id="scene" x2="1" y2="1"><stop stop-color="#150e23"/><stop offset="1" stop-color="${palette[i%palette.length]}"/></linearGradient></defs>
  <rect width="100%" height="100%" fill="url(#scene)"/><circle cx="${image.w*.68}" cy="${image.h*.56}" r="${image.w*.23}" stroke="#f0e5ff" opacity=".24" fill="none" stroke-width="3"/>
  <text x="${image.w*.1}" y="${image.h*.1}" font-size="${image.w*.035}" fill="#efe3ff">${escape(entry.name.split(' · ')[0].toUpperCase())}</text>
  ${boxes.join('')}</svg>`
  writeFileSync('fixtures/creatives/'+String(i+1).padStart(2,'0')+'.svg',xml+'\n')
}
