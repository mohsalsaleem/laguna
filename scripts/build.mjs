import {mkdirSync,statSync,utimesSync,readFileSync,readdirSync,writeFileSync,existsSync} from 'node:fs'
const root=new URL('../',import.meta.url)
const dist=new URL('dist/',root)
mkdirSync(dist,{recursive:true})
const src=new URL('src/',root)
for(const file of readdirSync(src)){
  if(file.endsWith('.d.ts')||!file.match(/\.(ts|html|css)$/))continue
  const out=new URL(file.replace(/\.ts$/,'.js'),dist)
  if(existsSync(out)&&statSync(out).mtimeMs>statSync(new URL(file,src)).mtimeMs)continue
  const source=readFileSync(new URL(file,src),'utf8')
  // Loaded only when a file is stale. Most runs find nothing to build.
  const js=file.endsWith('.ts')?(await import('node:module')).stripTypeScriptTypes(source):source
  if(!existsSync(out)||readFileSync(out,'utf8')!==js)writeFileSync(out,js)
  // Unchanged output still counts as built, so the next run skips this file.
  else utimesSync(out,new Date(),new Date())
}
