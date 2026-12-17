// Runs in a browser. Walks each scenario by clicking controls in the rendered view.
import {start,step,observe,key,isControl} from './core.js'
import {mount} from './sdk.js'
import type {Command,Json,Prototype} from './core.js'
import type {View} from './sdk.js'
import type {Scenario} from './check.js'
export interface Miss {name:string;step:number;action:string;reason:string}
type Field=HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement
const controls='button,[role=button],[data-laguna-action],a,input[type=button],input[type=submit]'
// Yields one task without the browser's minimum timer delay. Frameworks that schedule
// rendering the same way have run by the time this resolves.
const pause=()=>new Promise<void>(done=>{
  const channel=new MessageChannel()
  channel.port1.onmessage=()=>{channel.port1.close();done()}
  channel.port2.postMessage(0)
})
const show=(value:unknown)=>JSON.stringify(value??null)
// Frameworks render after mount. Wait until the DOM stops changing.
function settle(root:Node){
  return new Promise<void>(done=>{
    const finish=()=>{watch.disconnect();clearTimeout(quiet);clearTimeout(cap);done()}
    let quiet=setTimeout(finish,20)
    const cap=setTimeout(finish,1500)
    const watch=new MutationObserver(()=>{clearTimeout(quiet);quiet=setTimeout(finish,20)})
    watch.observe(root,{subtree:true,childList:true,attributes:true,characterData:true})
  })
}
function write(field:Field,value:Json){
  if(field instanceof HTMLInputElement&&(field.type==='checkbox'||field.type==='radio')){
    if(typeof value!=='boolean')return false
    if(field.checked!==value)field.click()
    return true
  }
  const text=String(value??'')
  if(field instanceof HTMLSelectElement&&!Array.from(field.options).some(o=>o.value===text))return false
  // Framework-controlled fields ignore assignments that bypass the native setter.
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field),'value')!.set!.call(field,text)
  field.dispatchEvent(new Event('input',{bubbles:true}))
  field.dispatchEvent(new Event('change',{bubbles:true}))
  return true
}
const read=(field:Field)=>field instanceof HTMLInputElement&&(field.type==='checkbox'||field.type==='radio')?field.checked:field.value
export async function drive(spec:Prototype,view:View,scenarios:Scenario[]){
  const host=document.body.appendChild(document.createElement('div'))
  let sent:Command[]=[]
  const passed:string[]=[],failed:Miss[]=[]
  for(const scenario of scenarios){
    let graph=start(spec,false),from=graph.active,miss:Miss|undefined
    const show_=(id:string)=>mount(host,view,observe(spec,graph,id),cmd=>{sent.push(cmd)})
    for(const [index,want] of scenario.steps.entries()){
      const fail=(reason:string)=>miss={name:scenario.name,step:index+1,action:want.action??'',reason}
      const target=key(want.input??null)
      let root:ParentNode=host
      const press=(el:HTMLElement)=>{sent=[];el.click();return sent.find(cmd=>cmd.action===want.action)}
      // Returns true when a click sent the expected command.
      const attempt=async()=>{
        const list=Array.from(root.querySelectorAll<HTMLElement>(controls))
          .filter(el=>!(el as HTMLButtonElement).disabled&&el.getAttribute('aria-disabled')!=='true')
          .sort((a,b)=>+(b.dataset.lagunaAction===want.action)-+(a.dataset.lagunaAction===want.action))
        let near:{el:HTMLElement;input:Json}|undefined
        for(const el of list){
          const cmd=press(el)
          if(!cmd)continue
          if(key(cmd.input??null)===target)return true
          near??={el,input:cmd.input??null}
        }
        if(!near)return fail('No control in the rendered view sends this action')
        const plain=(v:Json):v is Record<string,Json>=>!!v&&typeof v==='object'&&!Array.isArray(v)
        const expected=want.input??null
        let got=near.input
        if(plain(got)&&plain(expected)){
          // Find the field behind each differing value by changing one field at a time.
          for(const name of Object.keys(expected)){
            if(plain(got)&&key(got[name]??null)===key(expected[name]))continue
            for(const field of Array.from(root.querySelectorAll<Field>('input,select,textarea'))){
              const before=read(field)
              if(!write(field,expected[name]))continue
              await pause()
              const input=press(near.el)?.input??null
              if(plain(input)&&key(input[name]??null)===key(expected[name])){got=input;break}
              write(field,before)
              await pause()
            }
          }
          if(key(got)===target&&press(near.el))return true
        }
        return fail('The view sends '+show(got)+' where the scenario expects '+show(expected))
      }
      try{
        if(want.actor!==undefined&&want.action&&observe(spec,graph,from).state.actor!==want.actor){
          graph=step(spec,graph,{from,actor:want.actor})
          from=graph.active
        }
        if(!want.action||(spec.actors||spec.events||spec.clock||spec.transitions)&&isControl(want.action)){
          graph=step(spec,graph,{...want,from})
          from=graph.active
          show_(from)
          continue
        }
        show_(from)
        root=host.shadowRoot??host
        // Try at once, then after one task, then once the DOM is quiet.
        for(const wait of [undefined,pause,()=>settle(root)]){
          miss=undefined
          await wait?.()
          if(await attempt()===true)break
        }
        if(miss)break
        graph=step(spec,graph,{from,action:want.action,input:want.input})
        from=graph.active
      }catch(e){fail('The view failed to render: '+(e as Error).message);break}
    }
    if(!miss)try{show_(from);await pause()}catch(e){
      miss={name:scenario.name,step:scenario.steps.length,action:'render',reason:'The final screen failed to render: '+(e as Error).message}
    }
    miss?failed.push(miss):passed.push(scenario.name)
  }
  return {passed,failed}
}
