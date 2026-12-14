import {mkdirSync,statSync,readFileSync,readdirSync,writeFileSync,existsSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const root=new URL('../',import.meta.url)
const dist=new URL('dist/',root)
mkdirSync(dist,{recursive:true})
const src=new URL('src/',root)
for(const file of readdirSync(src)){
  if(file.endsWith('.d.ts')||!file.match(/\.(ts|html|css)$/))continue
  const out=new URL(file.replace(/\.ts$/,'.js'),dist)
  if(existsSync(out)&&statSync(out).mtimeMs>statSync(new URL(file,src)).mtimeMs)continue
  const source=readFileSync(new URL(file,src),'utf8')
  const js=file.endsWith('.ts')?stripTypeScriptTypes(source):source
  if(!existsSync(out)||readFileSync(out,'utf8')!==js)writeFileSync(out,js)
}
