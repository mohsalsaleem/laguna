import type {Owner,Tree} from './fibers.js'
// Runs in a browser, on any page. Keep it free of runtime imports: its source is also sent to product pages.
export interface UIRule {
  id:string;note?:string;on?:string[];except?:string[];tolerance?:number
  gap?:[string,string];axis?:'x'|'y';adjacent?:boolean
  align?:string[];edge?:'left'|'right'|'center'|'top'|'bottom'|'middle';within?:string
  style?:string;same?:string;of?:string[];known?:string;as?:string[]
  // A gap takes numbers. A style takes a value or a list of allowed values per CSS property.
  is?:unknown
}
// null means the prop was not passed, which is how a default value looks from outside.
export interface ComponentPart {component:string;props?:Record<string,unknown>}
export interface UISpec {parts:Record<string,string|ComponentPart>;rules:UIRule[]}
export interface Spot {at:string;text?:string;component?:string;source?:string}
// The space between two elements belongs to both places, so beside is where the second one is written.
export interface Place {source?:string;beside?:Place}
export interface UIMiss extends Spot {actual:string|number;expected:unknown;property?:string;to?:string;beside?:Place}
export interface UIValue extends Spot {property:string;value:string|number}
// places are the distinct lines of code that drew the matched elements.
export interface RuleResult {matched:number;places:Place[];misses:UIMiss[];values:UIValue[]}
// Every component that owns an element, outermost first, with the place that used it.
export interface Use {name:string;registered:boolean;props:Record<string,string>;source?:string}
export interface Role {tag:string;classes:string[];owners?:Use[];part?:ComponentPart;site?:string}
export interface Fact extends Spot,Role {left:number;values:Record<string,string|number>;next?:Role&{gap:number}}
type Box={left:number;right:number;top:number;bottom:number}

export function inspector(root:Document|ShadowRoot,tree?:Tree,writtenAt?:(fiber:any,exact?:boolean)=>string|undefined){
  const round=(n:number)=>Math.round(n*100)/100
  const px=(value:string)=>parseFloat(value)||0
  // Browsers print a pill radius as a huge number that depends on the browser.
  const plain=(raw:string)=>/^-?[\d.]+(e\+\d+)?(px)?$/.test(raw)?Math.min(9999,round(parseFloat(raw))):raw
  const styles=new Map<Element,CSSStyleDeclaration>()
  function css(el:Element){
    let style=styles.get(el)
    if(!style)styles.set(el,style=getComputedStyle(el))
    return style
  }
  const order=Array.from(root.querySelectorAll<HTMLElement>('*')).filter(el=>{
    if((el as unknown as SVGElement).ownerSVGElement)return false
    const {width,height}=el.getBoundingClientRect()
    // Text for screen readers is clipped to a pixel.
    return width>0&&height>0&&(width>1||height>1)&&css(el).visibility==='visible'
  })
  const index=new Map(order.map((el,i)=>[el,i]))
  const replaced=new Set(['IMG','SVG','VIDEO','CANVAS','INPUT','SELECT','TEXTAREA','HR','IFRAME'])
  const clear=(color:string)=>color==='transparent'||/^rgba\(.*, 0\)$/.test(color)
  const surfaces=new Map<Element,boolean>()
  // A surface has edges a person can see. Text on its own does not.
  function surface(el:Element){
    let answer=surfaces.get(el)
    if(answer===undefined){
      const s=css(el)
      answer=replaced.has(el.tagName.toUpperCase())||!clear(s.backgroundColor)||s.backgroundImage!=='none'||s.boxShadow!=='none'||
        ['Top','Right','Bottom','Left'].some(side=>px(s.getPropertyValue('border-'+side.toLowerCase()+'-width'))>0&&
          !clear(s.getPropertyValue('border-'+side.toLowerCase()+'-color')))
      surfaces.set(el,answer)
    }
    return answer
  }
  const worded=(el:Element)=>Array.from(el.childNodes).some(n=>n.nodeType===3&&n.textContent!.trim())
  const painted=(el:Element)=>surface(el)||worded(el)
  // Invisible padding is spacing, so an element without a surface is measured at its content.
  function box(el:Element):Box{
    const r=el.getBoundingClientRect(),s=css(el)
    if(surface(el))return r
    const side=(name:string)=>px(s.getPropertyValue('padding-'+name))+px(s.getPropertyValue('border-'+name+'-width'))
    return {left:r.left+side('left'),right:r.right-side('right'),top:r.top+side('top'),bottom:r.bottom-side('bottom')}
  }
  const matches=(owner:Owner,part:ComponentPart)=>owner.name===part.component&&
    Object.entries(part.props??{}).every(([name,want])=>[want].flat().some(v=>v===(owner.props[name]??null)))
  function spot(el:Element,wanted?:string|ComponentPart):Spot{
    const names:string[]=[]
    for(let n:Element|null=el;n&&names.length<3&&!['BODY','HTML'].includes(n.tagName);n=n.parentElement){
      const twins=n.parentNode?Array.from(n.parentNode.children).filter(e=>e.tagName===n!.tagName):[]
      names.unshift(n.tagName.toLowerCase()+Array.from(n.classList).slice(0,2).map(c=>'.'+c).join('')+(twins.length>1?':nth-of-type('+(twins.indexOf(n)+1)+')':''))
    }
    const text=el.textContent!.trim().replace(/\s+/g,' ').slice(0,40)
    // Name the component the rule is about, not a wrapper around it or a piece inside it.
    const owners=tree?.owners.get(el)??[]
    const owner=owners.find(o=>typeof wanted==='object'&&matches(o,wanted))??owners.at(-1)
    const source=writtenAt?.(owner?.fiber??tree?.fibers.get(el))
    return {at:names.join(' > '),...(text?{text}:{}),...(owner&&(owner.registered||!tree!.production)?{component:owner.name}:{}),...(source?{source}:{})}
  }
  function follows(a:Element,axis:'x'|'y',among:HTMLElement[]){
    const from=box(a)
    return among.find(el=>{
      if(index.get(el)!<=index.get(a as HTMLElement)!||a.contains(el)||['absolute','fixed'].includes(css(el).position))return false
      const to=box(el)
      // Something beside the element is not below it, and the reverse.
      return axis==='y'?to.left<from.right&&to.right>from.left&&to.bottom>from.top:
        to.top<from.bottom&&to.bottom>from.top&&to.right>from.left
    })
  }
  const distance=(a:Element,b:Element,axis:'x'|'y')=>round(axis==='y'?box(b).top-box(a).bottom:box(b).left-box(a).right)

  function measure(spec:UISpec):RuleResult[]{
    const found=new Map<string,HTMLElement[]>()
    function part(name:string){
      let list=found.get(name)
      if(!list){
        if(name==='@text')list=order.filter(worded)
        else if(name==='@surface')list=order.filter(surface)
        else if(typeof spec.parts[name]==='object'){
          const wanted=spec.parts[name]
          list=order.filter(el=>tree?.owners.get(el)?.some(o=>matches(o,wanted)))
        }else{
          try{list=Array.from(root.querySelectorAll<HTMLElement>(spec.parts[name] as string)).filter(el=>index.has(el))}
          catch{throw Error('Invalid selector for part '+name+': '+spec.parts[name])}
        }
        found.set(name,list)
      }
      return list
    }
    // The browser resolves an expected value the same way it resolved the actual one.
    const resolved=new Map<string,string>()
    function resolve(property:string,value:string){
      const id=property+':'+value
      if(!resolved.has(id)){
        if(!CSS.supports(property,value))throw Error('Invalid value '+value+' for '+property)
        const probe=document.createElement('div')
        probe.style.cssText='position:absolute;border-style:solid'
        probe.style.setProperty(property,value)
        ;(root instanceof Document?root.body:root).append(probe)
        resolved.set(id,getComputedStyle(probe).getPropertyValue(property))
        probe.remove()
      }
      return resolved.get(id)!
    }
    function read(el:Element,property:string):string|number{
      if(property==='width'||property==='height')return round(el.getBoundingClientRect()[property])
      const value=css(el).getPropertyValue(property)
      if(!value&&!CSS.supports(property,'inherit'))throw Error('Unknown CSS property '+property)
      return plain(value)
    }
    return spec.rules.map(rule=>{
      const result:RuleResult={matched:0,places:[],misses:[],values:[]},near=rule.tolerance??.5
      const places=new Set<string>()
      const place=(el:Element,part:string):Place=>{
        const {source}:Spot=tree?spot(el,spec.parts[part]):{at:''}
        return source?{source}:{}
      }
      const matched=(el:Element,part:string,beside?:Place)=>{
        result.matched++
        const found={...place(el,part),...(beside?.source?{beside}:{})},id=JSON.stringify(found)
        if(!places.has(id)){places.add(id);result.places.push(found)}
      }
      if(rule.gap){
        const [from,to]=rule.gap,axis=rule.axis??'y',allowed=[rule.is].flat() as number[]
        const starts=part(from)
        for(const a of starts){
          // A second title further along belongs to the next card, unless the rule is about the space between cards.
          const further=from===to?undefined:follows(a,axis,starts),next=further?index.get(further)!:Infinity
          const b=follows(a,axis,to==='next'?order.filter(painted):part(to).filter(el=>index.get(el)!<next))
          // An adjacent pair has nothing else between it.
          if(!b||rule.adjacent&&b!==follows(a,axis,order.filter(painted)))continue
          const beside=place(b,to)
          matched(a,from,beside)
          const actual=distance(a,b,axis)
          if(!allowed.some(n=>Math.abs(n-actual)<=near))result.misses.push({...spot(a,spec.parts[from]),to:spot(b).component??spot(b).at,actual,expected:rule.is,...(beside.source?{beside:{...beside}}:{})})
        }
      }else if(rule.align){
        const edge=rule.edge!
        const at=(el:Element)=>{
          const b=box(el)
          return round(edge==='center'?(b.left+b.right)/2:edge==='middle'?(b.top+b.bottom)/2:b[edge])
        }
        const all=[...new Set(rule.align.flatMap(part))].sort((a,b)=>index.get(a)!-index.get(b)!)
        for(const group of rule.within?part(rule.within).map(w=>all.filter(el=>w!==el&&w.contains(el))):[all]){
          if(group.length<2)continue
          result.matched+=group.length
          const spots=group.map(at),votes=spots.map(n=>spots.filter(m=>Math.abs(m-n)<=near).length)
          const line=spots[votes.indexOf(Math.max(...votes))]
          group.forEach((el,i)=>{if(Math.abs(spots[i]-line)>near)result.misses.push({...spot(el,rule.align!.map(name=>spec.parts[name]).find(p=>typeof p==='object'&&tree?.owners.get(el)?.some(o=>matches(o,p)))),property:edge,actual:spots[i],expected:line})})
        }
      }else if(rule.style){
        for(const el of part(rule.style)){
          matched(el,rule.style)
          for(const [property,want] of Object.entries(rule.is as Record<string,unknown>)){
            const actual=read(el,property),slack=rule.tolerance??(property==='width'||property==='height'?.5:.05)
            const ok=([want].flat() as (string|number)[]).some(v=>typeof v==='number'?typeof actual==='number'&&Math.abs(actual-Math.min(9999,v))<=slack:
              String(css(el).getPropertyValue(property))===resolve(property,v))
            if(!ok)result.misses.push({...spot(el,spec.parts[rule.style]),property,actual,expected:want})
          }
        }
      }else if(rule.same){
        for(const el of part(rule.same)){
          matched(el,rule.same!)
          for(const property of rule.of!)result.values.push({...spot(el,spec.parts[rule.same]),property,value:read(el,property)})
        }
      }else if(rule.known){
        const members=new Set(rule.as!.flatMap(part))
        for(const el of part(rule.known)){
          matched(el,rule.known)
          if(!members.has(el))result.misses.push({...spot(el),actual:'not a known part',expected:rule.as})
        }
      }
      return result
    })
  }
  function facts():Fact[]{
    const visible=order.filter(painted),variants=['variant','size','color','kind','tone','intent','appearance','orientation']
    const name=(el:Element):Role=>{
      // Shortened names in a production build mean nothing to a reader.
      const owners=tree?.owners.get(el)?.filter(o=>o.registered||!tree.production).map(o=>({name:o.name,registered:o.registered,source:writtenAt?.(o.fiber,true),
        props:Object.fromEntries(variants.filter(k=>typeof o.props[k]==='string'&&/^[a-z][\w-]*$/i.test(o.props[k])).map(k=>[k,o.props[k] as string]))}))
      return {tag:el.tagName.toLowerCase(),classes:Array.from(el.classList).sort(),...(tree?{owners:owners??[]}:{})}
    }
    return visible.map(el=>{
      const values:Record<string,string|number>={}
      const wanted=[...(worded(el)?['font-size','font-weight','line-height','color']:[]),
        // The height of a container follows from what is in it today.
        ...(surface(el)&&(worded(el)||!el.childElementCount)?['height']:[]),...(surface(el)?['padding','border-radius','background-color']:[])]
      for(const property of wanted){
        const raw=property==='height'?String(round(el.getBoundingClientRect().height)):css(el).getPropertyValue(property)
        values[property]=plain(raw)
      }
      const next=follows(el,'y',visible)
      return {...name(el),...spot(el),left:round(box(el).left),values,...(next?{next:{...name(next),gap:distance(el,next,'y')}}:{})}
    })
  }
  return {measure,facts}
}
// Animation would make a measurement depend on when it was taken.
export function still(root:Document|ShadowRoot){
  const sheet=new CSSStyleSheet()
  sheet.replaceSync('*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}')
  root.adoptedStyleSheets=[...root.adoptedStyleSheets,sheet]
  return ()=>{root.adoptedStyleSheets=root.adoptedStyleSheets.filter(s=>s!==sheet)}
}
