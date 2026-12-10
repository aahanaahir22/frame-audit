import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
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
    await hero.click()
    const summary=page.locator('.release-summary')
    assert.match(await summary.innerText(),/4 Ready\s+1 Needs edit\s+1 Blocked/)
    await page.getByRole('button',{name:'Compare the Story fix'}).click()
    const slider=page.getByRole('slider',{name:'Suggested crop reveal'})
    await slider.press('End')
    assert.equal(await slider.inputValue(),'100')
    await page.getByRole('button',{name:'Original',exact:true}).click()
    assert.equal(await slider.inputValue(),'0')
    await page.getByRole('button',{name:'Suggested',exact:true}).click()
    if(evidence&&[390,768,1440].includes(width)&&browserName==='chromium'){
      await slider.fill('50')
      await page.getByRole('region',{name:'Artwork workspace'}).scrollIntoViewIfNeeded()
      await page.screenshot({path:evidence+`/Frame_Audit_${{390:'Phone',768:'Tablet',1440:'Desktop'}[width]}.png`,animations:'disabled'})
    }
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`Inspector overflows at ${width}px`)
    await page.getByRole('button',{name:'Apply crop'}).click()
    assert.match(await summary.innerText(),/5 Ready\s+0 Needs edit\s+1 Blocked/)
    await page.getByRole('button',{name:'Preview the wide fix'}).click()
    await page.getByRole('img',{name:'Alternate wide artwork preview'}).waitFor()
    await page.getByRole('button',{name:'Assign this artwork'}).click()
    assert.match(await summary.innerText(),/6 Ready\s+0 Needs edit\s+0 Blocked/)
    await page.getByRole('button',{name:/Continue to simulated review/}).click()
    const submit=page.getByRole('button',{name:'Submit simulated revision'})
    await page.getByRole('button',{name:'Submit simulated revision',disabled:false}).focus()
    await submit.press('Enter')
    await page.getByRole('button',{name:'Approve as demo reviewer'}).press('Enter')
    await page.getByRole('button',{name:'Replace disclaimer artwork'}).click()
    await page.getByRole('region',{name:'Revision comparison'}).getByText('Original artwork changed.').waitFor()
    assert.match(await page.locator('.snapshot-grid').innerText(),/Revision 1 · Approved[\s\S]*Revision 2 · Draft/)
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`Review overflows at ${width}px`)
    await page.getByRole('button',{name:'Restart demo'}).click()
    await page.getByRole('button',{name:'Find best crop'}).waitFor()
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
  await page.getByRole('button',{name:/Square Feed.*Ready/}).click()
  await page.getByRole('button',{name:/Portrait Feed.*Ready/}).click()
  await page.getByRole('button',{name:/Vertical Story.*Needs edit/}).click()
  await page.getByRole('button',{name:'Find best crop'}).click()
  await page.getByRole('button',{name:'Apply crop'}).click()
  assert.match(await page.locator('.release-summary').innerText(),/5 Ready/)
  assert.deepEqual(errors,[])
  console.log(`${browserName}: aperture completed after rapid selection changes. No uncaught page errors.`)
}finally{await browser.close()}
