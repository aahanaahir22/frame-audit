import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {chromium} from 'playwright'

const origin=process.env.FRAME_TEST_ORIGIN||'http://127.0.0.1:4174'
const browser=await chromium.launch({executablePath:process.env.FRAME_CHROMIUM_PATH,args:['--no-sandbox']})
try{
  const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.goto(origin)
  await page.getByRole('button',{name:'Audit your campaign'}).press('Enter')
  await page.getByRole('button',{name:'Load three sample creatives'}).click()
  const matrix=page.getByRole('table',{name:'Creative assignments and placement checks'})
  await matrix.getByText('Needs a crop fix',{exact:true}).waitFor()
  assert.equal(await matrix.getByText('Needs different artwork',{exact:true}).count(),1)
  assert.equal(await matrix.getByText('Ready',{exact:true}).count(),4)
  await matrix.getByRole('button',{name:'Inspect Vertical Story · NIGHT SIGNAL / Original'}).press('Enter')
  await page.getByRole('button',{name:'Find best crop'}).click()
  await page.getByRole('button',{name:'Apply crop'}).click()
  assert.equal(await matrix.getByText('Needs a crop fix',{exact:true}).count(),0)
  assert.equal(await matrix.getByText('Needs different artwork',{exact:true}).count(),1)
  await page.getByRole('button',{name:'Undo',exact:true}).click()
  await matrix.getByText('Needs a crop fix',{exact:true}).waitFor()
  for(const width of [768,390,1440]){
    await page.setViewportSize({width,height:844})
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
    assert.equal(await page.getByRole('table',{name:'Creative assignments and placement checks'}).isVisible(),width>900)
    assert.equal(await page.getByRole('list',{name:'Placement assignments'}).isVisible(),width<=900)
  }

  await page.reload()
  await page.getByRole('button',{name:'Audit your campaign'}).click()
  const upload=page.getByLabel('Batch creative files')
  const files=['public/night-signal.webp','public/night-signal-wide.webp','public/night-signal-disclaimer.webp']
  const payloads=await Promise.all(files.map(async path=>({name:path.split('/').at(-1),mimeType:'image/webp',buffer:await readFile(path)})))
  await upload.setInputFiles([...payloads,{name:'broken.webp',mimeType:'image/webp',buffer:Buffer.from('wrong file')}])
  const uploads=page.getByRole('list',{name:'Upload results'})
  await uploads.getByText(/file contents do not match/).waitFor()
  assert.equal(await uploads.getByText('Added',{exact:false}).count(),3)
  await upload.setInputFiles(files)
  await uploads.getByText('Duplicate file skipped',{exact:false}).last().waitFor()
  assert.equal(await uploads.getByText('Duplicate file skipped',{exact:false}).count(),3)
  assert.deepEqual(errors,[])
  console.log('Batch matrix, Smart Crop, Undo, mixed upload, retry and 390/768/1440 px layouts verified in Chromium.')
}finally{await browser.close()}
