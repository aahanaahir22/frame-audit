import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {verifyReceipt,type Receipt} from '../lib/review/receipt.ts'

try{
  const [file,revision,artwork,key]=process.argv.slice(2)
  if(!file||!revision||!artwork||!key)throw new Error('Usage: npm run receipt:verify -- RECEIPT.json REVISION_ID ARTWORK_DIRECTORY PUBLIC_KEY.b64')
  const receipt=JSON.parse(readFileSync(file,'utf8')) as Receipt
  const hashes=receipt.payload.artwork.map(asset=>asset.sha256)
  if(hashes.some(hash=>!/^[a-f0-9]{64}$/.test(hash)))throw new Error('Invalid artwork hash in receipt.')
  const files=new Map(hashes.map(hash=>[hash,readFileSync(join(artwork,hash))]))
  console.log(JSON.stringify(verifyReceipt(receipt,revision,readFileSync(key,'utf8').trim(),files),null,2))
}catch(error){
  console.error(error instanceof Error?error.message:'Invalid release receipt.')
  process.exitCode=1
}
