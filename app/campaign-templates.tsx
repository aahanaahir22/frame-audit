'use client'

import {useState,type FormEvent} from 'react'
import {initial,pct} from '../lib/audit'
import {regionTypes,resolveRule,type Campaign,type TemplateSettings} from '../lib/batch'
import {reviewRequest} from '../lib/review/client'
import {workspacePath} from '../lib/review/scope'

type SavedTemplate={name:string,version:number,settings:TemplateSettings}

export function CampaignTemplates({campaign,onApply}:{campaign:Campaign,onApply:(campaign:Campaign)=>void}){
  const [templates,setTemplates]=useState<SavedTemplate[]>([])
  const [choice,setChoice]=useState('')
  const [confirm,setConfirm]=useState(false)
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  const chosen=templates.find(item=>JSON.stringify([item.name,item.version])===choice)
  async function perform(action:()=>Promise<void>){
    setBusy(true);setNotice('')
    try{await action()}catch(error){setNotice((error as Error).message)}
    finally{setBusy(false)}
  }
  async function load(){
    setTemplates((await reviewRequest<{templates:SavedTemplate[]}>('templates')).templates)
  }
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const fields=new FormData(event.currentTarget)
    const settings:TemplateSettings={
      name:String(fields.get('name')),
      instructions:String(fields.get('instructions')),
      placements:campaign.placements.filter(({rule})=>fields.has('placement-'+rule.id)).map(({rule})=>({id:rule.id,version:rule.version})),
      checks:regionTypes.filter(type=>fields.has('check-'+type)).map(type=>({type,threshold:Number(fields.get(type))/100}))
    }
    await perform(async()=>{
      const {template}=await reviewRequest<{template:SavedTemplate}>('templates',settings)
      await load()
      setChoice(JSON.stringify([template.name,template.version]))
      setNotice(template.name+' v'+template.version+' saved.')
    })
  }
  function apply(){
    if(!chosen)return
    const settings=chosen.settings
    onApply({...campaign,template:settings,placements:settings.placements.map(selected=>{
      const current=campaign.placements.find(item=>item.rule.id===selected.id)
      const rule=resolveRule(selected.id,selected.version)!
      return {rule,assetId:current?.assetId??null,position:current?.rule.version===selected.version?current.position:initial}
    }),assets:confirm?campaign.assets:campaign.assets.map(asset=>({...asset,regions:asset.regions.map(region=>
      settings.checks.some(check=>check.type===region.type)?{...region,required:false}:region)}))})
    setNotice('Template applied. Confirm the required regions on each assigned image.')
  }
  return <details className="batch-audit" onToggle={event=>{
    if(event.currentTarget.open)void perform(load)
  }}>
    <summary>Campaign templates</summary>
    {notice&&<p role="status">{notice}</p>}
    <form className="template-form" onSubmit={save}>
      <h3>Save reusable checks</h3>
      <label>Template name <input name="name" required maxLength={80} defaultValue={campaign.template?.name}/></label>
      <label>Marking instructions <textarea name="instructions" maxLength={600} defaultValue={campaign.template?.instructions}/></label>
      <fieldset><legend>Placement versions</legend>
        {campaign.placements.map(({rule})=><label key={rule.id+'@'+rule.version}><input type="checkbox" defaultChecked
          name={'placement-'+rule.id}/> {rule.name} v{rule.version}</label>)}
      </fieldset>
      <fieldset><legend>Required region visibility</legend>
        {regionTypes.map(type=>{
          const configured=campaign.template?.checks.find(item=>item.type===type)
          return <div key={type}>
            <label><input type="checkbox" name={'check-'+type} defaultChecked={!!configured||!campaign.template}/> {type}</label>
            <label>{type} minimum (%) <input name={type} type="number" min={0} max={100} defaultValue={(configured?.threshold??1)*100} required/></label>
          </div>
        })}
      </fieldset>
      <button className="outline" disabled={busy}>Save template version</button>
    </form>
    {!!templates.length&&<div className="template-form">
      <label>Saved template <select value={choice} onChange={event=>{setConfirm(false);setChoice(event.target.value)}}>
        <option value="">Choose a version</option>
        {templates.map(item=><option key={JSON.stringify([item.name,item.version])} value={JSON.stringify([item.name,item.version])}>
          {item.name} v{item.version}</option>)}
      </select></label>
      {chosen&&<>
        <h3>Preview template</h3>
        <p>{chosen.settings.placements.map(({id,version})=>(resolveRule(id,version)?.name??id)+' v'+version).join(' · ')}</p>
        <p>{chosen.settings.checks.map(check=>check.type+' '+pct(check.threshold)).join(' · ')}</p>
        {chosen.settings.instructions&&<p>{chosen.settings.instructions}</p>}
        <label><input type="checkbox" checked={confirm} onChange={event=>setConfirm(event.target.checked)}/>
          I confirm the marked regions match the current assets and layout</label>
        <button className="outline" disabled={busy} onClick={apply}>Apply to this draft</button>
        <form onSubmit={event=>{
          event.preventDefault()
          const name=new FormData(event.currentTarget).get('campaign')
          void perform(async()=>{
            const result=await reviewRequest<{id:string}>('campaigns',{name,template:chosen.name,version:chosen.version})
            location.assign(workspacePath('/?edit=latest#audit',result.id))
          })
        }}>
          <label>New campaign name <input name="campaign" required maxLength={160}/></label>
          <button className="primary" disabled={busy}>Start campaign with this workspace’s team</button>
        </form>
      </>}
    </div>}
  </details>
}
