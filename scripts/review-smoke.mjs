import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {chromium} from 'playwright'
import pg from 'pg'
import sharp from 'sharp'
import {batchDemo} from '../lib/fixture.ts'

const origin=process.env.FRAME_TEST_ORIGIN||'http://127.0.0.1:4174'
const executablePath=process.env.FRAME_CHROMIUM_PATH
const samples=process.env.FRAME_RECORD_DIR
const scope=process.env.FRAME_TEST_WORKSPACE
const scoped=path=>scope?path+(path.includes('?')?'&':'?')+'workspace='+scope:path
if(samples)await mkdir(samples,{recursive:true})
const browser=await chromium.launch({executablePath,args:['--no-sandbox']})
const marketerContext=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true})
const reviewerContext=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
const visitor=await browser.newContext()
const marketer=await marketerContext.newPage(),reviewer=await reviewerContext.newPage()
const runtimeErrors=[]
marketer.on('pageerror',e=>runtimeErrors.push(e.message));reviewer.on('pageerror',e=>runtimeErrors.push(e.message))
const picture=async(page,number)=>{if(samples)await page.screenshot({path:samples+'/'+number+'.png',animations:'disabled'})}
const send=(persona,path,data)=>persona.request.post(origin+scoped('/api/review/'+path),{data,headers:{origin}})
const get=(persona,path)=>persona.request.get(origin+scoped('/api/review/'+path))
const wait=(page,name)=>page.getByRole('button',{name,exact:true}).waitFor({timeout:20000})
const stringHash=b=>createHash('sha256').update(b).digest('hex')
async function storeArtwork(persona,bytes,workspace){
  const digest=stringHash(bytes)
  const path='artwork/'+digest
  const scope=workspace?'?workspace='+workspace:''
  if(!(await (await get(persona,path+'/exists'+scope)).json()).exists){
    const part=await persona.request.post(origin+scoped('/api/review/'+path+'/0'+scope),
      {data:bytes,headers:{origin,'Content-Type':'application/octet-stream'}})
    assert.equal(part.status(),200)
    assert.equal((await send(persona,path+'/finish'+scope,{parts:1})).status(),200)
  }
  return '/api/review/'+path
}

try{
  await marketer.goto(origin)
  await marketer.getByRole('button',{name:/Try the sample campaign/}).click()
  assert.match(await marketer.locator('.release-summary').innerText(),/4 Ready\s+1 Needs edit\s+1 Blocked/)
  await picture(marketer,'00-night-signal')
  await marketer.getByRole('button',{name:'Show all placements and tools'}).click()
  const reported=marketer.waitForEvent('download')
  await marketer.getByRole('button',{name:'Export campaign report'}).click()
  const report=await readFile(await (await reported).path(),'utf8')
  const embedded=JSON.parse(report.match(/<script type="application\/json" id="frame-audit-result">([\s\S]*?)<\/script>/)[1])
  const cli=spawnSync(process.execPath,['scripts/frame-audit.ts','--fixture','initial'],{encoding:'utf8'})
  assert.equal(cli.status,1);assert.deepEqual(embedded,JSON.parse(cli.stdout))
  console.log('Public audit and CLI match.')

  await marketer.goto(origin+scoped('/review?editor=1'))
  await marketer.getByLabel('Workspace email').fill(process.env.FRAME_TEST_MARKETER_EMAIL||'marketer@frame-audit.example')
  await marketer.getByLabel('Password',{exact:true}).fill(process.env.FRAME_TEST_MARKETER||'local-marketer-test')
  await marketer.getByRole('button',{name:'Sign in',exact:true}).click()
  await marketer.waitForURL(/edit=latest.*#audit/)
  const campaign=batchDemo()
  for(const asset of campaign.assets)asset.src=await storeArtwork(marketerContext,await readFile('public'+asset.src))
  assert.equal((await send(marketerContext,'revisions',{workspace:campaign})).status(),200)
  await marketer.getByRole('button',{name:'Load latest revision'}).click()
  await marketer.getByRole('button',{name:/Vertical Story .*Needs edit/}).click()
  assert.equal(await marketer.getByRole('button',{name:'Submit for review'}).isDisabled(),true)
  await marketer.getByRole('button',{name:'Find best crop'}).click()
  await picture(marketer,'00b-smart-crop')
  await marketer.getByRole('button',{name:'Apply crop'}).click()
  await marketer.getByRole('button',{name:/Wide Pre-roll .*Blocked/}).click()
  await marketer.getByRole('button',{name:'Assign redesigned creative'}).click()
  await marketer.getByRole('status').filter({hasText:'Ready for review'}).waitFor()
  await picture(marketer,'01-creative')

  await marketer.getByRole('button',{name:'Submit for review'}).click()
  await marketer.getByText('Revision 1 · In review',{exact:true}).waitFor({timeout:45000})
  const history=await (await get(marketerContext,'revisions')).json()
  const first=history.revisions[0]
  assert.equal(first.status,'In review')
  assert.equal((await get(visitor,'revisions/'+first.id)).status(),401)
  assert.equal((await send(visitor,'revisions/'+first.id+'/decision',{kind:'approve',requestId:randomUUID()})).status(),401)
  assert.equal((await send(marketerContext,'revisions/'+first.id+'/decision',{kind:'approve',requestId:randomUUID()})).status(),403)
  assert.equal((await send(marketerContext,'revisions/'+first.id+'/submit',{hash:first.hash})).status(),200)
  assert.equal((await (await get(marketerContext,'revisions')).json()).revisions.length,1)
  const evidence='/revisions/'+first.id+'/wide-preroll/applied'
  const retained=stringHash(await (await get(marketerContext,evidence.slice(1))).body())
  await picture(marketer,'02-submitted')

  await reviewer.goto(origin+scoped('/review?revision='+first.id))
  await reviewer.getByLabel('Workspace email').fill(process.env.FRAME_TEST_REVIEWER_EMAIL||'reviewer@frame-audit.example')
  await reviewer.getByLabel('Password',{exact:true}).fill(process.env.FRAME_TEST_REVIEWER||'local-reviewer-test')
  await reviewer.getByRole('button',{name:'Sign in',exact:true}).click()
  await wait(reviewer,'Approve revision')
  assert.equal(await reviewer.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  assert.equal((await send(reviewerContext,'revisions/'+first.id+'/submit',{hash:first.hash})).status(),403)
  await reviewer.getByRole('button',{name:'Original crop'}).click()
  await reviewer.getByRole('img',{name:/before artwork/}).waitFor()
  await reviewer.getByRole('button',{name:'Applied crop'}).click()
  await picture(reviewer,'03-review')
  await reviewer.getByRole('button',{name:/LUMA PHASE offer/}).click()
  await reviewer.getByRole('textbox',{name:'Comment'}).fill('Confirm that the offer stays fully visible.')
  await reviewer.getByLabel('Block approval until resolved').check()
  await reviewer.getByRole('button',{name:'Add feedback'}).click()
  await reviewer.getByText('Resolve open blocking feedback before approval.').waitFor()
  assert.equal((await send(reviewerContext,'revisions/'+first.id+'/decision',{kind:'approve',requestId:randomUUID()})).status(),409)
  const annotated=(await (await get(reviewerContext,'revisions/'+first.id)).json()).revision.comments[0]
  assert.equal(annotated.regionId,'offer')
  assert.equal((await send(marketerContext,'revisions/'+first.id+'/resolve-comment',{comment:annotated.id})).status(),403)
  await reviewer.getByRole('button',{name:'Resolve feedback'}).click()
  await reviewer.getByRole('button',{name:'Approve revision',disabled:false}).focus()
  await reviewer.keyboard.press('Enter')
  await reviewer.locator('.revision-detail').getByText('Approved',{exact:true}).waitFor()
  await picture(reviewer,'04-approved')
  const packPath='revisions/'+first.id+'/launch-pack'
  assert.equal((await get(visitor,packPath)).status(),401)
  const pack=await get(reviewerContext,packPath)
  assert.equal(pack.status(),200)
  const duplicate=await get(marketerContext,packPath)
  assert.equal(pack.headers()['x-frame-audit-export'],duplicate.headers()['x-frame-audit-export'])
  assert.equal(stringHash(await pack.body()),stringHash(await duplicate.body()))
  if(samples&&process.env.FRAME_RECEIPT_TEST_PUBLIC){
    const archive=samples+'/approved-launch-pack.zip'
    const extracted=samples+'/launch-pack'
    await writeFile(archive,await pack.body())
    const unzip=spawnSync('unzip',['-oq',archive,'-d',extracted],{encoding:'utf8'})
    assert.equal(unzip.status,0,unzip.stderr)
    await writeFile(samples+'/public-key.b64',process.env.FRAME_RECEIPT_TEST_PUBLIC+'\n')
    const verifyLaunch=(revision)=>spawnSync(process.execPath,['scripts/verify-launch-pack.ts',extracted,revision,samples+'/public-key.b64'],{encoding:'utf8'})
    assert.equal(verifyLaunch(first.id).status,0,verifyLaunch(first.id).stderr)
    assert.equal(verifyLaunch(randomUUID()).status,1)
    const manifest=JSON.parse(await readFile(extracted+'/manifest.json','utf8'))
    const file=extracted+'/'+manifest.payload.outputs[0].path
    const original=await readFile(file)
    await writeFile(file,Buffer.alloc(12))
    assert.equal(verifyLaunch(first.id).status,1)
    await writeFile(file,original)
    manifest.payload.outputs[0].width++
    await writeFile(extracted+'/manifest.json',JSON.stringify(manifest))
    assert.equal(verifyLaunch(first.id).status,1)
    assert.equal(spawnSync('unzip',['-oq',archive,'-d',extracted]).status,0)
    console.log('Launch pack verified. Changed artwork, changed manifest, and the wrong revision were rejected.')
  }
  const receiptPath='revisions/'+first.id+'/receipt/'
  assert.equal((await get(visitor,receiptPath+'json')).status(),401)
  const receipt=await (await get(reviewerContext,receiptPath+'json')).json()
  assert.equal(receipt.payload.revision.id,first.id)
  assert.equal(receipt.payload.audit.placements.length,6)
  assert.equal(receipt.payload.artwork.length,3)
  const html=await (await get(reviewerContext,receiptPath+'html')).text()
  assert.equal((html.match(/data:image\/jpeg;base64,/g)||[]).length,12)
  if(samples&&process.env.FRAME_RECEIPT_TEST_PUBLIC){
    await writeFile(samples+'/Frame_Audit_Sample_Receipt.html',html)
    await writeFile(samples+'/receipt.json',JSON.stringify(receipt,null,2)+'\n')
    await writeFile(samples+'/public-key.b64',process.env.FRAME_RECEIPT_TEST_PUBLIC+'\n')
    await mkdir(samples+'/artwork',{recursive:true})
    for(const file of receipt.payload.artwork){
      const part=await get(reviewerContext,'artwork/'+file.sha256+'/bytes/0')
      assert.equal(part.status(),200)
      await writeFile(samples+'/artwork/'+file.sha256,await part.body())
    }
    const verify=(id)=>spawnSync(process.execPath,['scripts/verify-receipt.ts',samples+'/receipt.json',
      id,samples+'/artwork',samples+'/public-key.b64'],{encoding:'utf8'})
    assert.equal(verify(first.id).status,0)
    assert.equal(verify(randomUUID()).status,1)
    const filename=samples+'/artwork/'+receipt.payload.artwork[0].sha256
    const bytes=await readFile(filename)
    await writeFile(filename,Buffer.alloc(16))
    assert.equal(verify(first.id).status,1)
    await writeFile(filename,bytes)
    console.log('Signed receipt verified. Wrong revision and altered image each failed the CI command.')
  }
  if(process.env.DATABASE_URL&&!scope){
    const pool=new pg.Pool({connectionString:process.env.DATABASE_URL})
    const invitee=await browser.newContext()
    try{
      await pool.query("insert into fa_campaigns(id,name) values('qa-isolation','Isolation workspace') on conflict do nothing")
      const invited=await send(marketerContext,'members/invite',{email:'qa-invited@frame-audit.example',role:'reviewer'})
      assert.equal(invited.status(),200)
      const token=(await invited.json()).token
      const accepted=await send(invitee,'invites/accept',{token,name:'QA Invited Reviewer',password:'local-invited-test'})
      assert.equal(accepted.status(),200)
      assert.equal((await send(invitee,'invites/accept',{token,name:'QA Invited Reviewer',password:'local-invited-test'})).status(),410)
      assert.equal((await send(invitee,'login',{member:'qa-invited@frame-audit.example',password:'local-invited-test'})).status(),200)
      const identity=(await (await get(invitee,'session')).json()).person
      assert.equal(identity.name,'QA Invited Reviewer')
      await pool.query("insert into fa_members values('qa-isolation',$1,'reviewer',false)",[identity.id])
      assert.equal((await get(invitee,evidence.slice(1))).status(),200)
      assert.equal((await get(invitee,evidence.slice(1)+'?workspace=qa-isolation')).status(),404)
      assert.equal((await get(reviewerContext,evidence.slice(1)+'?workspace=qa-isolation')).status(),403)
      assert.equal((await send(marketerContext,'members/update',{id:identity.id,role:'revoke'})).status(),200)
      assert.equal((await get(invitee,evidence.slice(1))).status(),403)
      assert.equal((await get(invitee,'artwork/'+receipt.payload.artwork[0].sha256)).status(),403)
      assert.equal((await get(invitee,receiptPath+'json')).status(),403)
      assert.equal((await send(invitee,'revisions/'+first.id+'/decision',{kind:'approve',requestId:randomUUID()})).status(),403)
      await send(invitee,'logout',{})
      assert.equal((await get(invitee,'revisions?workspace=qa-isolation')).status(),401)
      console.log('Invitation replay rejected. Cross-workspace and revoked evidence, artwork, receipts and decisions were denied.')
    }finally{await pool.end();await invitee.close()}
  }
  console.log('Separate browser reviewer approved Revision 1; anonymous and wrong-role mutations were rejected.')

  await marketer.reload()
  await marketer.getByText('Revision 1 · Approved',{exact:true}).waitFor()
  await marketer.getByRole('button',{name:/Wide Pre-roll .*Ready/}).click()
  const chooser=marketer.waitForEvent('filechooser')
  await marketer.getByRole('button',{name:'Replace artwork',exact:true}).click()
  await (await chooser).setFiles({name:'revised-disclaimer.png',mimeType:'image/png',buffer:await sharp('public/night-signal-disclaimer.webp').png().toBuffer()})
  await marketer.getByText('Revision 2 · Draft',{exact:true}).waitFor({timeout:30000})
  const history2=await (await get(marketerContext,'revisions')).json()
  const second=history2.revisions[0]
  assert.equal(second.status,'Draft')
  assert.equal((await get(marketerContext,'revisions/'+second.id+'/launch-pack')).status(),409)
  assert.equal((await get(reviewerContext,'revisions/'+second.id+'/launch-pack')).status(),404)
  assert.equal(history2.revisions[1].status,'Approved')
  assert.equal((await get(reviewerContext,'revisions/'+second.id)).status(),404)
  const fresh=await (await get(marketerContext,'revisions/'+second.id)).json()
  const newImage=fresh.revision.workspace.assets.find(a=>a.id==='wide-redesign').src
  assert.equal((await reviewerContext.request.get(origin+scoped(newImage))).status(),404)
  assert.equal(stringHash(await (await get(reviewerContext,evidence.slice(1))).body()),retained)
  await picture(marketer,'05-next-draft')
  const comparisonPage=await marketerContext.newPage()
  await comparisonPage.goto(origin+scoped('/review?revision='+second.id))
  await comparisonPage.getByRole('button',{name:'Compare revisions'}).click()
  await comparisonPage.getByText('Original artwork changed.',{exact:true}).waitFor()
  assert.match(await comparisonPage.locator('.snapshot-grid').innerText(),/Revision 1 · Approved[\s\S]*Revision 2 · Draft/)
  await comparisonPage.close()

  await marketer.getByRole('button',{name:/Square Feed .*Ready/}).click()
  await marketer.getByText('Placement rule · v1.0').click()
  const savedRule=marketer.waitForResponse(r=>new URL(r.url()).pathname==='/api/review/revisions'&&r.request().method()==='POST')
  await marketer.getByLabel('Pin a placement rule').selectOption('square-feed@1.1')
  assert.equal((await savedRule).status(),200)
  await marketer.getByText('Revision 2 saved.',{exact:true}).waitFor()
  const old=await (await get(reviewerContext,'revisions/'+first.id)).json()
  assert.equal(old.revision.workspace.placements.find(p=>p.rule.id==='square-feed').rule.version,'1.0')
  assert.equal(old.revision.status,'Approved')
  assert.equal(old.revision.decision.by.id,(await (await get(reviewerContext,'session')).json()).person.id)
  const updated=await (await get(marketerContext,'revisions/'+second.id)).json()
  assert.equal(updated.revision.workspace.placements.find(p=>p.rule.id==='square-feed').rule.version,'1.1')
  assert.match(updated.revision.changes.join(' '),/artwork replaced.*|artwork changed/)
  await reviewer.goto(origin+scoped('/review?revision='+first.id))
  await reviewer.locator('.revision-detail').getByText('Approved',{exact:true}).waitFor()
  await reviewer.getByRole('button',{name:/Square Feed/}).click()
  await reviewer.getByText('Pinned rule · v1.0').click()
  await picture(reviewer,'06-history')
  console.log('Revision 2 is separate, draft access is private, the new rule is pinned, and the old evidence bytes match.')

  const stale=structuredClone(updated.revision.workspace)
  stale.name+=' stale edit'
  const staleResponse=await send(marketerContext,'revisions',{workspace:stale,base:{id:second.id,hash:second.hash}})
  assert.equal(staleResponse.status(),409)
  assert.equal((await staleResponse.json()).current.hash,updated.revision.hash)
  const submitted=await send(marketerContext,'revisions/'+second.id+'/submit',{hash:updated.revision.hash})
  assert.equal(submitted.status(),200)
  if(process.env.DATABASE_URL&&!scope){
    const marketerId=(await (await get(marketerContext,'session')).json()).person.id
    assert.equal((await send(marketerContext,'members/update',{id:marketerId,role:'reviewer'})).status(),200)
    assert.equal((await send(marketerContext,'revisions/'+second.id+'/decision',{kind:'approve',requestId:randomUUID()})).status(),403)
    assert.equal((await send(marketerContext,'members/update',{id:marketerId,role:'marketer'})).status(),200)
    console.log('Stale draft and self-approval after a role change were rejected.')
  }
  const requestA={kind:'approve',requestId:randomUUID()}
  const requestB={kind:'request_changes',reason:'Increase disclaimer contrast before publication.',requestId:randomUUID()}
  const url='revisions/'+second.id+'/decision'
  const responses=await Promise.all([send(reviewerContext,url,requestA),send(reviewerContext,url,requestB)])
  assert.deepEqual(responses.map(r=>r.status()).sort(),[200,409])
  const loser=await responses.find(r=>r.status()===409).json()
  assert.ok(['Approved','Changes requested'].includes(loser.current.status))
  const winner=responses[0].status()===200?requestA:requestB
  assert.equal((await send(reviewerContext,url,winner)).status(),200)
  assert.equal((await send(reviewerContext,url,{kind:'request_changes',reason:' ',requestId:randomUUID()})).status(),400)
  const templateSettings={name:'Story launch',instructions:'Box the offer and disclaimer.',placements:[{id:'vertical-story',version:'1.0'}],checks:[{type:'Offer',threshold:.95}]}
  assert.equal((await send(reviewerContext,'templates',templateSettings)).status(),403)
  const savedTemplate=await send(marketerContext,'templates',templateSettings)
  assert.equal(savedTemplate.status(),200)
  const secondCampaign=await send(marketerContext,'campaigns',{name:'Second campaign',template:'Story launch',version:1})
  assert.equal(secondCampaign.status(),201)
  const newWorkspace=(await secondCampaign.json()).id
  const campaignRevisions=await (await get(marketerContext,'revisions?workspace='+newWorkspace)).json()
  const campaignDraft=campaignRevisions.revisions[0]
  assert.equal(campaignDraft.status,'Draft')
  const readDraft=()=>get(marketerContext,'revisions/'+campaignDraft.id+'?workspace='+newWorkspace)
  assert.equal((await (await readDraft()).json()).revision.workspace.template.checks[0].threshold,.95)
  const editTemplate=await send(marketerContext,'templates',{...templateSettings,checks:[{type:'Offer',threshold:.99}]})
  assert.equal((await editTemplate.json()).template.version,2)
  const newDraft=(await (await readDraft()).json()).revision
  assert.equal(newDraft.workspace.template.checks[0].threshold,.95)
  const secondArtwork=await storeArtwork(marketerContext,await readFile('public/night-signal-wide.webp'),newWorkspace)
  newDraft.workspace.assets=[{id:'new-art',name:'Second campaign creative',src:secondArtwork,w:1000,h:1000,regions:[]}]
  newDraft.workspace.placements[0].assetId='new-art'
  const saveSecond=async hash=>await send(marketerContext,'revisions?workspace='+newWorkspace,
    {workspace:newDraft.workspace,base:{id:campaignDraft.id,hash}})
  const unmarked=(await (await saveSecond(campaignDraft.hash)).json()).revision
  const submitSecond='revisions/'+campaignDraft.id+'/submit?workspace='+newWorkspace
  assert.equal((await send(marketerContext,submitSecond,{hash:unmarked.hash})).status(),422)
  newDraft.workspace.assets[0].regions=[{id:'offer-2',name:'New offer',type:'Offer',required:true,x:.44,y:.30,w:.1,h:.10}]
  const marked=(await (await saveSecond(unmarked.hash)).json()).revision
  assert.equal((await send(marketerContext,submitSecond,{hash:marked.hash})).status(),200)
  console.log('Second campaign used its pinned template with new artwork. Submission required a confirmed offer region.')
  await marketer.goto(origin+'/review/evaluation')
  await marketer.getByRole('heading',{name:'Release gate results'}).waitFor()
  await picture(marketer,'07-evaluation')
  assert.deepEqual(runtimeErrors,[])
  console.log('Exactly one competing decision won; its retry was idempotent. Two-browser workflow verified.')
}finally{await browser.close()}
