import assert from 'node:assert/strict'
import {once} from 'node:events'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {serve} from '../tools/dev.mjs'

// Separate ports exercise real cross-origin messaging. Mount the local player
// below a nested directory to catch accidentally root-relative asset URLs.
const deployed=process.argv[2]
const local=deployed?null:await serve()
const prefix='/games/press-it-all/'
local?.prependListener('request',req=>{
  if(req.url.startsWith(prefix))req.url=req.url.slice(prefix.length-1)
})
const root=new URL(deployed||'http://127.0.0.1:'+local.address().port+prefix)
const sdk=await readFile('integrations/web/press-it-all.js')
const host=createServer((req,res)=>{
  if(req.url==='/press-it-all.js')return res.writeHead(200,{'Content-Type':'text/javascript'}).end(sdk)
  res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><div id="game" style="height:480px"></div>')
})
host.listen(0,'127.0.0.1')
await once(host,'listening')
const origin='http://127.0.0.1:'+host.address().port
let browser
try{
  browser=await chromium.launch({channel:'chromium',headless:true,
    args:['--enable-gpu','--ignore-gpu-blocklist',...(process.platform==='darwin'?['--use-angle=metal']:[])]})
  const page=await browser.newPage({viewport:{width:900,height:740}})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',message=>{if(message.type()==='error')console.error(message.text().slice(0,320))})
  page.setDefaultTimeout(90000)
  if(local)await page.addInitScript(()=>{
    if(parent!==window)localStorage.setItem('press-it-all.v1',JSON.stringify({current:'can-37'}))
  })
  await page.goto(origin)
  const initial=await page.evaluate(async src=>{
    const {mountPressItAll}=await import('/press-it-all.js')
    window.messages=[]
    window.player=mountPressItAll(document.querySelector('#game'),{
      src,onEvent:e=>messages.push(e)
    })
    return player.ready
  },new URL('index.html?item=can&take=52',root).href)
  assert.equal(initial.item,'can')
  assert.equal(initial.take,52)
  assert.equal(initial.progress,0)
  console.log('Embedded starter ready')
  const frame=page.frames().find(f=>f!==page.mainFrame())
  assert.equal(new URL(frame.url()).searchParams.get('parentOrigin'),origin)
  await frame.waitForSelector('body[data-step=press]')
  assert(await page.evaluate(()=>messages.some(e=>e.type==='loading')))
  assert(await page.evaluate(()=>player.press()))
  await page.waitForFunction(()=>messages.some(e=>e.type==='progress'&&e.progress>0&&e.step==='pressing'))
  await page.evaluate(()=>player.release())
  await frame.waitForSelector('body[data-step=resumePress]')
  if(local)assert.equal(await frame.evaluate(()=>!!window.lab.ui.audio.ctx),false)
  await page.evaluate(()=>player.press())
  await page.waitForFunction(()=>messages.some(e=>e.type==='complete'&&e.progress===1))
  await page.evaluate(()=>player.reset())
  await frame.waitForSelector('body[data-step=press]')
  assert.equal(await page.evaluate(()=>messages.filter(e=>e.type==='complete').length),1)
  console.log('Host controls and completion passed')
  if(local)assert.equal(await frame.evaluate(()=>localStorage.getItem('press-it-all.v1')),'{"current":"can-37"}')

  // A parent must not be able to steal a native key hold or dismiss a dialog.
  await frame.focus('#tap')
  await page.keyboard.down('Space')
  await frame.waitForSelector('body[data-step=pressing]')
  await page.evaluate(()=>{player.release();player.reset()})
  await page.waitForFunction(()=>messages.some(e=>e.type==='rejected'&&e.code==='busy'))
  assert.equal(await frame.getAttribute('body','data-step'),'pressing')
  await page.keyboard.up('Space')
  await frame.waitForSelector('body:not([data-step=pressing])')
  await page.evaluate(()=>player.load('can',999))
  await page.waitForFunction(()=>messages.some(e=>e.code==='unknown-setup'))
  console.log('Native input and command validation passed')
  // The local test uses only the bundled files. A deployment must also
  // resolve a non-bundled setup, including any configured asset origin.
  const item=local?'can':'coins'
  assert.deepEqual(await page.evaluate(id=>[player.load(id,52),player.press(),player.reset()],item),
    [true,false,false])
  await page.waitForFunction(()=>messages.filter(e=>e.type==='ready').length===2||messages.some(e=>e.type==='error'),
    null,{timeout:180000})
  assert.deepEqual(await page.evaluate(()=>messages.filter(e=>e.type==='error')),[])
  assert.equal(await page.evaluate(()=>messages.filter(e=>e.type==='ready').at(-1).item),item)
  assert.equal(await frame.getAttribute('#setups [aria-pressed=true]','data-key'),item+'-52')
  console.log('Loaded',item+'-52')
  assert.equal(await page.evaluate(()=>{
    player.destroy()
    player.destroy()
    return !player.iframe.isConnected&&!player.press()&&!player.reset()
  }),true)

  // Run the exact standalone example at its deployment path too.
  if(local)for(const name of ['index.html','press-it-all.js']){
    await page.route(new URL('integrations/web/'+name,root).href,
      route=>route.fulfill({path:'integrations/web/'+name}))
  }
  await page.goto(new URL('integrations/web/index.html',root).href)
  await page.waitForSelector('#press:enabled')
  await page.click('#press')
  await page.waitForSelector('#release:enabled')
  await page.click('#release')
  await page.waitForSelector('#press:enabled')
  await page.click('#reset')
  await page.waitForFunction(()=>document.querySelector('#progress').value===0)
  assert.deepEqual(errors,[])
  console.log('Embedded controls, events, native input, setup loading and teardown passed at',root.href)
}finally{
  await browser?.close()
  for(const server of [host,local])if(server){server.close();server.closeAllConnections()}
}
