import {catalog} from '../catalog.js'

const channel='press-it-all/v1'

// Plain iframes keep the normal player. Only an explicit, exact HTTP(S)
// parent origin enables control, and only the immediate parent can send it.
export function connectPlayer(game,origin,frame=window){
  const host=frame.parent
  if(!host||host===frame||!origin)return null
  try{
    const url=new URL(origin)
    if(!['http:','https:'].includes(url.protocol)||url.origin!==origin)return null
  }catch{return null}

  let target,held=false,previous=-1,step='',loading=-1
  function send(type,fields){
    if(frame.closed||frame.parent!==host)return
    host.postMessage({channel,type,...target,...fields},origin)
  }
  function release(){
    if(held)game.s.releaseControl()
    held=false
  }
  // Native controls have priority. A later host release cannot cancel a
  // pointer, switch or keyboard hold that started inside the player.
  for(const type of ['pointerdown','keydown','blur','pagehide']){
    frame.addEventListener(type,release,true)
  }
  frame.addEventListener('message',event=>{
    const data=event.data
    if(event.source!==host||event.origin!==origin||data?.channel!==channel)return
    const {command}=data
    if(command==='release'){release();return}
    if(!['press','load','reset'].includes(command))return
    const reject=code=>send('rejected',{command,code})
    if(game.blocked||game.stopControls.active()||(!held&&game.s.mode==='hold'))return reject('busy')
    if(command==='load'){
      const item=catalog.get(data.item)
      const take=data.take===undefined?item?.takes[0]:item?.takes.find(t=>t[0]===data.take)
      if(!take)return reject('unknown-setup')
      game.load(item,take)
    }else if(command==='reset'){
      release()
      game.hideMessages()
      game.s.reset()
      game.home()
      game.status(true)
    }else{
      if(held)return
      if(game.running||game.readyForNext)return reject('busy')
      // Only a gesture in the player may unlock Web Audio or fullscreen.
      held=true
      game.hold()
    }
  })

  const fraction=()=>Math.min(1,game.s.cursor/game.s.bottom)
  return {
    begin(item,take){
      held=false
      loading=0
      target={item:item.id,take:take[0]}
      send('loading',{progress:0})
    },
    loading(pct){
      const n=Math.min(100,Math.floor(pct))
      if(loading<0||n<=loading)return
      loading=n
      send('loading',{progress:n/100})
    },
    ready(){
      loading=-1
      target={item:game.scene.id,take:game.take[0]}
      previous=fraction()
      step=''
      send('ready',{progress:previous})
    },
    error(code){
      held=false
      loading=-1
      send('error',{code})
    },
    update(state){
      if(game.lock)return
      if(game.s.mode!=='hold')held=false
      const progress=fraction()
      if(step===state&&Math.floor(progress*100)===Math.floor(previous*100))return
      const completed=progress===1&&previous<1
      previous=progress
      step=state
      send('progress',{progress,step})
      if(completed)send('complete',{progress:1})
    }
  }
}
