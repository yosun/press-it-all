import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {specimens} from '../orbit/src/catalog.js'
import {translation} from '../orbit/src/game/text.js'
import {serve} from '../tools/dev.mjs'

const all=process.argv.includes('--all')
const dist=all||process.argv.includes('--dist')
const frames=process.argv.includes('--frames')
if(frames&&dist)throw Error('--frames needs the development player. Run it separately from --dist or --all.')

async function ready(page){
  await page.waitForFunction(()=>document.body.dataset.state==='play'||document.body.dataset.failed,null,{timeout:60000})
  const failure=await page.getAttribute('body','data-failed')
  assert(!failure,failure)
}

// Exercise the actual renderer with authored poses, including the first
// frame after swapping materials. Only the development bundle exposes lab.
async function checkFrames(page,key){
  const result=await page.evaluate(()=>{
    const {ui:{s},workshop:w}=window.lab
    const {r,camera}=w.stage
    for(const t of [0,s.contact,(s.contact+s.bottom)/2,s.bottom,s.release,s.duration]){
      s.seek(t)
      s.paint()
      const values=[w.f.force,w.f.gap,w.f.work,w.yaw,w.pitch,w.distance,...camera.projectionMatrix.elements]
      if(!values.every(Number.isFinite))throw Error('Non-finite frame at '+s.data.key+' '+t)
    }
    return {key:s.data.key,error:r.getContext().getError(),textures:r.info.memory.textures}
  })
  assert.equal(result.key,key)
  assert.equal(result.error,0,key)
  return result.textures
}

async function sweep(page){
  let count=0
  for(const item of specimens){
    for(const [seed] of item.takes){
      const key=item.id+'-'+seed
      if(seed!==item.takes[0][0])await page.click('#setups [data-key="'+key+'"]')
      else if(count){
        await page.click('#library')
        await page.click('#cards [data-key="'+key+'"]')
      }
      await ready(page)
      assert.equal(await page.getAttribute('#setups [aria-pressed=true]','data-key'),key)
      const glOk=await page.evaluate(()=>!document.querySelector('#image').getContext('webgl2').isContextLost())
      assert(glOk,key)
      if(frames)await checkFrames(page,key)
      count++
    }
    console.log('Loaded',item.id,count)
  }
  assert.equal(count,41)
  if(frames){
    // Warm both spring shaders, then compare at the same pose and setup.
    // A leaked prefiltered environment map adds a texture on every visit.
    await page.click('#library')
    await page.click('#cards [data-key="coil-52"]')
    await ready(page)
    const baseline=await checkFrames(page,'coil-52')
    for(const key of ['coil-48','coil-52']){
      await page.click('#setups [data-key="'+key+'"]')
      await ready(page)
    }
    assert.equal(await checkFrames(page,'coil-52'),baseline,'Spring textures grew after a round trip')
  }
}

const alternate=/\/data\/(?:light-|snd-)?can-37\./
const truncate=route=>route.fulfill({status:200,body:'truncated'})

async function checkQuiz(page){
  // Choose the bundled recording so this test also runs from a clean checkout.
  await page.click('#library')
  await page.evaluate(()=>{
    const {menu,scene}=window.lab.ui
    menu.quiz.deck=[scene]
    menu.quiz.take.set(scene,0)
  })
  await page.click('#ear')
  await page.waitForSelector('#seek:enabled')
  await page.focus('#seek')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.evaluate(()=>document.activeElement.id),'seek')
  await page.keyboard.press('Escape')
  await page.waitForSelector('#ear:focus')
  await page.keyboard.press('Escape')
  await page.waitForSelector('#sheet',{state:'hidden'})
}

async function checkRecovery(page){
  await page.route(alternate,truncate)
  // Switch at the first frame of the automatic upstroke, even on slow GPUs.
  await page.evaluate(()=>{
    const observer=new MutationObserver(()=>{
      if(document.body.dataset.step!=='rising')return
      observer.disconnect()
      document.querySelector('#setups [data-key="can-37"]').click()
    })
    observer.observe(document.body,{attributes:true,attributeFilter:['data-step']})
  })
  await page.focus('#tap')
  await page.keyboard.down('Space')
  await page.waitForSelector('body[data-failed] #keep')
  await page.keyboard.up('Space')
  assert.match(await page.getAttribute('body','data-failed'),/^Incomplete .*can-37\./)
  await page.click('#retry')
  await page.waitForSelector('body[data-failed] #keep')
  await page.click('#keep')
  await ready(page)
  assert(await page.isHidden('#trouble'))
  await page.waitForSelector('body[data-step=next]')
  assert.equal(await page.getAttribute('#setups [aria-pressed=true]','data-key'),'can-52')
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('press-it-all.v1')).wins),['can-52'])
  await page.unroute(alternate,truncate)
}

async function test(browser,url,locale){
  const mobile=locale==='zh-CN'
  const lang=locale==='es-ES'?'es':locale==='ja-JP'?'ja':'en'
  const localized=translation(lang)
  const brand='Press It All'
  const caption=lang==='en'?'Hydraulic Press':localized.say('caption')
  if(lang!=='en')assert.notEqual(caption,'Hydraulic Press')
  const title=brand+' · '+caption
  const page=await browser.newPage({locale,deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,
    viewport:mobile?{width:390,height:844}:{width:1240,height:760},serviceWorkers:'block'})
  const errors=[]
  page.setDefaultTimeout(60000)
  page.setDefaultNavigationTimeout(60000)
  page.on('pageerror',e=>errors.push(e.message))
  const expectedFailures=[]
  page.on('console',msg=>{
    if(msg.type()!=='error')return
    const text=msg.text().slice(0,240)
    if(/^Error: Incomplete (?:light-|snd-)?can-37\./.test(text))expectedFailures.push(text)
    else errors.push(text)
  })
  await page.route(/^https?:/,route=>{
    const request = new URL(route.request().url())
    if(request.origin===url.origin&&!request.pathname.startsWith('/api/'))return route.continue()
    errors.push('Unexpected external resource')
    return route.abort()
  })
  await page.addInitScript(()=>{
    if(navigator.language==='zh-CN')
      localStorage.setItem('press-it-all.v1',JSON.stringify({language:'zh',quality:0}))
    document.addEventListener('DOMContentLoaded',()=>{
      window.bootSnapshot={title:document.title,brand:document.querySelector('#boot .brand')?.innerText,
        note:document.querySelector('#bootNote')?.textContent}
    },{once:true})
  })
  try{
    let net
    if(locale==='fr-FR'){
      await page.route(alternate,truncate)
      await page.goto(url.href+'?item=can&take=37&test=offline',{waitUntil:'domcontentloaded'})
      await page.waitForSelector('body[data-failed] #keep')
      assert.equal(await page.textContent('#keep'),localized.say('starter'))
      ;[net]=await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.click('#keep')])
      assert.equal(new URL(page.url()).searchParams.get('test'),'offline')
      await page.unroute(alternate,truncate)
    }else net=await page.goto(url.href,{waitUntil:'domcontentloaded'})
    assert(net.ok(),'HTTP '+net.status())
    assert.match(await net.text(),/<title>Press It All · Hydraulic Press<\/title>/)
    const boot=await page.evaluate(()=>window.bootSnapshot)
    assert.equal(boot.title,title)
    assert(boot.brand.replace(/\s/g,'').toLowerCase().includes(brand.replace(/\s/g,'').toLowerCase()),boot.brand)
    assert.equal(boot.note,caption)
    await ready(page)
    assert.equal(await page.title(),title)
    assert.equal(await page.getAttribute('html','lang'),lang)
    assert.equal(await page.getAttribute('meta[property="og:title"]','content'),title)
    assert.equal(await page.getAttribute('meta[name="application-name"]','content'),brand)
    assert.equal(await page.textContent('#title'),lang==='en'?'Soda Can':localized.title(specimens[0]))
    assert.equal(await page.textContent('#total'),'20')
    const icon=await page.getAttribute('link[rel=icon]','href')
    assert(icon&&await page.evaluate(async src=>{
      const image=new Image()
      image.src=src
      await image.decode()
      return image.naturalWidth>0
    },icon),'Missing press icon')
    const screen=await page.evaluate(()=>{
      const canvas=document.querySelector('#image')
      const gl=canvas.getContext('webgl2')
      return {ratio:gl.drawingBufferWidth/canvas.clientWidth,healthy:!gl.isContextLost(),
        ms:Math.round(performance.now()),bytes:performance.getEntriesByType('resource').reduce((n,e)=>n+e.encodedBodySize,0)}
    })
    // At DPR 1 only the maximum preset supersamples the visible canvas.
    assert(screen.healthy&&Math.abs(screen.ratio-1.35)<.01,JSON.stringify(screen))
    await page.click('#options')
    await page.waitForSelector('#preferences')
    assert.equal(await page.locator('[data-group=quality],[data-t=quality],[data-group=language],[data-t=language]').count(),0)
    assert.equal(await page.textContent('#heading'),lang==='en'?'Settings':localized.say('preferences'))
    assert.equal(await page.locator('#playData').count(),0)
    await page.click('#help')
    await page.keyboard.press('Escape')
    await page.waitForSelector('#help:focus')
    await page.click('#resume')
    if(lang!=='en'){
      assert.deepEqual(errors,[])
      console.log(locale,title,screen)
      return
    }
    const touch=mobile?await page.context().newCDPSession(page):null
    if(touch){
      const b=await page.locator('#tap').boundingBox()
      await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2}]})
    }else{
      await page.hover('#tap')
      await page.mouse.down()
    }
    await page.waitForSelector('body[data-step=pressing][data-load]')
    const force=await page.textContent('#force')
    await page.waitForFunction(prev=>document.querySelector('#force').textContent!==prev,force)
    if(touch)await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    else await page.mouse.up()
    await page.waitForSelector('body[data-step=resumePress]')
    if(locale==='en-US'){
      await page.keyboard.press('a')
      await page.waitForSelector('#recenter')
      await page.keyboard.press('r')
      assert(await page.isHidden('#recenter'))
      if(!dist)await checkQuiz(page)
      await checkRecovery(page)
      if(all||frames)await sweep(page)
    }
    assert.equal(expectedFailures.length,locale==='en-US'?2:locale==='fr-FR'?1:0)
    assert.deepEqual(errors,[])
    console.log(locale,title,screen)
  }finally{await page.close()}
}

const server=await serve({dist})
const target=new URL('http://127.0.0.1:'+server.address().port+'/')
let browser
try{
  browser=await chromium.launch({
    channel:'chromium',headless:true,
    args:['--enable-gpu','--ignore-gpu-blocklist',
      ...(process.platform==='darwin'?['--use-angle=metal']:[])]
  })
  for(const locale of ['en-US','zh-CN','fr-FR','es-ES','ja-JP'])await test(browser,target,locale)
}finally{
  server.close()
  server.closeAllConnections()
  await browser?.close()
}
