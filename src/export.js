import {readFileSync} from 'node:fs'
import {join} from 'node:path'

// Inline the six self-contained modules as data URLs for file:// use.
export function standalone(root,project,graph,version){
  const read=(dir,file)=>readFileSync(join(dir,file),'utf8')
  const src=join(root,'src')
  const data=code=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64')
  const app=read(src,'app.js').replace(/from '\.\/(model|view|sdk|core)\.js'/g,
    (_,name)=>"from '"+data(read(['model','view'].includes(name)?project:src,name+'.js'))+"'")
  const seed=JSON.stringify({graph,version,hosted:true}).replaceAll('<','\\u003c')
  return read(src,'index.html')
    .replace('<link rel="stylesheet" href="./style.css">',()=>'<style>'+read(src,'style.css')+'</style>')
    .replace('<script type="module" src="./app.js"></script>',()=>
      '<script>window.lagunaSnapshot='+seed+'</script><script type="module" src="'+data(app)+'"></script>')
}
