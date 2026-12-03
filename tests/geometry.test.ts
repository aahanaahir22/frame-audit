import assert from 'node:assert/strict'
import test from 'node:test'
import {checks,dragCrop,getCrop,initial,measure,placements,sample,unionArea} from '../lib/audit.ts'
const [feed,vertical,landscape]=placements

test('square fits all three regions, vertical clips the date, landscape obscures the CTA',()=>{
  assert.deepEqual(checks(sample,feed,initial).map(r=>r.pass),[true,true,true])
  const [artist,date,verticalCta]=checks(sample,vertical,initial)
  assert.ok(artist.pass&&verticalCta.pass)
  assert.ok(date.clipped>0&&date.covered===0)
  const [landscapeArtist,landscapeDate,cta]=checks(sample,landscape,initial)
  assert.ok(landscapeArtist.pass&&landscapeDate.pass)
  assert.equal(cta.covered,1)
  assert.equal(cta.clipped,0)
})
test('dragging the art resolves both faults and leaves the original evidence intact',()=>{
  const horizontal=dragCrop(sample,vertical,initial,96,0)
  const up=dragCrop(sample,landscape,initial,0,-110)
  assert.ok(checks(sample,vertical,horizontal).every(r=>r.pass))
  assert.ok(checks(sample,landscape,up).every(r=>r.pass))
  assert.ok(checks(sample,vertical,initial).some(row=>!row.pass))
  assert.ok(checks(sample,landscape,initial).some(row=>!row.pass))
})
test('overlapping occluders are counted once inside the crop and preserve both failure reasons',()=>{
  const a={x:.05,y:0,w:.2,h:1}
  const b={x:.15,y:0,w:.2,h:1}
  assert.ok(Math.abs(unionArea([a,b])-.3)<1e-8)
  const row=measure({id:'detail',name:'Detail',x:-20,y:0,w:100,h:100},{x:0,y:0,w:100,h:100},[a,b])
  assert.ok(Math.abs(row.clipped-.2)<1e-8)
  assert.equal(row.covered,.3)
  assert.equal(row.visible,.5)
  assert.equal(row.pass,false)
})
test('pan is clamped at image edges and zoom keeps the requested placement ratio',()=>{
  const pan=dragCrop({w:1100,h:850},vertical,{x:.5,y:.5,zoom:2},10000,-10000)
  assert.deepEqual(pan,{x:0,y:1,zoom:2})
  const crop=getCrop({w:1100,h:850},vertical,pan)
  assert.equal(crop.x,0)
  assert.equal(crop.y+crop.h,850)
  assert.equal(crop.w/crop.h,9/16)
})
