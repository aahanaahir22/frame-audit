import assert from 'node:assert/strict'
import {mkdir,readFile} from 'node:fs/promises'
import {spawnSync} from 'node:child_process'
import {chromium,firefox,webkit} from 'playwright'

const origin=process.env.FRAME_TEST_ORIGIN||'http://127.0.0.1:4174'
const browserName=process.env.FRAME_BROWSER||'chromium'
const browserType={chromium,firefox,webkit}[browserName]
assert.ok(browserType,'Choose chromium, firefox or webkit.')
const chromiumOptions=browserName==='chromium'?{executablePath:process.env.FRAME_CHROMIUM_PATH,args:['--no-sandbox']}:{}
const browser=await browserType.launch(chromiumOptions)
const evidence=process.env.FRAME_PORTFOLIO_EVIDENCE
const errors=[]
if(evidence)await mkdir(evidence,{recursive:true})

try{
  const guest=await browser.newPage()
  await guest.goto(origin+'/review')
  await guest.getByRole('heading',{name:'Just exploring Frame Audit?'}).waitFor()
  await guest.getByText('This workspace is invite-only.',{exact:false}).waitFor()
  await guest.getByRole('link',{name:'Try the sample campaign'}).click()
  await guest.getByRole('button',{name:'Compare the Story fix'}).waitFor()
  assert.equal(await guest.getByLabel('Password',{exact:true}).count(),0)
  await guest.goto(origin+'/case-study')
  await guest.getByRole('heading',{name:'How Frame Audit works'}).waitFor()
  for(const stage of ['initial','ready']){
    const response=await guest.request.get(origin+'/case-study/results/'+stage)
    const cli=spawnSync(process.execPath,['scripts/frame-audit.ts','--fixture',stage],{encoding:'utf8'})
    assert.equal(cli.status,stage==='ready'?0:1)
    assert.deepEqual(await response.json(),JSON.parse(cli.stdout))
  }
  const sample=await guest.request.get(origin+'/night-signal-sample-receipt.zip')
  assert.equal(sample.status(),200)
  assert.equal((await sample.body()).subarray(0,2).toString(),'PK')
  await guest.goto(origin)
  await guest.getByLabel('Creative image file').setInputFiles({
    name:'my-guest-artwork.webp',mimeType:'image/webp',buffer:await readFile('public/night-signal.webp')
  })
  await guest.getByRole('heading',{name:'my-guest-artwork.webp'}).waitFor()
  await guest.waitForFunction(()=>new Promise((resolve,reject)=>{
    const request=indexedDB.open('frame-audit-v2')
    request.onerror=()=>reject(request.error)
    request.onsuccess=()=>{
      const db=request.result
      const get=db.transaction('audits').objectStore('audits').get('current')
      get.onsuccess=()=>{db.close();resolve(get.result?.name==='my-guest-artwork.webp')}
      get.onerror=()=>{db.close();reject(get.error)}
    }
  }))
  await guest.reload()
  await guest.getByRole('heading',{name:'my-guest-artwork.webp'}).waitFor()
  const exportDownload=guest.waitForEvent('download')
  await guest.getByRole('button',{name:'Export campaign report'}).click()
  assert.ok((await exportDownload).suggestedFilename().endsWith('.html'))
  await guest.goto(origin+'/review?demo=1')
  await guest.getByRole('button',{name:'Restart demo'}).click()
  await guest.waitForURL('**/?demo=1#audit')
  await guest.getByRole('button',{name:'Compare the Story fix'}).waitFor()
  await guest.goto(origin)
  await guest.getByRole('heading',{name:'my-guest-artwork.webp'}).waitFor()
  await guest.close()
  for(const [width,height] of [[320,600],[390,844],[768,900],[1024,768],[1440,960]]){
    const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce',hasTouch:width<768})
    page.on('pageerror',error=>errors.push(error.message))
    await page.goto(origin)
    const hero=page.getByRole('button',{name:/Try the sample campaign/})
    await hero.waitFor()
    assert.ok((await hero.boundingBox()).y<height,'The primary action is visible in the first viewport.')
    const initialPreview=page.locator('.projection-window')
    assert.ok((await initialPreview.boundingBox()).y<height,'The first artwork is visible in the first viewport.')
    assert.equal(await page.getByRole('region',{name:'Artwork workspace'}).count(),0)
    const projection=page.locator('.projection')
    await projection.getByRole('button',{name:'Preview repaired crop'}).press('Enter')
    await projection.getByText('Key details fit',{exact:false}).waitFor()
    await projection.getByRole('button',{name:'Show original'}).click()
    await projection.getByText('Key details cut off',{exact:false}).waitFor()
    await projection.getByRole('button',{name:'Preview Wide Pre-roll'}).click()
    await projection.getByText('Needs a wide design',{exact:false}).waitFor()
    await projection.getByRole('button',{name:'Preview alternate artwork'}).click()
    await projection.getByText('Key details fit',{exact:false}).waitFor()
    await hero.click()
    assert.equal(await page.getByRole('complementary',{name:'Placements',exact:true}).count(),0)
    const summary=page.locator('.release-summary')
    assert.match(await summary.innerText(),/4 Ready\s+1 Needs edit\s+1 Blocked/)
    await page.getByRole('button',{name:'Compare the Story fix'}).click()
    const slider=page.getByRole('slider',{name:'Suggested crop reveal'})
    await slider.press('End')
    assert.equal(await slider.inputValue(),'100')
    await page.getByRole('button',{name:'Original',exact:true}).click()
    assert.equal(await slider.inputValue(),'0')
    await page.getByRole('button',{name:'Suggested',exact:true}).click()
    if(evidence&&[390,768,1440].includes(width)){
      await slider.fill('50')
      await page.getByRole('region',{name:'Artwork workspace'}).scrollIntoViewIfNeeded()
      await page.screenshot({path:evidence+`/Frame_Audit_${{390:'Phone',768:'Tablet',1440:'Desktop'}[width]}.png`,animations:'disabled'})
    }
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`Inspector overflows at ${width}px`)
    await page.getByRole('button',{name:'Apply crop'}).click()
    assert.match(await summary.innerText(),/5 Ready\s+0 Needs edit\s+1 Blocked/)
    await page.getByRole('button',{name:'Undo',exact:true}).click()
    assert.match(await summary.innerText(),/4 Ready\s+1 Needs edit\s+1 Blocked/)
    await page.getByRole('button',{name:'Compare the Story fix'}).click()
    await page.getByRole('button',{name:'Apply crop'}).click()
    await page.getByRole('button',{name:'Preview the wide fix'}).click()
    await page.getByRole('img',{name:'Alternate wide artwork preview'}).waitFor()
    await page.getByRole('button',{name:'Assign this artwork'}).click()
    assert.match(await summary.innerText(),/6 Ready\s+0 Needs edit\s+0 Blocked/)
    await page.getByRole('button',{name:/Continue to simulated review/}).click()
    await page.waitForURL('**/review?demo=1&from=inspector')
    const submit=page.getByRole('button',{name:'Submit simulated revision',disabled:false})
    await submit.click()
    await page.getByRole('button',{name:'Approve as demo reviewer'}).waitFor()
    await page.getByRole('button',{name:'Approve as demo reviewer'}).press('Enter')
    await page.getByRole('button',{name:'Replace disclaimer artwork'}).click()
    await page.getByRole('region',{name:'Revision comparison'}).getByText('Original artwork changed.').waitFor()
    assert.match(await page.locator('.snapshot-grid').innerText(),/Revision 1 · Approved[\s\S]*Revision 2 · Draft/)
    await page.getByRole('link',{name:'Download sample receipt'}).waitFor()
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`Review overflows at ${width}px`)
    await page.getByRole('button',{name:'Restart demo'}).click()
    await page.waitForURL('**/?demo=1#audit')
    await page.getByRole('button',{name:'Compare the Story fix'}).waitFor()
    assert.match(await summary.innerText(),/4 Ready\s+1 Needs edit\s+1 Blocked/)
    await page.close()
    console.log(`${browserName} ${width}×${height}: two fixes, local handoff, approval, revision comparison and reset passed.`)
  }

  const page=await browser.newPage({viewport:{width:1280,height:900}})
  page.on('pageerror',error=>errors.push(error.message))
  await page.goto(origin)
  await page.getByRole('button',{name:'Preview Wide Pre-roll'}).click()
  await page.getByRole('button',{name:'Preview Vertical Story'}).click()
  await page.waitForFunction(()=>{
    const rect=document.querySelector('.hero-aperture')
    return rect&&Math.abs(Number(rect.getAttribute('width'))/Number(rect.getAttribute('height'))-9/16)<.001
  })
  await page.getByRole('button',{name:/Try the sample campaign/}).click()
  await page.getByRole('button',{name:'Show all placements and tools'}).click()
  await page.getByRole('button',{name:/Square Feed.*Ready/}).click()
  await page.getByRole('button',{name:/Portrait Feed.*Ready/}).click()
  await page.getByRole('button',{name:/Vertical Story.*Needs edit/}).click()
  await page.getByRole('button',{name:'Find best crop'}).click()
  await page.getByRole('button',{name:'Apply crop'}).click()
  assert.match(await page.locator('.release-summary').innerText(),/5 Ready/)
  assert.deepEqual(errors,[])
  console.log(`${browserName}: aperture completed after rapid selection changes. No uncaught page errors.`)
}finally{await browser.close()}
