import type {Asset, Campaign} from './batch'
const key='frame-audit-v2'
function open(){
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open(key,1)
    req.onupgradeneeded=()=>req.result.createObjectStore('audits')
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
}
async function readAudit(slot:string){
  const db=await open()
  try{
    return await new Promise<Campaign|undefined>((resolve,reject)=>{
      const req=db.transaction('audits').objectStore('audits').get(slot)
      req.onsuccess=()=>resolve(req.result)
      req.onerror=()=>reject(req.error)
    })
  }finally{db.close()}
}
let writes:Promise<void>=Promise.resolve()
function writeAudit(slot:string,campaign:Campaign|null){
  writes=writes.catch(()=>{}).then(async()=>{
    const db=await open()
    try{
      await new Promise<void>((resolve,reject)=>{
        const tx=db.transaction('audits','readwrite')
        const store=tx.objectStore('audits')
        if(campaign)store.put(campaign,slot)
        else store.delete(slot)
        tx.oncomplete=()=>resolve()
        tx.onabort=()=>reject(tx.error)
        tx.onerror=()=>reject(tx.error)
      })
    }finally{db.close()}
  })
  return writes
}
export const loadAudit=()=>readAudit('current')
export const saveAudit=(campaign:Campaign)=>writeAudit('current',campaign)
export const loadDemoReview=()=>readAudit('demo-review')
export const saveDemoReview=(campaign:Campaign)=>writeAudit('demo-review',campaign)
export const clearDemoReview=()=>writeAudit('demo-review',null)

export async function readLocalImage(file:File):Promise<Asset>{
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>15*1024*1024||!file.size)
    throw new Error('Choose a PNG, JPEG, or WebP image up to 15 MB.')
  const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer())
  const sample=String.fromCharCode(...bytes)
  const matches=file.type==='image/png'?sample.startsWith('\x89PNG\r\n\x1a\n'):
    file.type==='image/jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:sample.startsWith('RIFF')&&sample.slice(8,12)==='WEBP'
  if(!matches)throw new Error('The file contents do not match the selected image type.')
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onerror=()=>reject(new Error('The image could not be read.'))
    reader.onload=()=>{
      const img=new Image()
      img.onerror=()=>reject(new Error('This image cannot be decoded. Export it again as PNG, JPEG, or WebP.'))
      img.onload=()=>{
        if(img.naturalWidth>12000||img.naturalHeight>12000||img.naturalWidth*img.naturalHeight>48_000_000){
          reject(new Error('Resize the creative to fit within 12,000 px per side and 48 megapixels.'));return
        }
        const id=Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16)).join('-')
        resolve({id,w:img.naturalWidth,h:img.naturalHeight,src:String(reader.result),name:file.name,regions:[]})
      }
      img.src=String(reader.result)
    }
    reader.readAsDataURL(file)
  })
}
