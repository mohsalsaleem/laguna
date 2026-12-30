import { readFileSync, mkdirSync, writeFileSync, copyFileSync, existsSync, constants } from 'node:fs'
import { resolve, join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const sources = ['model.js', 'view.js', 'scenarios.json']
// Sample agent requests that travel with a template when it has them.
const extras = ['spec.json','ui.json','propose.json', 'author.json']
const read = (file:string) => readFileSync(file, 'utf8')
const write = (file:string, text:string) => writeFileSync(file, text, {flag:'wx'})
const metadata = JSON.parse(read(join(root,'package.json')))
export const version = metadata.version
const reactFiles=['package.json','model.ts','view.tsx','result.tsx','scenarios.json','tsconfig.json','AGENTS.md']
export const catalog = [
  {name:'starter', title:'Coffee pickup', folder:'starter'},
  {name:'pico', title:'Pico food delivery', folder:'examples/pico'},
  {name:'encore', title:'Encore tickets', folder:'examples/encore'},
  {name:'library', title:'Fieldnotes Library', folder:'examples/library'},
  {name:'documents', title:'Margin shared notes', folder:'examples/documents'},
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
export function install(input:string,destination?:string){
  if(input==='react'){
    const dir=resolve(destination??'react-demo')
    newDirectory(dir)
    for(const file of reactFiles)copyFileSync(join(root,'templates/react',file),join(dir,file),constants.COPYFILE_EXCL)
    write(join(dir,'.gitignore'),'.laguna/\nnode_modules/\n')
    return dir
  }
  const match=catalog.find(c=>c.name===input)
  if(!match)throw Error('Unknown template. Use '+catalog.map(c=>c.name).join(', ')+' or react.')
  const dir=resolve(destination??match.name)
  newDirectory(dir)
  for(const file of sources)copyFileSync(join(root,match.folder,file),join(dir,file),constants.COPYFILE_EXCL)
  for(const file of extras)if(existsSync(join(root,match.folder,file)))copyFileSync(join(root,match.folder,file),join(dir,file),constants.COPYFILE_EXCL)
  write(join(dir,'package.json'),'{"private":true,"type":"module"}\n')
  write(join(dir,'.gitignore'),'.laguna/\n')
  copyFileSync(join(root,'starter/AGENTS.md'),join(dir,'AGENTS.md'),constants.COPYFILE_EXCL)
  return dir
}
export function skill(agent:string){
  const base=agent==='codex'?'.agents':agent==='claude'?'.claude':null
  if(!base)throw Error('Choose codex or claude')
  const dir=resolve(base,'skills','laguna')
  newDirectory(dir)
  const pages=['SKILL.md',...['kit','simulation','coverage','explore','agent','review','tests','ui','react','formats'].map(name=>'guide/'+name+'.md')]
  const files=['package.json','cli.js','LICENSE','AGENTS.md',
    'dist/gaps.js','dist/agent.js','dist/session.js','dist/proposal.js','dist/review.js','dist/project.js','dist/worker.js','dist/tasks.js','dist/storage.js','dist/cli.js','dist/client.js','dist/args.js','dist/app.js','dist/canvas.js','dist/discovery.js','dist/atlas.js','dist/core.js','dist/check.js','dist/verify.js','dist/synth.js','dist/coverage.js','dist/baseline.js','dist/webmcp.js','dist/drive.js','dist/rendered.js','dist/feedback.js','dist/inbox.js','dist/sdk.js','dist/kits.js','dist/export.js',
    'examples/library/spec.json','examples/encore/spec.json','examples/encore/ui.json','examples/documents/spec.json','examples/pico/author.json','examples/pico/propose.json','dist/templates.js','dist/index.html','dist/style.css','starter/AGENTS.md','starter/package.json',
    ...['run','spec','bindings'].map(name=>'templates/tests/laguna.'+name+'.mjs'),'dist/tests.js','dist/native.js','templates/tests/LagunaRunner.swift','templates/tests/LagunaRunner.kt','dist/ui.js','dist/measure.js','dist/react.js','dist/fibers.js','dist/locate.js',
    ...reactFiles.map(file=>join('templates/react',file)),
    ...catalog.flatMap(({folder})=>sources.map(file=>join(folder,file)))]
  // The skill's pages sit at the top of the installed folder, next to the runtime they call.
  for(const [from,file] of [...pages.map(page=>['skills/laguna/'+page,page]),...files.map(file=>[file,file])]){
    const output=join(dir,file)
    mkdirSync(dirname(output),{recursive:true})
    copyFileSync(join(root,from),output,constants.COPYFILE_EXCL)
  }
  return dir
}
