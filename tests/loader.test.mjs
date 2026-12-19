import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'
import {build} from 'esbuild'
import {read,readArchive} from '../orbit/src/source.js'
import {decodePacket,tableInfo} from '../orbit/src/codecs.js'
import {fromBake,header} from '../tools/packet.mjs'
import db from '../assets/manifest.json' with {type:'json'}

test('a same-size corrupt download fails, then concurrent retries share one clean download',async t=>{
  const key='snd-can-52'
  const [[file]]=db.manifest[key]
  const original=await readFile('assets/data/'+file)
  const corrupt=Buffer.from(original)
  corrupt[9]^=1 // gzip OS byte, ignored by decompression and the gzip payload checksum
  let calls=0
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(url,'data/'+file)
    return new Response(calls++?original:corrupt)
  })
  await assert.rejects(read(key),/Checksum mismatch/)
  const [a,b]=await Promise.all([read(key),read(key)])
  assert.ok(a===b)
  assert.ok(a.piece instanceof Int16Array)
  assert.equal(calls,2)
})

test('one failed page cancels the other pages in its archive',async t=>{
  const key='beam-marbles-52'
  let aborted=0
  t.mock.method(globalThis,'fetch',async (url,{signal})=>{
    if(url==='data/'+db.manifest[key][0][0])return new Response(null,{status:404})
    return new Promise((_,reject)=>signal.addEventListener('abort',()=>{
      aborted++
      reject(signal.reason)
    }))
  })
  await assert.rejects(readArchive(key),/Missing/)
  assert.equal(aborted,db.manifest[key].length-1)
  assert.ok(aborted>0)
})

function archive(tables,size=8){
  const json=Buffer.from(JSON.stringify({meta:{},tables}))
  const data=Buffer.alloc(Math.ceil((4+json.length)/4)*4+size)
  data.writeUInt32LE(json.length)
  json.copy(data,4)
  return data
}

test('authoring and player reject malformed tables before applying deltas',()=>{
  const valid={dtype:'i2',offset:0,length:4,stride:2,shape:[2,2]}
  const raw=archive({x:valid})
  const slice=Buffer.concat([Buffer.from('prefix'),raw]).subarray(6)
  assert.deepEqual(header(slice),{meta:{},tables:{x:valid},start:raw.length-8})
  for(const change of [{stride:-1},{stride:3},{offset:1},{length:6},{dtype:'unknown'},
                       {shape:[2,3]},{shape:[1,4]},{shape:[-2,-2]},{shape:'2x2'}]){
    const bad=archive({x:{...valid,...change}})
    const wrapper='window.PressData("can-52","'+gzipSync(bad).toString('base64')+'");'
    assert.throws(()=>fromBake(wrapper,'can-52'),/Invalid table: x/)
    assert.throws(()=>tableInfo(bad.buffer),/Invalid table: x/)
  }
  assert.throws(()=>tableInfo(raw.subarray(0,3)),/Truncated/)
})

test('packed tables must fit before decoding or allocating the expanded data',()=>{
  const short=archive({blocked:{dtype:'u1',offset:0,length:65}})
  assert.throws(()=>decodePacket(short.buffer,'mask'),/Invalid table: blocked/)
  const bad=archive({shell:{dtype:'i2',offset:0,length:4,stride:2}})
  assert.throws(()=>decodePacket(bad.buffer,'shell'),/Invalid shell dimensions/)
})

test('superseded and failed slow-motion workers release resources and allow retries',async t=>{
  // Use the player bundler so the imported WASM has its real browser representation.
  const {outputFiles:[bundle]}=await build({entryPoints:['orbit/src/sound/desk.js'],
    bundle:true,write:false,format:'esm',loader:{'.wasm':'binary'}})
  const {Desk}=await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'))
  const desk=new Desk()
  desk.ctx={};desk.raw={};desk.scores=Promise.resolve(null)
  const cache=desk.cache={rate:.5}
  const old=globalThis.Worker
  t.after(()=>{if(old)globalThis.Worker=old;else delete globalThis.Worker})
  const revoked=t.mock.method(URL,'revokeObjectURL')
  let jobs=0,terminated=0
  globalThis.Worker=class {
    postMessage(){jobs++}
    terminate(){terminated++}
  }
  for(const rate of [1,.5]){
    const ready=desk.prepareRate(.25)
    assert.ok(ready===desk.prepareRate(.25))
    await Promise.resolve()
    desk.prepareRate(rate)
    assert.equal(terminated,jobs)
    assert.equal(desk.pending,null)
    await ready
    assert.equal(desk.cache,cache)
  }
  assert.equal(jobs,2)
  t.mock.method(console,'warn',()=>{})
  globalThis.Worker.prototype.postMessage=()=>{throw Error('Worker unavailable')}
  for(let i=0;i<2;i++){
    await desk.prepareRate(.125)
    assert.equal(desk.pending,null)
    assert.equal(desk.cache,cache)
  }
  assert.equal(terminated,4)
  assert.equal(revoked.mock.callCount(),4)
})
