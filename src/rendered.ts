// Drives the rendered view in headless Chrome without a browser automation dependency.
import {spawn} from 'node:child_process'
import {existsSync,mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import type {Scenario} from './check.js'
import type {Miss} from './drive.js'
import type {UISpec} from './measure.js'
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
const data=(text:string)=>'data:text/javascript;base64,'+Buffer.from(text).toString('base64')
const page=(script:string)=>`<!doctype html><meta charset="utf-8"><title>Laguna check</title><body><script type="module">
const fail=e=>window.lagunaResult??={error:String(e?.reason?.message??e?.message??e)}
addEventListener('error',fail);addEventListener('unhandledrejection',fail)
try{${script}}catch(e){fail(e)}</script>`
function drivePage(root:string,code:{model:string;view:string},scenarios:Scenario[]){
  const read=(name:string)=>readFileSync(join(root,'dist',name),'utf8')
  const core=data(read('core.js'))
  const sdk=data(read('sdk.js').replaceAll("'./kits.js'","'"+data(read('kits.js'))+"'"))
  const drive=data(read('drive.js').replaceAll("'./core.js'","'"+core+"'").replaceAll("'./sdk.js'","'"+sdk+"'"))
  return page(`
  const [{default:spec},view,{drive}]=await Promise.all([import('${data(code.model)}'),import('${data(code.view)}'),import('${drive}')])
  window.lagunaResult=await drive(spec,view,${JSON.stringify(scenarios).replaceAll('<','\\u003c')})
`)
}
type Size={width:number;height:number}
// Mounts each state alone and measures it before moving to the next.
function measurePage(root:string,view:string,states:object[],size:Size,spec:UISpec|null){
  const read=(name:string)=>readFileSync(join(root,'dist',name),'utf8')
  const sdk=data(read('sdk.js').replaceAll("'./kits.js'","'"+data(read('kits.js'))+"'"))
  const json=(value:unknown)=>JSON.stringify(value).replaceAll('<','\\u003c')
  return page(`
  const [view,{mount},{inspector,still}]=await Promise.all([import('${data(view)}'),import('${sdk}'),import('${data(read('measure.js'))}')])
  const spec=${json(spec)},found=[]
  document.body.style.margin=0
  const host=document.body.appendChild(document.createElement('div'))
  Object.assign(host.style,{width:'${size.width}px',height:'${size.height}px'})
  // Yields a task, so a framework that renders after mount has finished.
  const pause=()=>new Promise(done=>{const c=new MessageChannel();c.port1.onmessage=()=>{c.port1.close();done()};c.port2.postMessage(0)})
  let quiet=false
  for(const state of ${json(states)}){
    try{
      mount(host,view,state,()=>{})
      if(!quiet){still(host.shadowRoot);quiet=true}
      await pause();await pause()
      await document.fonts.ready
      await Promise.all(Array.from(host.shadowRoot.querySelectorAll('img'),i=>i.decode().catch(()=>{})))
    }catch(e){throw Error('The view failed to render '+state.title+': '+e.message)}
    const look=inspector(host.shadowRoot)
    found.push(spec?look.measure(spec):look.facts())
  }
  window.lagunaResult={found}
`)
}
// Product code stays untouched. This expression is evaluated in the loaded page.
export function probe(root:string,spec:UISpec|null,{react=false,opened=false}){
  const source=['measure',...(react?['fibers']:[])].map(name=>readFileSync(join(root,'dist',name+'.js'),'utf8').replaceAll('export function','function')
    .replace(/^import .*$/gm,'')).join('\n')
  return `(async()=>{${source}
    ${opened?`if(document.readyState!=='complete')await new Promise(done=>addEventListener('load',done,{once:true}))
    const status=performance.getEntriesByType('navigation')[0]?.responseStatus
    if(status>=400)throw Error('The page answered '+status+' at '+location.href)`:''}
    ${react?`for(let i=0;!componentTree(document);i++){
      if(i===100)throw Error('No React app found at '+location.href)
      await new Promise(done=>setTimeout(done,50))
    }`:''}
    const restore=still(document),pause=${opened?250:100}
    try{
      // Wait for client rendering to go quiet.
      await new Promise(done=>{
        const finish=()=>{watch.disconnect();clearTimeout(cap);done()}
        let quiet=setTimeout(finish,pause)
        const cap=setTimeout(finish,5000)
        const watch=new MutationObserver(()=>{clearTimeout(quiet);quiet=setTimeout(finish,pause)})
        watch.observe(document,{subtree:true,childList:true,attributes:true,characterData:true})
      })
      await document.fonts.ready
      const spec=${JSON.stringify(spec)}
      let tree,found,last,settled=false
      // Two equal measurements in a row mean the page has stopped changing.
      for(let i=0;i<10&&!settled;i++){
        if(i)await new Promise(done=>setTimeout(done,pause))
        tree=${react?'componentTree(document)':'undefined'}
        const look=inspector(document,tree${react?',writtenAt':''})
        found=spec?look.measure(spec):look.facts()
        const now=JSON.stringify(found)
        settled=now===last
        last=now
      }
      const wanted=Object.values(spec?.parts??{}).flatMap(p=>p.component??[])
      return {url:location.href,settled,found,
        ...(tree?{react:{production:tree.production,missing:wanted.filter(name=>!tree.names.has(name))}}:{})}
    }finally{restore()}
  })()`
}
export interface Browser {alive:boolean;drive:(code:{model:string;view:string},scenarios:Scenario[])=>Promise<ViewReport>;screens:(view:string,states:object[],size:Size,spec:UISpec|null)=>Promise<unknown[]>;page:(url:string,size:Size,spec:UISpec|null,react?:boolean)=>Promise<unknown>;signIn:(cookies:object[],origins:{origin:string;localStorage?:{name:string;value:string}[]}[])=>Promise<void>;close:()=>Promise<void>}
// One browser can check many times. A long-running server keeps it open between checks.
export async function openBrowser(root:string):Promise<Browser|undefined>{
  const bin=browserPath()
  if(!bin)return
  const dir=mkdtempSync(join(tmpdir(),'laguna-check-'))
  const chrome=spawn(bin,['--headless=new','--remote-debugging-port=0','--user-data-dir='+join(dir,'profile'),
    '--no-first-run','--no-default-browser-check','--disable-gpu','--disable-extensions',
    ...(process.env.LAGUNA_CHROME_ARGS?.split(' ').filter(Boolean)??[]),'about:blank'],{stdio:['ignore','ignore','pipe']})
  const waiting=new Map<number,{done:(value:any)=>void;fail:(e:Error)=>void}>()
  const busy=new Map<string,{open:Set<string>;since:number}>()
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
      const traffic=busy.get(message.sessionId)
      if(traffic){
        // Open connections such as a hot reload socket never finish, so they do not count.
        const {requestId,type}=message.params??{}
        if(message.method==='Network.requestWillBeSent'&&!['EventSource','WebSocket','Ping'].includes(type))traffic.open.add(requestId)
        else if(['Network.loadingFinished','Network.loadingFailed'].includes(message.method))traffic.open.delete(requestId)
        else if(message.method==='Network.responseReceived'&&message.params.response.mimeType==='text/event-stream')traffic.open.delete(requestId)
        if(String(message.method).startsWith('Network.'))traffic.since=Date.now()
      }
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
  const poll='new Promise(done=>{const t=setInterval(()=>{if(window.lagunaResult){clearInterval(t);done(window.lagunaResult)}},10)})'
  async function visit(content:{html:string}|{url:string},expression:string,size?:Size){
    const {targetId}=await send('Target.createTarget',{url:'about:blank'})
    const expire=setTimeout(()=>void send('Target.closeTarget',{targetId}).catch(()=>{}),60000)
    try{
      const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true})
      if(size){
        await send('Emulation.setDeviceMetricsOverride',{...size,deviceScaleFactor:1,mobile:false},sessionId)
        await send('Emulation.setScrollbarsHidden',{hidden:true},sessionId)
      }
      if('url' in content){
        const local=stored.find(o=>o.origin===new URL(content.url).origin)?.localStorage
        if(local?.length){
          await send('Page.enable',{},sessionId)
          await send('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.origin===${JSON.stringify(new URL(content.url).origin)})for(const {name,value} of ${JSON.stringify(local)})localStorage.setItem(name,value)`},sessionId)
        }
        const traffic={open:new Set<string>(),since:Date.now()}
        busy.set(sessionId,traffic)
        await send('Network.enable',{},sessionId)
        const {errorText}=await send('Page.navigate',{url:content.url},sessionId)
        if(errorText)throw Error('Could not open '+content.url+': '+errorText)
        // Code and data that load late change the page. Wait until nothing has moved for half a second.
        for(const end=Date.now()+20000;Date.now()<end&&(traffic.open.size||Date.now()-traffic.since<500);)await new Promise(done=>setTimeout(done,50))
        busy.delete(sessionId)
      }else{
        // The check page is self-contained. Load it into this fresh target
        // without a temporary file or a race with navigation.
        const {frameTree}=await send('Page.getFrameTree',{},sessionId)
        await send('Page.setDocumentContent',{frameId:frameTree.frame.id,html:content.html},sessionId)
      }
      let reply
      for(let tries=0;;tries++){
        try{reply=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);break}
        catch(e){if(tries>=3||!/context|navigat/i.test((e as Error).message))throw e}
      }
      if(reply.exceptionDetails){
        const {exception,text}=reply.exceptionDetails
        throw Error((exception?.description?.split('\n')[0]??text).replace(/^Error: /,''))
      }
      const result=reply.result?.value
      if(!result||result.error)throw Error('View check failed to start: '+(result?.error??'no result'))
      return result
    }finally{
      clearTimeout(expire)
      await send('Target.closeTarget',{targetId}).catch(()=>{})
    }
  }
  async function drive(code:{model:string;view:string},scenarios:Scenario[]):Promise<ViewReport>{
    const result=await visit({html:drivePage(root,code,scenarios)},poll)
    return {passed:result.passed.length,failed:result.failed}
  }
  const screens=async(view:string,states:object[],size:Size,spec:UISpec|null)=>
    (await visit({html:measurePage(root,view,states,size,spec)},poll,size)).found
  const measurePageAt=(url:string,size:Size,spec:UISpec|null,react=false)=>visit({url},probe(root,spec,{react,opened:true}),size)
  // Playwright's saved storage state: cookies and local storage of a signed-in browser.
  let stored:Parameters<Browser['signIn']>[1]=[]
  const signIn:Browser['signIn']=async(cookies,origins)=>{
    await send('Storage.setCookies',{cookies:cookies.map((c:any)=>({...c,expires:c.expires>0?c.expires:undefined}))})
    stored=origins
  }
  return {drive,screens,signIn,page:measurePageAt,close,get alive(){return chrome.exitCode===null&&chrome.signalCode===null}}
}
export const skipped:ViewReport={skipped:'No Chrome, Chromium or Edge found. Set CHROME_BIN to check the rendered view.'}
export async function driveView(root:string,code:{model:string;view:string},scenarios:Scenario[]):Promise<ViewReport>{
  const browser=await openBrowser(root)
  if(!browser)return skipped
  try{return await browser.drive(code,scenarios)}finally{await browser.close()}
}
