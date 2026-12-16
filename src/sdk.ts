import {components,themeCSS,themes,type Theme} from './kits.js'
export {components,themeCSS,themes,type Theme}
import type {Command,Json,State,observe} from './core.js'
export type Snapshot<S extends State=State>=ReturnType<typeof observe<S>>&{nextStep?:Command}
export interface RenderContext<S extends State=State> extends Snapshot<S> {
  ui:ReturnType<typeof components>
  h:typeof h
  act:(id:string,input?:Json)=>void
  button:(id:string,text?:string|unknown[],input?:Json,props?:Record<string,unknown>)=>HTMLButtonElement
}
export interface View<S extends State=State> {
  theme?:Theme
  css?:string
  render:(ctx:RenderContext<S>)=>Node
  dispose?:(node:Node)=>void
}
export function h<T extends keyof HTMLElementTagNameMap>(tag:T,props:Record<string,unknown>={},...children:unknown[]):HTMLElementTagNameMap[T]{
  const el=document.createElement(tag)
  for(const [k,v] of Object.entries(props)){
    if(k.startsWith('on'))el.addEventListener(k.slice(2).toLowerCase(),v as EventListener)
    else if(k==='class')el.className=String(v)
    else if(k==='style')Object.assign(el.style,v)
    else if(v!=null&&v!==false)el.setAttribute(k,v===true?'':String(v))
  }
  el.append(...children.flat().filter(c=>c!=null&&c!==false) as (string|Node)[])
  return el
}
const cleanup=new WeakMap<HTMLElement,()=>void>()
export function unmount(host:HTMLElement){
  cleanup.get(host)?.()
  cleanup.delete(host)
  host.shadowRoot?.replaceChildren()
}
export function mount<S extends State>(host:HTMLElement,view:View<S>,node:Snapshot<S>,dispatch:(cmd:Command)=>void){
  unmount(host)
  const root=host.shadowRoot??host.attachShadow({mode:'open'})
  if(node.actions.some(a=>a.simulation))node={...node,actions:node.actions.filter(a=>!a.simulation)}
  const act=(action:string,input:Json=null)=>dispatch({from:node.id,action,input})
  const button:RenderContext<S>['button']=(id,text,input,props={})=>{
    const a=node.actions.find(x=>x.id===id)
    if(!a)throw Error('Unavailable button '+id)
    const sends=input===undefined?a.input:input
    // Tests and the element picker read what a control does from these markers.
    return h('button',{type:'button',...props,'data-laguna-action':id,'data-laguna-input':JSON.stringify(sends??null),onclick:()=>act(id,sends)},text??a.label)
  }
  host.dataset.checkpoint=node.id
  const child=view.render({...node,act,button,h,get ui(){return components(h,button,node.actions)}})
  root.replaceChildren(h('style',{},':host{display:block}*{box-sizing:border-box}button,input,select{font:inherit}button{cursor:pointer}:host-context(.picking) *:hover:not(:has(:hover)){outline:2px solid #6d51da;cursor:crosshair}'+themeCSS(view.theme)+(view.css??'')),child)
  if(view.dispose)cleanup.set(host,()=>view.dispose!(child))
}
