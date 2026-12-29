import {existsSync} from 'node:fs'
import {dirname, join} from 'node:path'
import {md,pages,read} from './docs.mjs'
import {headingIds} from '../docs-site/link-rewrite.mjs'

const cache = new Map(), external = new Map()
function ids(file) {
  if(!cache.has(file)){
    const s=read(file)
    const ids=new Set(headingIds(s).map(h=>h.gh))
    for (const t of md.parse(s,{})) for (const c of t.children??[t])
      if(c.type.startsWith('html')) for(const m of c.content.matchAll(/\b(?:id|name)=["']([^"']+)["']/gi)) ids.add(m[1])
    cache.set(file,ids)
  }
  return cache.get(file)
}
let local=0, anchors=0, missing=0
function visit(file,line,url) {
  if(/^https?:/i.test(url)) {
    if(!external.has(url)) external.set(url,file+':'+line)
    return
  }
  if(!url || /^[a-z]+:/i.test(url)) return
  const [p,hash]=url.split('#').map(decodeURIComponent)
  const path=p.split('?')[0]
  const dest=path?(path.startsWith('/')?join('docs-site/public',path):join(dirname(file),path)):file
  local++
  if(!existsSync(dest)) {
    missing++
    console.log('file',file+':'+line,url)
  } else if(hash && /\.md$/i.test(dest)){
    anchors++
    if(!ids(dest).has(hash)) {
      missing++
      console.log('anchor',file+':'+line,url)
    }
  }
}
for(const file of pages) {
 let line=1
 for(const t of md.parse(read(file),{})){
  if(t.map) line=t.map[0]+1
  for(const c of t.children??[t]){
    if(c.type==='link_open'||c.type==='image') visit(file,line,c.attrGet('href')??c.attrGet('src'))
    if(c.type.startsWith('html')) for(const m of c.content.matchAll(/\b(?:href|src)=["']([^"']+)["']/gi)) visit(file,line,m[1])
  }
}
}
console.log({pages:pages.length,local,anchors,missing,external:external.size})
if(process.argv.includes('--list')) for(const [url,where] of external) console.log(where,url)
