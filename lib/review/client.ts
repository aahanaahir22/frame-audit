import {scoped} from './scope'
import type {Campaign} from '../batch'
import type {Person,Revision,DetailedRevision,SaveInput} from './model'
export class RequestError extends Error{
  constructor(message:string,readonly status:number,readonly current?:Revision){super(message)}
}
export async function reviewRequest<T>(path:string,input?:unknown):Promise<T>{
  const binary=input instanceof ArrayBuffer
  const response=await fetch(scoped('/api/review/'+path),{cache:'no-store',...(input===undefined?{}:{
    method:'POST',headers:{'Content-Type':binary?'application/octet-stream':'application/json'},
    body:binary?input:JSON.stringify(input)
  })})
  const result=await response.json()
  if(!response.ok)throw new RequestError(result.error??'The request failed.',response.status,result.current)
  return result
}
export type WorkspaceChoice={id:string,name:string,role:Person['role']}
export const getPerson=()=>reviewRequest<{person:(Person&{administrator:boolean})|null,workspaces:WorkspaceChoice[],workspace?:WorkspaceChoice}>('session')
export const getHistory=()=>reviewRequest<{revisions:Revision[]}>('revisions')
export const getRevision=(id:string)=>reviewRequest<{revision:DetailedRevision}>('revisions/'+id)
const windowSize=2*1024*1024
export async function uploadWorkspace(workspace:Campaign,cache:Map<string,string>){
  const assets=[]
  for(const asset of workspace.assets){
    let persisted=cache.get(asset.src)
    if(!persisted&&/^\/api\/review\/artwork\/[a-f0-9]{64}$/.test(asset.src))persisted=asset.src
    if(!persisted){
      if(!/^data:image\/(png|jpeg|webp);base64,/.test(asset.src)&&!['/night-signal.webp','/night-signal-wide.webp','/night-signal-disclaimer.webp'].includes(asset.src))
        throw new Error('This artwork source is no longer available. Upload the original image again.')
      const response=await fetch(asset.src)
      if(!response.ok)throw new Error('Could not read '+asset.name+'.')
      const bytes=await response.arrayBuffer()
      if(bytes.byteLength>15*1024*1024)throw new Error('Review artwork may be up to 15 MB.')
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')
      const path='artwork/'+digest
      if(!(await reviewRequest<{exists:boolean}>(path+'/exists')).exists){
        const parts=Math.ceil(bytes.byteLength/windowSize)
        for(let i=0;i<parts;i++)await reviewRequest(path+'/'+i,bytes.slice(i*windowSize,(i+1)*windowSize))
        await reviewRequest(path+'/finish',{parts})
      }
      persisted='/api/review/'+path
      cache.set(asset.src,persisted)
    }
    assets.push({...asset,src:persisted})
  }
  return {...workspace,assets}
}
export const putDraft=(input:SaveInput)=>reviewRequest<{revision:Revision}>('revisions',input)
