// Entry point. A dev server for the project already holds its graph, sources and browser,
// so a command is handed to it when one is running. Otherwise the full CLI loads here.
import {readFileSync} from 'node:fs'
import {request} from 'node:http'
import {join,resolve} from 'node:path'
import {project,call} from './args.js'
const served=['gaps','explain','check','coverage','requirements','audit','atlas','export','feedback','inspect','actor','event','outcome','advance','act','restore','reset']
function remote(){
  return new Promise<boolean>(done=>{
    try{
      const {port,token}=JSON.parse(readFileSync(join(project,'.laguna','server.json'),'utf8'))
      const body=JSON.stringify(call)
      const req=request({host:'127.0.0.1',port,path:'/command',method:'POST',
        headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body),'X-Laguna-Token':token}},res=>{
        let text=''
        res.setEncoding('utf8')
        res.on('data',chunk=>text+=chunk)
        res.on('end',()=>{
          // Any other status means the server could not take the command. Run it here.
          if(res.statusCode!==200)return done(false)
          const {lines,status,error}=JSON.parse(text)
          for(const line of lines)console.log(line)
          if(error)console.error(error)
          process.exitCode=status
          done(true)
        })
      })
      req.on('error',()=>done(false))
      req.end(body)
    }catch{done(false)}
  })
}
if(served.includes(call.cmd)){
  // Paths and piped input belong to this process, not the server's.
  if(call.cmd==='export'&&call.arg)call.arg=resolve(call.arg)
  if(call.cmd==='feedback'&&call.arg&&call.arg!=='clear')call.input=readFileSync(call.arg==='-'?0:call.arg,'utf8')
}
if(process.env.LAGUNA_NO_SERVER==='1'||!served.includes(call.cmd)||!await remote())await import('./cli.js')
