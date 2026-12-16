import {batches} from './storage.js'
import {readFileSync} from 'node:fs'
import {sources} from './project.js'
import {join} from 'node:path'

interface ExportOptions {
  product?:import('./coverage.js').ProductSpec
  verification?:import('./coverage.js').Assessment
  scenarios?:import('./check.js').Scenario[]
  proposalIds?:string[]
  draft?:{model:string;view:string}
}
// Inline the self-contained modules as data URLs for file:// use.
export function standalone(root:string,project:string,graph:import('./core.js').Graph,version:string,options:ExportOptions={}){
  const {product,verification,scenarios,proposalIds,draft}=options
  const code=draft??sources(project)
  const read=(dir:string,file:string)=>readFileSync(join(dir,file),'utf8')
  const src=join(root,'dist')
  const data=(code:string)=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64')
  // Each module is encoded once and shared through an import map, so modules that import
  // each other are not nested inside one another's text.
  const names=['core','sdk','kits','canvas','storage','feedback']
  if(scenarios)names.push('webmcp','check','verify')
  const link=(text:string)=>text.replace(/from '\.\/(\w+)\.js'/g,"from 'laguna:$1'")
  const imports:Record<string,string>={'laguna:model':data(code.model),'laguna:view':data(code.view)}
  for(const name of names)imports['laguna:'+name]=data(link(read(src,name+'.js')))
  const app=link(read(src,'app.js')).replace("import('./webmcp.js')","import('laguna:webmcp')")
  const payload=graph.nodes.length>=256
    ?{graph:{...graph,nodes:[]},chunks:Array.from(batches(graph)),version,hosted:true}
    :{graph,version,hosted:true}
  const seed=JSON.stringify({...payload,product,verification,scenarios,proposalIds,sourceDraft:!!draft}).replaceAll('<','\\u003c')
  return read(src,'index.html')
    .replace(/<link rel="modulepreload"[^>]*>/g,'')
    .replace('<link rel="stylesheet" href="./style.css">',()=>'<style>'+read(src,'style.css')+'</style>')
    .replace('<script type="module" src="./app.js"></script>',()=>
      '<script>window.lagunaSnapshot='+seed+'</script><script type="importmap">'+JSON.stringify({imports})+
      '</script><script type="module" src="'+data(app)+'"></script>')
}

// Optional isolation for the exported UI only. Node-side authoring requires trusted code.
export function sandboxDocument(html:string){
  const policy="default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'"
  const inner=html.replace('<head>','<head><meta http-equiv="Content-Security-Policy" content="'+policy+'">')
  const escaped=inner.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;')
  return '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Laguna review</title><iframe title="Laguna review" style="position:fixed;inset:0;border:0;width:100%;height:100%" sandbox="allow-scripts allow-downloads" srcdoc="'+escaped+'"></iframe>'
}
