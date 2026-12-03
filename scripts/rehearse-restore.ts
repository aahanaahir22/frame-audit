import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {Pool} from 'pg'
import {getMigrations} from 'better-auth/db/migration'
import {authOptions} from '../lib/review/auth.ts'
import {schema,workspaceSchema} from '../lib/review/schema.ts'

const sourceUrl=process.env.DATABASE_URL
const targetUrl=process.env.FRAME_RESTORE_DATABASE_URL
const campaign=process.argv[2]
if(!sourceUrl||!targetUrl||!campaign||sourceUrl===targetUrl)throw new Error('Set separate source and disposable restore database URLs and pass a workspace ID.')
const source=new Pool({connectionString:sourceUrl})
const target=new Pool({connectionString:targetUrl})
const targetClient=await target.connect()
try{
  const sourceDb=(await source.query('select current_database() as name')).rows[0].name
  const targetDb=(await targetClient.query('select current_database() as name')).rows[0].name
  if(sourceDb===targetDb||!/restore|rehearsal/.test(targetDb))throw new Error('Use a distinct disposable restore or rehearsal database.')
  const check=await targetClient.query("select to_regclass('fa_revisions') is not null as initialized")
  if(check.rows[0].initialized)throw new Error('Use an empty disposable restore database.')
  const schemaWithoutDefault=schema.replace("insert into fa_campaigns values ('night-signal') on conflict do nothing;","")
  await (await getMigrations(authOptions(target))).runMigrations()
  await targetClient.query('begin')
  await targetClient.query(schemaWithoutDefault)
  await targetClient.query(workspaceSchema)
  const tables=[
    ['fa_campaigns','id=$1'],
    ['"user"',`id in (select user_id from fa_members where campaign=$1
      union select submitted_by from fa_revisions where campaign=$1
      union select edited_by from fa_revisions where campaign=$1
      union select d.actor from fa_revision_decisions d join fa_revisions r on d.revision=r.id where r.campaign=$1)`],
    ['fa_members','campaign=$1'],
    ['fa_artwork','campaign=$1'],
    ['fa_revisions','campaign=$1'],
    ['fa_revision_decisions','revision in (select id from fa_revisions where campaign=$1)'],
    ['fa_evidence','revision in (select id from fa_revisions where campaign=$1)']
  ]
  for(const [table,where] of tables){
    const data=await source.query(`select coalesce(json_agg(t),'[]'::json) as rows from ${table} t where ${where}`,[campaign])
    const rows=data.rows[0].rows
    const restored=await targetClient.query(`insert into ${table} select * from json_populate_recordset(null::${table},$1::json)`,[JSON.stringify(rows)])
    assert.equal(restored.rowCount,rows.length)
  }
  const history=await targetClient.query(`select r.id,r.workspace,d.kind
    from fa_revisions r join fa_revision_decisions d on r.id=d.revision where r.campaign=$1 order by r.number`,[campaign])
  const approved=history.rows.find(row=>row.kind==='approve')
  assert.ok(approved,'Restore fixture must contain an approved revision.')
  const original=await source.query('select placement,kind,jpeg from fa_evidence where revision=$1 order by placement,kind',[approved.id])
  const restored=await targetClient.query('select placement,kind,jpeg from fa_evidence where revision=$1 order by placement,kind',[approved.id])
  assert.equal(restored.rowCount,12)
  assert.deepEqual(restored.rows,original.rows)
  for(const asset of approved.workspace.assets){
    const digest=asset.src.split('/').at(-1)
    const file=await targetClient.query('select bytes from fa_artwork where campaign=$1 and hash=$2',[campaign,digest])
    assert.equal(createHash('sha256').update(file.rows[0].bytes).digest('hex'),digest)
  }
  await targetClient.query('commit')
  console.log('Restored the approved revision, decision and 12 byte-identical previews to a disposable database. Original artwork hashes match.')
}catch(error){
  await targetClient.query('rollback')
  throw error
}finally{targetClient.release();await source.end();await target.end()}
