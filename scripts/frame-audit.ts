import { readFile } from 'node:fs/promises'
import {auditCampaign,type Campaign} from '../lib/batch.ts'
import {demoAt,type FixtureStage} from '../lib/fixture.ts'

const [, , option, value, ...rest] = process.argv
if(option==='--help'||!option){
  console.log('Usage: npm run --silent audit -- --fixture initial|repair|ready\n       npm run --silent audit -- --input campaign.json\nExit codes: 0 ready, 1 gate failed, 2 invalid input.')
  process.exit(option?0:2)
}
try{
  let campaign:Campaign
  if(option==='--input'&&value&&!rest.length){
    campaign=JSON.parse(await readFile(value,'utf8'))
  }else if(option==='--fixture'&&['initial','repair','ready'].includes(value)&&!rest.length){
    campaign=demoAt(value as FixtureStage)
  }else throw new Error('Use --fixture initial|repair|ready or --input campaign.json.')
  const batch=auditCampaign(campaign)
  console.log(JSON.stringify(batch,null,2))
  process.exitCode=batch.summary.verdict==='Ready for review'?0:1
}catch(error){
  console.error(JSON.stringify({error:(error as Error).message}))
  process.exitCode=2
}
