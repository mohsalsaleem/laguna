// Turns a position in served code into the file and line a person wrote.
import {SourceMap} from 'node:module'
import {readFile} from 'node:fs/promises'
import {relative,isAbsolute} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
export function locator(){
  const maps=new Map<string,Promise<SourceMap|undefined>>()
  // A server reports its own files. Read them only inside the folder being worked on.
  const inside=(url:string)=>{
    const path=relative(process.cwd(),fileURLToPath(url))
    return path.startsWith('..')||isAbsolute(path)?undefined:path
  }
  const get=async(url:string)=>{
    if(url.startsWith('file:')){
      if(!inside(url))throw Error('Outside this folder')
      return readFile(new URL(url),'utf8')
    }
    const response=await fetch(url,{signal:AbortSignal.timeout(5000)})
    if(!response.ok)throw Error('Unavailable')
    return response.text()
  }
  async function load(url:string){
    try{
      const link=[...(await get(url)).matchAll(/[#@] sourceMappingURL=(\S+)/g)].at(-1)?.[1]
      // fetch also reads data: URLs, which development servers use.
      return link?new SourceMap(JSON.parse(await get(new URL(link,url).href))):undefined
    }catch{return}
  }
  return async(frame:string)=>{
    const [,url,line,column]=frame.replace(/^about:\/\/React\/\w+\/(file:.*?)(\?\d+)?(:\d+:\d+)$/,'$1$3').match(/^([a-z-]+:\/\/.*):(\d+):(\d+)$/)??[]
    // React 18 gives a file and line directly.
    if(!url){
      const path=frame.replace(/:\d+$/,'')
      return isAbsolute(path)?(inside(pathToFileURL(path).href)??path)+frame.slice(path.length):frame
    }
    // The path is right for code run with eval, but the line belongs to generated code.
    if(!/^(https?|file):/.test(url))return url.replace(/^[a-z-]+:\/+(\([^)]*\)\/)?(\.\/)?/,'').replace(/\?.*$/,'')
    if(!maps.has(url))maps.set(url,load(url))
    const entry=(await maps.get(url))?.findEntry(Number(line)-1,Number(column)-1)
    if(!entry||!('originalSource' in entry)||!entry.originalSource)return
    let path=entry.originalSource
    try{
      const source=new URL(isAbsolute(path)?pathToFileURL(path):path,url)
      path=source.protocol==='file:'?inside(source.href)??fileURLToPath(source):decodeURIComponent(source.pathname).slice(1)
    }catch{}
    return path+':'+(entry.originalLine+1)
  }
}
