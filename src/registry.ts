import { readFileSync, mkdirSync, writeFileSync, copyFileSync, constants } from 'node:fs'
import { resolve, join, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const sources = ['model.js', 'view.js', 'scenarios.json']
const read = (file:string) => readFileSync(file, 'utf8')
const write = (file:string, text:string) => writeFileSync(file, text, {flag:'wx'})
const metadata = JSON.parse(read(join(root,'package.json')))
export const version = metadata.version
const reactFiles=['package.json','model.ts','view.tsx','result.tsx','scenarios.json','tsconfig.json','AGENTS.md']
export const catalog = [
  {name:'starter', title:'Coffee pickup', folder:'starter'},
  {name:'pico', title:'Pico food delivery', folder:'examples/pico'},
  {name:'library', title:'Fieldnotes Library', folder:'examples/library'},
  {name:'operations', title:'Relay service operations', folder:'examples/operations'},
  {name:'alpine', title:'Alpine stays', folder:'sample'}
]
function newDirectory(path:string) {
  mkdirSync(dirname(path),{recursive:true})
  try { mkdirSync(path) } catch (e) {
    if(e.code==='EEXIST') throw Error('Destination exists. Choose a new directory: '+path)
    throw e
  }
}
function validName(name:string){
  if(!/^[a-z][a-z0-9-]{0,63}$/.test(name)) throw Error('Use a lowercase item name with letters, numbers or hyphens')
  return name
}
function item(name:string,title:string,dir:string){
  return {
    $schema:'https://ui.shadcn.com/schema/registry-item.json',
    name:validName(name), type:'registry:block', title,
    files:sources.map(file=>({
      path:'registry/'+name+'/'+file, type:'registry:file',
      target:'prototypes/'+name+'/'+file, content:read(join(dir,file))
    }))
  }
}
export function buildRegistry(destination:string, project?:string, name?:string) {
  if(!destination) throw Error('Specify a new output directory')
  const items=project ? [item(name??basename(project),name??basename(project),project)] :
    catalog.map(entry=>item(entry.name,entry.title,join(root,entry.folder)))
  const index={
    $schema:'https://ui.shadcn.com/schema/registry.json', name:'laguna',
    homepage:'https://github.com/mohsalsaleem/mockup-maps',
    items:items.map(({ $schema, files, ...info })=>({...info,files:files.map(({content,...file})=>file)}))
  }
  if(items.some(i=>i.name==='registry')) throw Error('The name registry is reserved')
  newDirectory(destination)
  write(join(destination,'registry.json'),JSON.stringify(index,null,2)+'\n')
  for(const entry of items) write(join(destination,entry.name+'.json'),JSON.stringify(entry,null,2)+'\n')
  return items.map(i=>i.name)
}
async function load(input:string){
  const match=catalog.find(c=>c.name===input)
  if(match) return item(match.name,match.title,join(root,match.folder))
  if(input.startsWith('https://')){
    const response=await fetch(input,{redirect:'error',signal:AbortSignal.timeout(15000)})
    if(!response.ok) throw Error('Registry HTTP '+response.status)
    return response.json()
  }
  if(input.endsWith('.json'))return JSON.parse(read(input))
  throw Error('Unknown template. Run laguna list or provide a local JSON file or HTTPS item URL.')
}
export async function install(input:string,destination?:string){
  if(input==='react'){
    const dir=resolve(destination??'react-demo')
    newDirectory(dir)
    for(const file of reactFiles)copyFileSync(join(root,'templates/react',file),join(dir,file),constants.COPYFILE_EXCL)
    write(join(dir,'.gitignore'),'.laguna/\nnode_modules/\n')
    return dir
  }
  if(!input)throw Error('Specify a template, JSON file or HTTPS URL')
  const data=await load(input)
  if(typeof data?.name!=='string'||data.type!=='registry:block'||!Array.isArray(data.files)||
     data.files.length!==sources.length) throw Error('Expected a Laguna registry block with three files')
  const name=validName(data.name)
  const files=new Map()
  for(const file of data.files){
    const filename=sources.find(f=>file.target==='prototypes/'+name+'/'+f)
    if(!filename||file.type!=='registry:file'||files.has(filename)||typeof file.content!=='string')
      throw Error('Unexpected file or duplicate registry target')
    files.set(filename,file.content)
  }
  if(!Array.isArray(JSON.parse(files.get('scenarios.json'))))throw Error('Invalid scenarios')
  const dir=resolve(destination??name)
  newDirectory(dir)
  // Registry metadata cannot choose arbitrary write paths or install npm scripts.
  for(const [file,content] of files)write(join(dir,file),content)
  write(join(dir,'package.json'),'{"private":true,"type":"module"}\n')
  write(join(dir,'.gitignore'),'.laguna/\n')
  write(join(dir,'AGENTS.md'),read(join(root,'starter/AGENTS.md')))
  return dir
}
export function skill(agent:string){
  const base=agent==='codex'?'.agents':agent==='claude'?'.claude':null
  if(!base)throw Error('Choose codex or claude')
  const dir=resolve(base,'skills','laguna')
  newDirectory(dir)
  const files=['package.json','cli.js','SKILL.md','README.md','AUTHORING.md','AGENTS.md',
    'dist/agent.js','dist/session.js','dist/proposal.js','dist/review.js','dist/project.js','dist/worker.js','dist/tasks.js','dist/storage.js','dist/cli.js','dist/app.js','dist/canvas.js','dist/discovery.js','dist/atlas.js','dist/core.js','dist/check.js','dist/sdk.js','dist/kits.js','dist/export.js',
    'examples/pico/author.json','examples/pico/propose.json','dist/registry.js','dist/index.html','dist/style.css','starter/AGENTS.md','starter/package.json',
    ...reactFiles.map(file=>join('templates/react',file)),
    ...catalog.flatMap(({folder})=>sources.map(file=>join(folder,file)))]
  for(const file of files){
    const output=join(dir,file)
    mkdirSync(dirname(output),{recursive:true})
    copyFileSync(join(root,file),output,constants.COPYFILE_EXCL)
  }
  return dir
}
