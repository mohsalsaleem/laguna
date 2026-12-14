// The view runs inside an isolated shadow root for each checkpoint.
export function h(tag, props={}, ...children) {
  const el=document.createElement(tag)
  for(const [k,v] of Object.entries(props)) {
    if(k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(),v)
    else if(k==='class') el.className=v
    else if(k==='style') Object.assign(el.style,v)
    else if(v!=null && v!==false) el.setAttribute(k,v===true?'':v)
  }
  el.append(...children.flat().filter(c=>c!=null && c!==false))
  return el
}
export function mount(host,view,node,dispatch) {
  const root=host.shadowRoot??host.attachShadow({mode:'open'})
  const act=(action,input=null)=>dispatch({from:node.id,action,input})
  const button=(id,text,input,props={})=>{
    const a=node.actions.find(x=>x.id===id)
    if(!a) throw Error('Unavailable button '+id)
    return h('button',{type:'button',...props,onclick:()=>act(id,input===undefined?a.input:input)},text??a.label)
  }
  root.replaceChildren(h('style',{},':host{display:block}*{box-sizing:border-box}button,input,select{font:inherit}button{cursor:pointer}'+(view.css??'')),
    view.render({...node,act,button,h}))
}
