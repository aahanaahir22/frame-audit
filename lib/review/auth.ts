import {scrypt as derive,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import {betterAuth,type BetterAuthOptions} from 'better-auth'
import {verifyPassword} from 'better-auth/crypto'
import type {Pool} from 'pg'

const scrypt=promisify(derive)

export function authOptions(database:Pool){
  const secret=process.env.BETTER_AUTH_SECRET
  if(!secret||secret.length<32)throw new Error('Configure BETTER_AUTH_SECRET before opening the review workspace.')
  return {
    database,secret,logger:{disabled:true},baseURL:process.env.BETTER_AUTH_URL??'https://frame-audit.vercel.app',
    basePath:'/api/review',
    trustedOrigins:(process.env.FRAME_REVIEW_ORIGINS??'').split(',').filter(Boolean),
    session:{expiresIn:60*60*8,updateAge:60*60,cookieCache:{enabled:false}},
    emailAndPassword:{enabled:true,autoSignIn:false,minPasswordLength:12,maxPasswordLength:128,
      password:{verify:async ({hash,password}:{hash:string,password:string})=>{
        const legacy=/^legacy:([a-f0-9]+):([a-f0-9]{128})$/.exec(hash)
        if(!legacy)return verifyPassword({hash,password})
        const actual=await scrypt(password,legacy[1],64) as Buffer
        return timingSafeEqual(actual,Buffer.from(legacy[2],'hex'))
      }}}
  } satisfies BetterAuthOptions
}
// Only the application routes invoke the adapter. Public registration stays closed.
export const createAuth=(database:Pool)=>betterAuth(authOptions(database))
