import test from 'node:test'
import assert from 'node:assert/strict'
import {controls} from '../orbit/src/game/input.js'

// Keep the actual input handlers and replace the renderer and DOM surfaces.
function harness(t){
  const surface=()=>Object.assign(new EventTarget(),{
    dataset:{},clientWidth:500,toggleAttribute(){},setPointerCapture(){},hasPointerCapture(){return false}
  })
  const canvas=surface(),tap=surface()
  globalThis.__DEV__=false
  globalThis.window=new EventTarget()
  globalThis.document=Object.assign(new EventTarget(),{
    getElementById:()=>tap,matches:()=>false
  })
  const game={
    w:{canvas,dolly:{pin(){}},span:200,pose:{x:0,y:0,zoom:1,yaw:0,tilt:0}},
    s:{mode:'rest',releaseControl(){if(this.mode==='hold')this.mode='rest'}},
    get running(){return this.s.mode!=='rest'},
    wake(){},hold(){this.s.mode='hold'},moved(){},
    advances:0,tap(){this.advances++}
  }
  const stop=controls(game,{holdToPress:true})
  t.after(()=>{
    stop()
    delete globalThis.__DEV__
    delete globalThis.window
    delete globalThis.document
  })
  return {game,tap,canvas}
}

function send(target,type,props={}){
  target.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),props))
}

test('keyboard hold ignores repeats and unrelated key releases, then stops on blur',t=>{
  const {game}=harness(t)
  for(const code of ['Space','Enter','NumpadEnter']){
    send(document,'keydown',{code})
    send(document,'keyup',{code:'KeyA'})
    assert.equal(game.s.mode,'hold')
    send(document,'keyup',{code})
    assert.equal(game.s.mode,'rest')
    send(document,'keydown',{code,repeat:true})
    assert.equal(game.s.mode,'rest')
    send(document,'keydown',{code})
    send(window,'blur')
    assert.equal(game.s.mode,'rest')
  }
  assert.equal(game.advances,0)
})

test('assistive activation starts, pauses and advances without physical key events',t=>{
  const {game,tap,canvas}=harness(t)
  send(tap,'click',{detail:0})
  assert.equal(game.s.mode,'hold')
  send(tap,'click',{detail:0})
  assert.equal(game.s.mode,'rest')
  send(canvas,'click',{detail:0})
  assert.equal(game.s.mode,'hold')
  send(window,'blur')
  assert.equal(game.s.mode,'rest')
  game.readyForNext=true
  game.blocked=true
  send(tap,'click',{detail:0})
  assert.equal(game.advances,0)
  game.blocked=false
  send(tap,'click',{detail:0})
  assert.equal(game.advances,1)
})

test('camera keys orbit, pan and zoom while preserving browser shortcuts and modal input',t=>{
  const {game}=harness(t)
  const {pose}=game.w
  send(document,'keydown',{code:'KeyW'})
  send(document,'keydown',{code:'KeyD',repeat:true})
  assert.ok(pose.tilt>0&&pose.yaw>0)
  send(document,'keydown',{code:'KeyA',shiftKey:true})
  send(document,'keydown',{code:'KeyS',shiftKey:true})
  assert.ok(pose.x<0&&pose.y<0)
  send(document,'keydown',{key:'+'})
  assert.ok(pose.zoom>1)
  send(document,'keydown',{key:'-'})
  assert.equal(pose.zoom,1)
  const before={...pose}
  for(const mod of ['ctrlKey','altKey','metaKey','isComposing']){
    send(document,'keydown',{code:'KeyW',[mod]:true})
    send(document,'keydown',{key:'-',[mod]:true})
  }
  game.blocked=true
  send(document,'keydown',{code:'KeyA'})
  assert.deepEqual(pose,before)
})

test('a cancelled pointer or completed hold never counts as a new activation',t=>{
  const {game,tap}=harness(t)
  const pointer={button:0,pointerId:1,pointerType:'touch',clientX:10,clientY:10}
  send(tap,'pointerdown',pointer)
  assert.equal(game.s.mode,'hold')
  send(tap,'pointercancel',pointer)
  assert.equal(game.s.mode,'rest')
  send(tap,'pointerdown',pointer)
  game.s.mode='rest'
  game.readyForNext=true
  send(tap,'pointerup',pointer)
  send(tap,'click',{...pointer,detail:1})
  assert.equal(game.advances,0)
  send(tap,'pointerdown',pointer)
  send(tap,'pointerup',pointer)
  assert.equal(game.advances,1)
})
