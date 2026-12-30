// Parses the command line once. The thin client and the full CLI share the result.
import {existsSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'
export const root=fileURLToPath(new URL('../',import.meta.url))
const args=process.argv.slice(2)
function option(name:string,fallback?:string) {
  const i=args.indexOf('--'+name)
  if(i<0) return fallback
  if(!args[i+1]) throw Error('Missing --'+name+' value')
  return args.splice(i,2)[1]
}
const explicitProject=option('project')
export const project=resolve(explicitProject??(['model.js','model.ts','ui.json'].some(name=>existsSync(name))?'.':join(root,'sample')))
export const template=option('template','starter')
const itemName=option('name')
const from=option('from')
const actor=option('actor')
const budget=option('limit')
const goalText=option('goal')
const other=option('diff')
const seconds=option('seconds')
const against=option('against')
export const storage=option('storage')
function flag(name:string){
  const i=args.indexOf('--'+name)
  if(i>=0)args.splice(i,1)
  return i>=0
}
const flags={gaps:flag('gaps'),conformance:flag('conformance'),affected:flag('affected'),replace:flag('replace'),strict:flag('strict'),fork:flag('fork'),all:flag('all'),dry:flag('dry'),model:flag('model'),raw:flag('raw'),sandbox:flag('sandbox'),tests:flag('tests'),synth:flag('synth'),suggest:flag('suggest'),accept:flag('accept')}
export const port=Number(option('port',process.env.PORT??'3000'))
export const [cmd,arg,data]=args
export const rest=args.slice(1)
// Everything a command needs, so a running dev server can run it for another process.
export interface Call {
  cmd:string;against?:string;actor?:string;arg?:string;data?:string;from?:string;name?:string;limit?:string;goal?:string;diff?:string;seconds?:string
  flags:typeof flags;input?:string
  // Indented JSON for a person at a terminal, one line for a program reading a pipe.
  pretty?:boolean
}
export const call:Call={cmd,against,actor,arg,data,from,name:itemName,limit:budget,goal:goalText,diff:other,seconds,flags,pretty:process.stdout.isTTY===true}
