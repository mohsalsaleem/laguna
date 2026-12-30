// Checks a page that a browser test already has open. Works with Playwright and Puppeteer.
import {fileURLToPath} from 'node:url'
import {probe} from './rendered.js'
import {explain,locate,reactHint,uiReport,uiSpec} from './ui.js'
const root=fileURLToPath(new URL('../',import.meta.url))
interface Page {evaluate:(expression:string)=>Promise<unknown>;url:()=>string}
export async function checkUI(page:Page,options:{spec?:string}={}){
  const spec=uiSpec(options.spec??'ui.json',true)
  const found=await page.evaluate(probe(root,spec,{react:true})) as any
  await locate([found.found])
  const title=new URL(page.url())
  return {...uiReport(spec,[{title:title.pathname+title.search}],[found.found]),...reactHint([found.react])}
}
export async function expectUI(page:Page,options:{spec?:string}={}){
  const report=await checkUI(page,options)
  if(report.failed.length)throw Error('The page breaks '+new Set(report.failed.map(f=>f.rule)).size+' design rule(s):\n'+explain(report.failed))
  // One page rarely shows every component. A page that shows none was not checked.
  if(!report.passed.length)throw Error('No design rule matched anything on this page. '+(report.hint??'Check the parts in the spec.'))
  return report
}
