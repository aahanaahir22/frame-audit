import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {verifyLaunchPack} from '../lib/review/launch-pack.ts'

try{
  const [directory,revision,publicKey]=process.argv.slice(2)
  if(!directory||!revision||!publicKey)throw new Error('Usage: npm run launch:verify -- <extracted-directory> <revision-id> <trusted-public-key-file>')
  const manifest=JSON.parse(await readFile(join(directory,'manifest.json'),'utf8'))
  const receipt=await readFile(join(directory,'receipt.json'))
  const key=(await readFile(publicKey,'utf8')).trim()
  console.log(JSON.stringify(await verifyLaunchPack(manifest,receipt,revision,key,path=>readFile(join(directory,path))),null,2))
}catch(error){
  console.error((error as Error).message)
  process.exitCode=1
}
