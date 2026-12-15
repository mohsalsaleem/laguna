// Drives the rendered view in headless Chrome without a browser automation dependency.
import {spawn} from 'node:child_process'
import {existsSync,mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import type {Scenario} from './check.js'
import type {Miss} from './drive.js'
export type ViewReport={passed:number;failed:Miss[]}|{skipped:string}
export function browserPath(){
  const local=process.env.LOCALAPPDATA??'',programs=process.env.PROGRAMFILES??'C:/Program Files'
  return [process.env.CHROME_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    '/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser','/snap/bin/chromium',
    programs+'/Google/Chrome/Application/chrome.exe',local+'/Google/Chrome/Application/chrome.exe',
    programs+' (x86)/Microsoft/Edge/Application/msedge.exe'
  ].find(path=>path&&existsSync(path))
}
function page(root:string,code:{model:string;view:string},scenarios:Scenario[]){
  const read=(name:string)=>readFileSync(join(root,'dist',name),'utf8')
  const data=(text:string)=>'data:text/javascript;base64,'+Buffer.from(text).toString('base64')
  const core=data(read('core.js'))
  const sdk=data(read('sdk.js').replaceAll("'./kits.js'","'"+data(read('kits.js'))+"'"))
  const drive=data(read('drive.js').replaceAll("'./core.js'","'"+core+"'").replaceAll("'./sdk.js'","'"+sdk+"'"))
  const script=`const fail=e=>window.lagunaResult??={error:String(e?.reason?.message??e?.message??e)}
addEventListener('error',fail);addEventListener('unhandledrejection',fail)
try{
  const [{default:spec},view,{drive}]=await Promise.all([import('${data(code.model)}'),import('${data(code.view)}'),import('${drive}')])
  window.lagunaResult=await drive(spec,view,${JSON.stringify(scenarios).replaceAll('<','\\u003c')})
}catch(e){fail(e)}`
  return '<!doctype html><meta charset="utf-8"><title>Laguna check</title><body><script type="module">'+script+'</script>'
}
export interface Browser {alive:boolean;drive:(code:{model:string;view:string},scenarios:Scenario[])=>Promise<ViewReport>;close:()=>Promise<void>}
// One browser can check many times. A long-running server keeps it open between checks.
export async function openBrowser(root:string):Promise<Browser|undefined>{
  const bin=browserPath()
  if(!bin)return
  const dir=mkdtempSync(join(tmpdir(),'laguna-check-'))
  const chrome=spawn(bin,['--headless=new','--remote-debugging-port=0','--user-data-dir='+join(dir,'profile'),
    '--no-first-run','--no-default-browser-check','--disable-gpu','--disable-extensions',
    ...(process.env.LAGUNA_CHROME_ARGS?.split(' ').filter(Boolean)??[]),'about:blank'],{stdio:['ignore','ignore','pipe']})
  const waiting=new Map<number,{done:(value:any)=>void;fail:(e:Error)=>void}>()
  let socket:WebSocket|undefined,next=0
  async function close(){
    socket?.close()
    chrome.kill()
    await new Promise(done=>chrome.exitCode===null&&chrome.signalCode===null?chrome.once('exit',done):done(null))
    // Chrome's helper processes can outlive it briefly and still write to the profile.
    // A leftover temporary profile must never fail a check.
    try{rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100})}catch{}
  }
  try{
    const address=await new Promise<string>((done,fail)=>{
      let log=''
      chrome.stderr.on('data',chunk=>{
        const match=(log+=chunk).match(/DevTools listening on (ws:\/\/\S+)/)
        if(match)done(match[1])
      })
      chrome.once('error',fail)
      chrome.once('exit',()=>fail(Error('The browser exited before the view check started')))
    })
    const ws=socket=new WebSocket(address)
    await new Promise((done,fail)=>{ws.onopen=done;ws.onerror=()=>fail(Error('Could not connect to the browser'))})
    ws.onmessage=event=>{
      const message=JSON.parse(String(event.data)),entry=waiting.get(message.id)
      if(!entry)return
      waiting.delete(message.id)
      message.error?entry.fail(Error(message.error.message)):entry.done(message.result)
    }
  }catch(e){await close();throw e}
  chrome.once('exit',()=>{for(const entry of waiting.values())entry.fail(Error('The view check timed out or the browser closed'))})
  const send=(method:string,params:object={},sessionId?:string)=>new Promise<any>((done,fail)=>{
    if(chrome.exitCode!==null||chrome.signalCode!==null)return fail(Error('The browser closed'))
    waiting.set(++next,{done,fail})
    socket!.send(JSON.stringify({id:next,method,params,sessionId}))
  })
  async function drive(code:{model:string;view:string},scenarios:Scenario[]):Promise<ViewReport>{
    const {targetId}=await send('Target.createTarget',{url:'about:blank'})
    const expire=setTimeout(()=>void send('Target.closeTarget',{targetId}).catch(()=>{}),60000)
    try{
      const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true})
      // The check page is self-contained. Load it into this fresh target
      // without a temporary file or a race with navigation.
      const {frameTree}=await send('Page.getFrameTree',{},sessionId)
      await send('Page.setDocumentContent',{frameId:frameTree.frame.id,html:page(root,code,scenarios)},sessionId)
      const expression='new Promise(done=>{const t=setInterval(()=>{if(window.lagunaResult){clearInterval(t);done(window.lagunaResult)}},10)})'
      let reply
      for(let tries=0;;tries++){
        try{reply=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);break}
        catch(e){if(tries>=3||!/context|navigat/i.test((e as Error).message))throw e}
      }
      const result=reply.result?.value
      if(!result||result.error)throw Error('View check failed to start: '+(result?.error??reply.exceptionDetails?.text??'no result'))
      return {passed:result.passed.length,failed:result.failed}
    }finally{
      clearTimeout(expire)
      await send('Target.closeTarget',{targetId}).catch(()=>{})
    }
  }
  return {drive,close,get alive(){return chrome.exitCode===null&&chrome.signalCode===null}}
}
export const skipped:ViewReport={skipped:'No Chrome, Chromium or Edge found. Set CHROME_BIN to check the rendered view.'}
export async function driveView(root:string,code:{model:string;view:string},scenarios:Scenario[]):Promise<ViewReport>{
  const browser=await openBrowser(root)
  if(!browser)return skipped
  try{return await browser.drive(code,scenarios)}finally{await browser.close()}
}
