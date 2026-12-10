import {auditCampaign} from '../../../../lib/batch'
import {demoAt} from '../../../../lib/fixture'

export function generateStaticParams(){
  return [{stage:'initial'},{stage:'repair'},{stage:'ready'}]
}

export async function GET(_request:Request,{params}:{params:Promise<{stage:string}>}){
  const {stage}=await params
  if(stage!=='initial'&&stage!=='repair'&&stage!=='ready'){
    return Response.json({error:'Unknown sample stage.'},{status:404})
  }
  return Response.json(auditCampaign(demoAt(stage)))
}
