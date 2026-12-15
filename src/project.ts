import {createRequire} from 'node:module'
import {existsSync,mkdirSync,readFileSync,renameSync,statSync,writeFileSync} from 'node:fs'
import {join,dirname,resolve} from 'node:path'
import {createHash} from 'node:crypto'
export const moduleURL=(text:string)=>'data:text/javascript;base64,'+Buffer.from(text).toString('base64')
export type Sources={model:string;view:string;version:string;files:string[]}

// Optional TS/TSX projects bring their own compiler. Resolve literal imports at build
// time and emit module factories so lazy import() calls defer screen evaluation.
function bundle(entry:string,model:boolean,files:Set<string>){
  const req=createRequire(entry)
  type Syntax={text?:string;expression?:{text:string};arguments?:{text:string}[]}
  interface Compiler {
    transpileModule(source:string,options:object):{outputText:string;diagnostics?:{messageText:unknown}[]}
    ScriptTarget:{ES2022:number;Latest:number};ModuleKind:{CommonJS:number};JsxEmit:{React:number};ScriptKind:{JS:number}
    flattenDiagnosticMessageText(message:unknown,separator:string):string
    createSourceFile(file:string,source:string,target:number,parents:boolean,kind:number):Syntax
    isCallExpression(node:Syntax):boolean
    isStringLiteral(node:Syntax):boolean
    forEachChild(node:Syntax,fn:(node:Syntax)=>void):void
  }
  let ts:Compiler
  try{ts=req('typescript')}catch{throw Error('Install typescript in the prototype project to compile '+entry)}
  const indices=new Map<string,number>()
  const factories:string[]=[]
  function collect(file:string):number{
    const found=indices.get(file)
    if(found!==undefined)return found
    const id=factories.length
    indices.set(file,id)
    factories.push('')
    files.add(file)
    let source=readFileSync(file,'utf8')
    if(file.endsWith('.json'))source='module.exports='+JSON.stringify(JSON.parse(source))
    else if(!file.includes('node_modules')||/\.tsx?$/.test(file)){
      const built=ts.transpileModule(source,{fileName:file,reportDiagnostics:true,compilerOptions:{
        target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true
      }})
      if(built.diagnostics?.length)throw Error(file+': '+built.diagnostics.map(d=>ts.flattenDiagnosticMessageText(d.messageText,' ')).join('; '))
      source=built.outputText
    }
    const local=createRequire(file)
    const deps:Record<string,number>=Object.create(null)
    // Walk syntax nodes so comments, strings and CSS never become dependencies.
    const tree=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS)
    function visit(n:Syntax){
      if(ts.isCallExpression(n)&&n.expression?.text==='require'&&n.arguments?.[0]&&ts.isStringLiteral(n.arguments[0])){
        const name=n.arguments[0].text
        if(!name.includes('.development.js')){
          const base=resolve(dirname(file),name)
          const candidates=name.startsWith('.')?[base,base+'.ts',base+'.tsx',base.replace(/\.js$/,'.ts'),base.replace(/\.js$/,'.tsx'),join(base,'index.ts'),join(base,'index.tsx')]:[]
          const target=candidates.find(p=>existsSync(p)&&statSync(p).isFile())??local.resolve(name)
          if(!target.startsWith('/')&&!/^[A-Za-z]:/.test(target))throw Error('Browser projects cannot import '+name)
          deps[name]=collect(target)
        }
      }
      ts.forEachChild(n,visit)
    }
    visit(tree)
    factories[id]='[function(module,exports,require){\n'+source+'\n},'+JSON.stringify(deps)+']'
    return id
  }
  collect(entry)
  return `const process={env:{NODE_ENV:"production"}},modules=[${factories.join(',')}],cache=[];
function load(id){
  if(cache[id])return cache[id].exports
  if(!modules[id])throw Error("Unsupported dynamic dependency")
  const [fn,deps]=modules[id],module=cache[id]={exports:{}}
  fn(module,module.exports,name=>load(deps[name]))
  return module.exports
}
const entry=load(0)
${model?'export default entry.default':'export const {render,css,dispose,theme}=entry'}`
}
// A project is read and, for TypeScript, compiled once while its entry points and every
// file that contributed to the result keep the same inode, size and timestamps.
const loaded=new Map<string,{entries:string;stamp:string;result:Sources}>()
function stampOf(file:string){
  try{
    const s=statSync(file,{bigint:true})
    return [s.ino,s.size,s.mtimeNs,s.ctimeNs].join(':')
  }catch{return 'missing'}
}
// Each file is stamped as it is first seen, before it is read, so an edit made during
// compilation never matches the stored stamp.
class Tracked extends Set<string> {
  stamps:string[]=[]
  add(file:string){
    if(!this.has(file))this.stamps.push(stampOf(file))
    return super.add(file)
  }
}
export function sources(project:string):Sources{
  const entry=(name:string)=>['.tsx','.ts','.js'].map(ext=>join(project,name+ext)).find(p=>existsSync(p))
  const entries=[entry('model'),entry('view')].join('|')
  const hit=loaded.get(project)
  if(hit&&hit.entries===entries&&hit.stamp===hit.result.files.map(stampOf).join('|'))return hit.result
  // A compiled TypeScript project is also kept on disk, so a new process skips the compiler.
  const compiled=!entries.split('|').every(file=>file.endsWith('.js'))
  const store=join(project,'.laguna','bundle.json')
  if(compiled)try{
    const kept=JSON.parse(readFileSync(store,'utf8'))
    if(kept.format===1&&kept.entries===entries&&kept.stamp===kept.result.files.map(stampOf).join('|')){
      loaded.set(project,kept)
      return kept.result
    }
  }catch{}
  const files=new Tracked()
  function source(name:string){
    const file=entry(name)
    if(!file)throw Error('Missing '+name+' module in '+project)
    files.add(file)
    if(file.endsWith('.js'))return readFileSync(file,'utf8')
    return bundle(file,name==='model',files)
  }
  const model=source('model'),view=source('view')
  const result={model,view,files:[...files],version:createHash('sha256').update(model).digest('hex').slice(0,16)}
  const record={entries,stamp:files.stamps.join('|'),result}
  loaded.set(project,record)
  if(compiled)try{
    mkdirSync(join(project,'.laguna'),{recursive:true})
    writeFileSync(store+'.'+process.pid,JSON.stringify({format:1,...record}))
    renameSync(store+'.'+process.pid,store)
  }catch{}
  return result
}
