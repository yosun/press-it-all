import {build} from 'esbuild'
import {constants, copyFile, mkdir, readFile, readdir, writeFile} from 'node:fs/promises'
import {join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {browserLanguage, translation} from '../orbit/src/game/text.js'
import {allAssets, assetOrigin, chunks, getAsset} from './assets.mjs'

const game = 'orbit/src/game'
const copy = (src,dst) => copyFile(src,dst,constants.COPYFILE_FICLONE)

export async function buildPlayer(out, dev = false, hostedAssets = null) {
  await mkdir(join(out,'cards'), {recursive:true})
  for (const name of await readdir('assets/cards')) {
    if (/^[a-z]+-\d+\.webp$/.test(name)) await copy('assets/cards/'+name, join(out,'cards',name))
  }
  for (const name of ['press.svg','touch.png','cover.jpg','favicon.ico','game.css']) {
    await copy(join(game,name), join(out,name))
  }
  for (const name of ['LICENSE','THIRD_PARTY_NOTICES.txt']) await copy(name,join(out,name))
  await build({
    entryPoints: [game+'/main.js'], outfile: join(out,'game.js'), bundle:true,
    target:'es2022', format:'iife', legalComments:'eof', minify:!dev,
    define:{__DEV__: String(dev), __HOSTED_ASSETS__: JSON.stringify(hostedAssets)}, loader:{'.wasm':'binary'}
  })

  // Show the correct language before the deferred WebGL bundle arrives.
  const captions = Object.fromEntries(['en','es','ja'].map(lang => [lang,translation(lang).say('caption')]))
  const early = '<script>(()=>{const lang=('+browserLanguage.toString()+')(),caption=' +
    JSON.stringify(captions).replaceAll('<','\\u003c')+'[lang];document.documentElement.lang=lang;' +
    'document.title="Press It All · "+caption;document.getElementById("bootNote").textContent=caption})()</script>'
  const html = await readFile(join(game,'index.html'),'utf8')
  await writeFile(join(out,'index.html'), html.replace('<p id="bootNote">Hydraulic Press</p>', el => el+early))
}

export async function buildStatic(out = 'dist') {
  await mkdir(join(out,'data'), {recursive:true})
  await allAssets((file,path) => copy(path,join(out,'data',file)))
  await buildPlayer(out)
  console.log('Static game built in',out)
}

export async function buildHosted(out = '.cache/pages') {
  // Keep the starter self-contained and verify remotely hosted scenes against
  // the same manifest. No user-supplied URL can change the asset origin.
  const local = (await readdir('assets/data')).filter(name => chunks.has(name)).sort()
  await mkdir(join(out,'data'), {recursive:true})
  for (const name of local) await copy(await getAsset(name), join(out,'data',name))
  await buildPlayer(out,false,{origin:assetOrigin,local})
  const embed = join(out,'integrations/web')
  await mkdir(embed, {recursive:true})
  for (const name of ['press-it-all.js','index.html']) await copy(join('integrations/web',name),join(embed,name))
  console.log('Hosted game built in',out)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--hosted')) await buildHosted()
  else await buildStatic()
}
