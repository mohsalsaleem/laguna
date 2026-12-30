// Checks a page that a browser test already has open. Works with Playwright and Puppeteer.
import {fileURLToPath} from 'node:url'
import {probe} from './rendered.js'
import {accepted,explain,locate,reactHint,uiReport,uiSpec} from './ui.js'
const root=fileURLToPath(new URL('../',import.meta.url))
interface Page {evaluate:(expression:string)=>Promise<unknown>;url:()=>string}
export async function checkUI(page:Page,options:{spec?:string}={}){
  const path=options.spec??'ui.json',spec=uiSpec(path,true)
  const found=await page.evaluate(probe(root,spec,{react:true})) as any
  await locate([found.found])
  const title=new URL(page.url())
  const report=uiReport(spec,[{title:title.pathname+title.search}],[found.found])
  return {...report,...accepted(path,report.failed),...reactHint([found.react])}
}
export async function expectUI(page:Page,options:{spec?:string}={}){
  const report=await checkUI(page,options)
  if(report.failed.length)throw Error('The page breaks '+new Set(report.failed.map(f=>f.rule)).size+' design rule(s):\n'+explain(report.failed))
  // One page rarely shows every component. A page that shows none was not checked.
  if(!report.passed.length&&!('accepted' in report&&report.accepted))throw Error('No design rule matched anything on this page. '+(report.hint??'Check the parts in the spec.'))
  return report
}
