// Exercise the actual player loader against the built game, including the
// slow-motion banks that a normal-speed browser sweep never requests.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFile} from 'node:fs/promises'
import db from '../assets/manifest.json' with {type:'json'}
import {specimens} from '../orbit/src/catalog.js'
import {read,readStudio} from '../orbit/src/source.js'
import {Stroke} from '../orbit/src/press.js'

const files=new Set()
const decodeAudio=process.argv.includes('--audio')
let tracks=0
globalThis.fetch=async (path,{signal})=>{
  assert.ok(Object.hasOwn(db.files,path),'Unexpected request: '+path)
  files.add(path)
  return new Response(await readFile('dist/'+path,{signal}))
}

// Optional full decode with FFmpeg. The audio decoder can reorder channels,
// so compare all five calibration rows independently of their order.
function checkAudio(input,v,key){
  const pcm=execFileSync('ffmpeg',['-v','error','-xerror','-i','pipe:0','-f','s16le','pipe:1'],
    {input,maxBuffer:64*1024*1024})
  assert.equal(pcm.length,v.length*5*2,key+' '+v.key)
  const rows=[0,1,2,3,4].map(ch=>v.slots.map(i=>pcm.readInt16LE((i*5+ch)*2)))
  const sorted=values=>values.map(row=>row.join()).sort()
  assert.deepEqual(sorted(rows),sorted(v.calibration),key+' '+v.key)
  tracks++
}

// Use a controllable audio clock so slow rendering cannot hide a missed
// stop, an unintended restart, or a jump past the bottom of the stroke.
function checkStroke(take){
  const {key}=take
  let time=0
  const sound={hand:{},play(){},stop(){},elapsed:()=>time}
  const stroke=new Stroke({motion:0},sound)
  stroke.load(take)
  assert.ok(stroke.contact<stroke.bottom&&stroke.bottom<=stroke.release,key+' timing')
  stroke.start('hold')
  time=(stroke.contact+stroke.bottom)/2
  stroke.advance(1/60)
  assert.equal(stroke.cursor,time,key+' pressing')
  stroke.releaseControl()
  const paused=stroke.cursor
  time=stroke.duration
  stroke.advance(1/60)
  assert.equal(stroke.cursor,paused,key+' pause')
  stroke.start('hold')
  stroke.advance(1/60)
  assert.equal(stroke.cursor,stroke.bottom,key+' material stop')
  assert.equal(stroke.mode,'rest',key+' hold release')
  stroke.start('cycle')
  stroke.advance(1/60)
  assert.ok(stroke.done&&stroke.gap>stroke.min,key+' return')
}

async function checkSetup(key){
  const take=await read(key)
  const {clock,meta}=take
  assert.equal(meta.id+'-'+meta.seed,key)
  assert.ok(clock.length>=8&&clock.length%4===0&&clock.every(Number.isFinite),key+' clock')
  assert.equal(clock[0],0,key)
  let minimum=Infinity,peak=0
  for(let i=0;i<clock.length;i+=4){
    if(i)assert.ok(clock[i]>clock[i-4],key+' time at row '+i/4)
    minimum=Math.min(minimum,clock[i+1])
    peak=Math.max(peak,clock[i+2])
  }
  assert.ok(minimum>0&&minimum<clock[1]&&minimum<clock.at(-3)&&peak>0,key+' stroke')
  assert.ok(Math.abs(clock.at(-4)-meta.seconds)<1e-5,key+' duration')
  checkStroke(take)

  const {piece,machine,meta:audio}=await read('snd-'+key)
  assert.equal(piece.length/3,machine.length/2,key+' channels')
  // The sound tails can extend past the last simulation sample.
  assert.equal(piece.length/3/audio.rate,audio.seconds,key+' audio duration')
  assert.ok(audio.seconds>=meta.seconds,key+' audio coverage')
  const rates=await read('rates-'+key)
  const {variants}=rates.meta
  assert.deepEqual(new Set(variants.map(v=>v.ratio)),new Set([1.5,2.5,4]),key)
  for(const v of variants){
    assert.equal(v.calibration.length,5,key+' channel calibration')
    assert.equal(new TextDecoder().decode(rates[v.key].subarray(0,4)),'fLaC',key+' '+v.key)
    if(decodeAudio)checkAudio(rates[v.key],v,key)
  }
}

assert.ok((await readStudio()).shop.length)
assert.ok((await read('hydraulic')).lower.length)
let count=0
for(const {id,takes} of specimens){
  for(const [seed] of takes){
    await checkSetup(id+'-'+seed)
    count++
  }
  console.log('Checked',id,count)
}
assert.deepEqual(files,new Set(Object.keys(db.files)))
console.log('Verified',count,'setups,',Object.keys(db.manifest).length,'archives and',files.size,'chunks')
if(decodeAudio)console.log('Decoded and checked',tracks,'slow-motion tracks')
