import library from '../../assets/manifest.json' with {type:'json'}
import {decodePacket,studioFiles,tableInfo,typed} from './codecs.js'

const {manifest,codecs}=library
const hostedAssets=typeof __HOSTED_ASSETS__==='undefined'?null:__HOSTED_ASSETS__
const localAssets=new Set(hostedAssets?.local)
const loading=new Map()
let meter
export function observeLoading(key,initial,onChange){
  const names=[key,'snd-'+key,...Object.values(companions(key))]
  if(initial)names.push('studio','hydraulic')
  const files=names.flatMap(n=>manifest[n]||[])
  const expected=new Map(files)
  const total=files.reduce((sum,[,size])=>sum+size,0)
  let loaded=0,last=0
  meter=(file,n)=>{
    if(!expected.has(file))return
    loaded+=n
    if(loaded-last>=total/200||loaded===total){
      last=loaded;onChange(Math.min(1,loaded/total))
    }
  }
}
export function stopLoading(){meter=null}
async function remoteChunk([file,size],signal,heartbeat){
  const subscriber=meter
  const url=hostedAssets&&!localAssets.has(file)?hostedAssets.origin+file:'data/'+file
  const response=await fetch(url,{signal,credentials:'omit'})
  if(!response.ok)throw Error('Missing '+file)
  if(!response.body)throw Error('No body for '+file)
  const bytes=new Uint8Array(size)
  const reader=response.body.getReader()
  let index=0
  for(;;){
    const {done,value}=await reader.read()
    if(done)break
    if(index+value.length>size)throw Error('Unexpected size of '+file)
    bytes.set(value,index);index+=value.length
    heartbeat()
    if(subscriber===meter)subscriber?.(file,value.length)
  }
  if(index!==size)throw Error('Incomplete '+file)
  // Web Crypto is available over HTTPS and on localhost. Plain HTTP hosts
  // still get the size checks above and the gzip checksum below.
  if(globalThis.crypto?.subtle){
    const digest=await crypto.subtle.digest('SHA-256',bytes)
    const hex=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')
    if(hex!==library.files['data/'+file].sha256)throw Error('Checksum mismatch for '+file)
  }
  return bytes
}
async function readPacket(name){
  if(!/^[a-z0-9-]+$/.test(name))throw new Error('Invalid scene name')
  const pages=manifest[name]
  if(!Array.isArray(pages)||!pages.length)throw Error('Unknown data '+name)
  const task=new AbortController()
  let timer,last=-Infinity
  const heartbeat=()=>{
    const now=performance.now()
    if(now-last<1000)return
    last=now
    clearTimeout(timer)
    timer=setTimeout(()=>task.abort(),45000)
  }
  heartbeat()
  try{
    const pieces=await Promise.all(pages.map(spec=>remoteChunk(spec,task.signal,heartbeat)))
    // Stream the verified chunks in order without copying the whole archive
    // into a Blob. Large setups can have several archives in flight at once.
    const stream=new ReadableStream({
      start(controller){
        for(const bytes of pieces)controller.enqueue(bytes)
        controller.close()
      }
    }).pipeThrough(new DecompressionStream('gzip'))
    return await new Response(stream).arrayBuffer()
  }catch(e){task.abort();throw e}
  finally{clearTimeout(timer)}
}
export async function readStudio(){
  return studioFiles(await readPacket('studio'))
}
export async function readArchive(name){
  const buffer=await readPacket(name)
  return codecs[name]?decodePacket(buffer,codecs[name]):buffer
}
export async function read(name){
  if(loading.has(name))return loading.get(name)
  const promise=unpack(name).finally(()=>loading.delete(name))
  loading.set(name,promise)
  return promise
}
export function companions(name){
  if(/^(can|helmet|flask|bowling|claybrick)-[0-9]+$/.test(name)||name==='bearing-52')
    return name.startsWith('claybrick-')?{light:'light-'+name,dust:'dust-'+name}:{light:'light-'+name}
  if(/^chips-[0-9]+$/.test(name))return {fried:'fried-surface',light:'light-'+name,grease:'grease-'+name}
  if(/^marbles-[0-9]+$/.test(name))return {skin:'skin-'+name,beam:'beam-'+name}
  if(/^napkins-[0-9]+$/.test(name))return {unload:'unload-'+name,dwell:'dwell-'+name,response:'response-'+name}
  return {}
}
async function unpack(name){
  const extras=Object.entries(companions(name))
  const [buffer,...parts]=await Promise.all([readArchive(name),...extras.map(([,id])=>read(id))])
  const {meta,tables,base:start}=tableInfo(buffer)
  const take={meta,tables,key:name}
  for(const [k,t] of Object.entries(tables)){
    const array=new typed[t.dtype](buffer,t.offset+start,t.length)
    if(t.stride)for(let i=t.stride;i<array.length;i++)array[i]+=array[i-t.stride]
    take[k]=array
  }
  for(let k=0;k<extras.length;k++)take[extras[k][0]]=parts[k]
  return take
}
// Each track owns a monotone physical clock independent of the display refresh rate.
export function sample({clock:c},t,state={}){
  let a=0,b=c.length/4
  while(b-a>1){const m=(a+b)>>1;if(c[m*4]<=t)a=m;else b=m}
  const lo=4*a,hi=Math.min(lo+4,c.length-4)
  const w=lo===hi?0:Math.min(1,Math.max(0,(t-c[lo])/(c[hi]-c[lo])))
  state.t=t;state.i=a+w;state.gap=c[lo+1]+w*(c[hi+1]-c[lo+1])
  state.force=c[lo+2]+w*(c[hi+2]-c[lo+2])
  state.work=c[lo+3]+w*(c[hi+3]-c[lo+3])
  return state
}
export function between(keys,t){
  let l=0,h=keys.length
  while(h-l>1){
    const j=(l+h)>>1
    if(keys[j]<=t)l=j
    else h=j
  }
  if(h===keys.length)return [l,l,0]
  return [l,h,Math.max(0,(t-keys[l])/(keys[h]-keys[l]))]
}
