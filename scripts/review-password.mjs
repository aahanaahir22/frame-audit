import {randomBytes,scryptSync} from 'node:crypto'
const password=randomBytes(24).toString('base64url')
const salt=randomBytes(20).toString('hex')
console.log(JSON.stringify({password,hash:salt+':'+scryptSync(password,salt,64).toString('hex')}))
