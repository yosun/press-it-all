import test from 'node:test'
import assert from 'node:assert/strict'
import {connectPlayer} from '../orbit/src/game/embed.js'
import {catalog} from '../orbit/src/catalog.js'

const origin='https://host.example'
const channel='press-it-all/v1'

function harness(){
  const events=[],game={
    scene:catalog.get('can'),take:[52],s:{mode:'rest',cursor:0,bottom:2,
      releaseControl(){this.mode='rest'},reset(){this.cursor=0;this.mode='rest'}},
    stopControls:{active:()=>false},
    get running(){return this.s.mode!=='rest'},
    hold(){this.s.mode='hold'},
    load(item,take){this.requested=[item.id,take[0]]},
    hideMessages(){},home(){},status(){}
  }
  const host={postMessage(data,target){assert.equal(target,origin);events.push(data)}}
  const frame=Object.assign(new EventTarget(),{parent:host})
  const bridge=connectPlayer(game,origin,frame)
  function send(command,fields={},source=host,from=origin){
    const data={channel,command,...fields}
    frame.dispatchEvent(Object.assign(new Event('message'),{data,source,origin:from}))
  }
  return {frame,game,bridge,send,events,host}
}

test('message control is off for top-level, opaque, wildcard and non-origin URLs',()=>{
  const frame={parent:{}}
  for(const invalid of ['',null,'*','null','data:,test','file:///','https://host.example/path',
    'https://host.example/','https://user@host.example']){
    assert.equal(connectPlayer({},invalid,frame),null)
  }
  frame.parent=frame
  assert.equal(connectPlayer({},origin,frame),null)
})

test('origin, source, channel, command and setup are checked before controlling the player',()=>{
  const {game,send,host,events}=harness()
  send('press',{},host,'https://host.example.other')
  send('press',{},{})
  send('press',{channel:'other'})
  send('fullscreen')
  assert.equal(game.s.mode,'rest')
  assert.deepEqual(events,[])
  for(const fields of [{item:'unknown'},{item:'can',take:'52'},{item:'can',take:99}]){
    send('load',fields)
    assert.equal(events.at(-1).code,'unknown-setup')
    assert.equal(game.requested,undefined)
  }
  send('load',{item:'can',take:37})
  assert.deepEqual(game.requested,['can',37])
  send('load',{item:'coins'})
  assert.deepEqual(game.requested,['coins',52])
})

test('host holds yield to native gestures and cannot release them or reset a busy scene',()=>{
  const {frame,game,send,events}=harness()
  send('press')
  assert.equal(game.s.mode,'hold')
  frame.dispatchEvent(new Event('pointerdown'))
  assert.equal(game.s.mode,'rest')
  game.s.mode='hold'
  send('release')
  assert.equal(game.s.mode,'hold')
  send('reset')
  assert.equal(events.at(-1).code,'busy')
  game.s.mode='rest'
  game.stopControls.active=()=>true
  send('press')
  assert.equal(game.s.mode,'rest')
  game.stopControls.active=()=>false
  game.blocked=true
  send('load',{item:'can'})
  assert.equal(game.requested,undefined)
  game.blocked=false
  send('press')
  frame.dispatchEvent(new Event('blur'))
  assert.equal(game.s.mode,'rest')
})

test('progress is bounded, deduplicated and completes once per stroke, including replays',()=>{
  const {frame,bridge,events,game,send}=harness()
  bridge.begin(game.scene,game.take)
  for(const n of [35,35.1,25,102])bridge.loading(n)
  assert.deepEqual(events.map(e=>e.progress),[0,.35,1])
  bridge.ready()
  for(let i=0;i<2;i++){
    game.s.cursor=1
    bridge.update('pressing')
    bridge.update('pressing')
    game.s.cursor=2
    bridge.update('rising')
    game.s.cursor=4
    bridge.update('next')
    send('reset')
    bridge.update('press')
  }
  assert.equal(events.filter(e=>e.type==='complete').length,2)
  assert.equal(events.filter(e=>e.progress===.5).length,2)
  for(const event of events){
    assert.equal(event.channel,channel)
    assert.equal(event.item,'can')
    assert.equal(event.take,52)
    assert.ok(event.progress>=0&&event.progress<=1)
  }
  const count=events.length
  frame.parent=null
  bridge.error('load-failed')
  assert.equal(events.length,count)
})
