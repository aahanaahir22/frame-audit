import assert from 'node:assert/strict'
import {generateKeyPairSync} from 'node:crypto'
import {test} from 'node:test'
import {auditCampaign} from '../lib/batch.ts'
import {demo} from '../lib/fixture.ts'
import {createReceipt,sha256,stable,verifyReceipt} from '../lib/review/receipt.ts'
import type {DetailedRevision} from '../lib/review/model.ts'

test('signed approval cannot make an unresolved creative pass the launch gate',()=>{
  const {privateKey,publicKey}=generateKeyPairSync('ed25519')
  const previous=process.env.FRAME_RECEIPT_PRIVATE_KEY
  process.env.FRAME_RECEIPT_PRIVATE_KEY=privateKey.export({type:'pkcs8',format:'der'}).toString('base64')
  try{
    const workspace=demo()
    const audit=auditCampaign(workspace)
    const data:DetailedRevision={
      id:'release-candidate',hash:sha256(stable(workspace)),number:1,name:workspace.name,status:'Approved',verdict:audit.summary.verdict,
      createdAt:'2026-12-03T15:00:00Z',submittedAt:'2026-12-03T15:01:00Z',
      submittedBy:{id:'author',name:'QA Marketer',role:'marketer'},
      decision:{kind:'approve',by:{id:'reviewer',name:'QA Reviewer',role:'reviewer'},at:'2026-12-03T15:02:00Z',reason:null},
      changes:['Initial draft.'],workspace,audit,evidence:true
    }
    const receipt=createReceipt(data,'fixture')
    const publicKeyB64=publicKey.export({type:'spki',format:'der'}).toString('base64')
    assert.throws(()=>verifyReceipt(receipt,data.id,publicKeyB64,new Map()),/pinned placement audit did not pass/)
    receipt.payload.approval.at='2026-12-03T15:04:00Z'
    assert.throws(()=>verifyReceipt(receipt,data.id,publicKeyB64,new Map()),/signature did not match/)
  }finally{
    if(previous===undefined)delete process.env.FRAME_RECEIPT_PRIVATE_KEY
    else process.env.FRAME_RECEIPT_PRIVATE_KEY=previous
  }
})
