// The host module is standalone. The player contains all rendering and audio code.
const channel='press-it-all/v1'
const types=['loading','ready','progress','complete','error','rejected']

export function mountPressItAll(container,{src=new URL('../../',import.meta.url),item,take,
  title='Press It All',onEvent=()=>{}}={}){
  if(!container?.isConnected||container.ownerDocument!==document){
    throw new TypeError('Mount into a connected element in this document')
  }
  const url=new URL(src,document.baseURI)
  if(!['http:','https:'].includes(url.protocol)||!['http:','https:'].includes(location.protocol)){
    throw new TypeError('Serve the host and player over HTTP or HTTPS')
  }
  if(item!==undefined){
    url.searchParams.set('item',item)
    url.searchParams.delete('take')
  }
  if(take!==undefined)url.searchParams.set('take',take)
  url.searchParams.set('parentOrigin',location.origin)

  const iframe=document.createElement('iframe')
  iframe.title=title
  iframe.allowFullscreen=true
  iframe.style.cssText='display:block;width:100%;height:100%;border:0'
  iframe.src=url.href

  const events=new AbortController()
  const {signal}=events
  let available=false,switching=false,resolveReady,rejectReady,timeout
  const ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject})
  // An application can use onEvent alone and unmount before the first paint.
  ready.catch(()=>{})
  function watchStartup(){
    clearTimeout(timeout)
    timeout=setTimeout(()=>{
      timeout=null
      rejectReady(new Error('Press It All did not respond'))
      onEvent({type:'error',code:'timeout'})
    },90000)
  }
  watchStartup()

  window.addEventListener('message',event=>{
    if(event.origin!==url.origin||!iframe.isConnected||!iframe.contentWindow||
      event.source!==iframe.contentWindow)return
    const data=event.data
    if(data?.channel!==channel||!types.includes(data.type))return
    if(data.type==='ready'||data.type==='error'){
      clearTimeout(timeout)
      timeout=null
      switching=false
      available=data.type==='ready'
      if(available)resolveReady(data)
      else rejectReady(new Error('Press It All: '+data.code))
    }else if(data.type==='loading'){
      if(timeout)watchStartup()
      available=false
    }else if(data.type==='rejected'&&data.command==='load')switching=false
    onEvent(data)
  },{signal})

  function send(command,fields){
    if(!available||signal.aborted||!iframe.isConnected||!iframe.contentWindow)return false
    // Cover the interval before the player's first loading event arrives.
    // A rejected switch must still allow a previous press to be released.
    if(switching&&command!=='release')return false
    iframe.contentWindow.postMessage({channel,command,...fields},url.origin)
    if(command==='load')switching=true
    return true
  }
  const release=()=>send('release')
  window.addEventListener('blur',release,{signal})
  window.addEventListener('pagehide',release,{signal})
  document.addEventListener('visibilitychange',()=>{if(document.hidden)release()},{signal})
  container.append(iframe)
  return {
    iframe,ready,
    load:(item,take)=>send('load',{item,take}),
    press:()=>send('press'),
    release,
    reset:()=>send('reset'),
    destroy(){
      if(signal.aborted)return
      events.abort()
      clearTimeout(timeout)
      rejectReady(new DOMException('Player removed','AbortError'))
      iframe.remove()
    }
  }
}
