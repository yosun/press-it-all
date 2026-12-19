import test from 'node:test'
import assert from 'node:assert/strict'
import {copyFile, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {setImmediate} from 'node:timers/promises'
import db from '../assets/manifest.json' with {type:'json'}
import {allAssets, chunks, getAsset} from '../tools/assets.mjs'
import {serve} from '../tools/dev.mjs'

const root = process.cwd()
const [[file]] = db.manifest['snd-can-52']
const bytes = await readFile('assets/data/'+file)
const cached = join('.cache','data',file)

// Keep the real starter, mirror and local cache untouched, including on failure.
test.beforeEach(async t => {
  await mkdir('.cache',{recursive:true})
  const dir = await mkdtemp(join(root,'.cache','tools-'))
  const mirror = process.env.PRESS_ASSET_DIR
  delete process.env.PRESS_ASSET_DIR
  process.chdir(dir)
  t.after(async () => {
    process.chdir(root)
    if (mirror !== undefined) process.env.PRESS_ASSET_DIR = mirror
    else delete process.env.PRESS_ASSET_DIR
    await rm(dir,{recursive:true,force:true})
  })
})

test('a corrupt cache entry is replaced by one verified download shared by concurrent requests', async t => {
  await mkdir('.cache/data',{recursive:true})
  await writeFile(cached,Buffer.alloc(bytes.length))
  const request = t.mock.method(globalThis,'fetch',async () => new Response(bytes))
  const result = getAsset(file)
  assert.equal(result,getAsset(file))
  assert.equal(await result,cached)
  assert.deepEqual(await readFile(cached),bytes)
  assert.deepEqual(await readdir('.cache/data'),[file])
  assert.equal(await getAsset(file),cached)
  assert.equal(request.mock.callCount(),1)
})

test('starter and offline mirror errors never trigger a download or rewrite', async t => {
  const request = t.mock.method(globalThis,'fetch',async () => new Response(bytes))
  process.env.PRESS_ASSET_DIR = '.cache/data'
  await assert.rejects(getAsset(file),/Missing offline asset/)
  await mkdir('.cache/data',{recursive:true})
  await writeFile(cached,'broken')
  await assert.rejects(getAsset(file),/verification failed/)
  assert.equal(await readFile(cached,'utf8'),'broken')
  delete process.env.PRESS_ASSET_DIR
  await mkdir('assets/data',{recursive:true})
  await writeFile('assets/data/'+file,'broken')
  await assert.rejects(getAsset(file),/verification failed/)
  assert.equal(request.mock.callCount(),0)
})

test('a permanent HTTP failure releases the response without retries or cache writes', async t => {
  let cancelled = false
  const request = t.mock.method(globalThis,'fetch',async () =>
    new Response(new ReadableStream({cancel(){cancelled=true}}),{status:404}))
  await assert.rejects(getAsset(file),/HTTP 404/)
  assert.equal(cancelled,true)
  assert.equal(request.mock.callCount(),1)
  assert.deepEqual(await readdir('.cache/data'),[])
})

test('a failing batch stops scheduling and waits for copies already in flight', async t => {
  await mkdir('assets/data',{recursive:true})
  await writeFile('assets/data/'+file,bytes)
  t.mock.method(chunks,'keys',()=>Array(12).fill(file).values())
  let started = 0, finished = 0
  await assert.rejects(allAssets(async () => {
    if (++started === 1) throw Error('copy failed')
    await setImmediate()
    finished++
  }),/copy failed/)
  assert.equal(started,4)
  assert.equal(finished,3)
})

test('the local server allows caching only for verified chunks and restricts routes', async t => {
  for (const name of ['assets','orbit']) await symlink(join(root,name),name,'junction')
  for (const name of ['LICENSE','THIRD_PARTY_NOTICES.txt']) await copyFile(join(root,name),name)
  const server = await serve()
  t.after(() => { server.close(); server.closeAllConnections() })
  const url = 'http://127.0.0.1:'+server.address().port+'/'
  const response = await fetch(url+'data/'+file)
  assert.match(response.headers.get('cache-control'),/private, .*immutable/)
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes)
  const index = await fetch(url,{method:'HEAD'})
  assert.equal(index.status,200)
  assert.equal(index.headers.get('cache-control'),'no-store')
  assert.equal((await fetch(url+'package.json')).status,404)
  assert.equal((await fetch(url+'data/unknown.bin')).status,404)
  assert.equal((await fetch(url,{method:'POST'})).status,405)
})
