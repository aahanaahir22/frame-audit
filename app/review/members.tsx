'use client'
import {useEffect,useState} from 'react'
import {reviewRequest} from '../../lib/review/client'

type Member={id:string,name:string,email:string,role:'marketer'|'reviewer',administrator:boolean}
export function Members({workspace}:{workspace:string}){
  const [members,setMembers]=useState<Member[]>([])
  const [status,setStatus]=useState('')
  const [link,setLink]=useState('')
  const [busy,setBusy]=useState(false)
  const refresh=async()=>setMembers((await reviewRequest<{members:Member[]}>('members')).members)
  useEffect(()=>{void refresh().catch(error=>setStatus(error.message))},[])
  async function change(id:string,role:string){
    setBusy(true);setStatus('')
    try{await reviewRequest('members/update',{id,role});await refresh();setStatus(role==='revoke'?'Workspace access revoked.':'Role updated.')}
    catch(error){setStatus((error as Error).message)}finally{setBusy(false)}
  }
  return <details className="rule-details review-members">
    <summary>Manage workspace members</summary>
    <form onSubmit={async event=>{
      event.preventDefault()
      const values=new FormData(event.currentTarget)
      setBusy(true);setStatus('');setLink('')
      try{
        const {token}=await reviewRequest<{token:string}>('members/invite',{email:values.get('email'),role:values.get('role')})
        setLink(location.origin+'/review?workspace='+encodeURIComponent(workspace)+'#invite='+token)
      }catch(error){setStatus((error as Error).message)}finally{setBusy(false)}
    }}>
      <label>Invite email<input name="email" type="email" required maxLength={254}/></label>
      <label>Workspace role<select name="role"><option value="reviewer">Reviewer</option><option value="marketer">Marketer</option></select></label>
      <button className="outline" disabled={busy}>Create invitation</button>
    </form>
    {link&&<label>Single-use link · expires in 48 hours<input readOnly value={link} onFocus={event=>event.target.select()}/></label>}
    <ul>{members.map(member=><li key={member.id}>
      <strong>{member.name}</strong> · {member.email} {member.administrator?'· Administrator':''}
      <label>Role for {member.name}<select disabled={busy} value={member.role} onChange={event=>void change(member.id,event.target.value)}>
        <option value="marketer">Marketer</option><option value="reviewer">Reviewer</option>
      </select></label>
      {!member.administrator&&<button className="outline" disabled={busy} onClick={()=>void change(member.id,'revoke')}>Revoke {member.name}</button>}
    </li>)}</ul>
    {status&&<p role="status">{status}</p>}
  </details>
}
