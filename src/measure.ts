// Runs in a browser, on any page. Keep it free of imports: its source is also sent to product pages.
export interface UIRule {
  id:string;note?:string;on?:string[];except?:string[];tolerance?:number
  gap?:[string,string];axis?:'x'|'y'
  align?:string[];edge?:'left'|'right'|'center'|'top'|'bottom'|'middle';within?:string
  style?:string;same?:string;of?:string[];known?:string;as?:string[]
  // A gap takes numbers. A style takes a value or a list of allowed values per CSS property.
  is?:unknown
}
export interface UISpec {parts:Record<string,string>;rules:UIRule[]}
export interface Spot {at:string;text?:string}
export interface UIMiss extends Spot {actual:string|number;expected:unknown;property?:string;to?:string}
export interface UIValue extends Spot {property:string;value:string|number}
export interface RuleResult {matched:number;misses:UIMiss[];values:UIValue[]}
export interface Fact extends Spot {tag:string;classes:string[];left:number;values:Record<string,string|number>;next?:{tag:string;classes:string[];gap:number}}
type Box={left:number;right:number;top:number;bottom:number}

export function inspector(root:Document|ShadowRoot){
  const round=(n:number)=>Math.round(n*100)/100
  const px=(value:string)=>parseFloat(value)||0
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
  function spot(el:Element):Spot{
    const names:string[]=[]
    for(let n:Element|null=el;n&&names.length<3&&!['BODY','HTML'].includes(n.tagName);n=n.parentElement){
      const twins=n.parentNode?Array.from(n.parentNode.children).filter(e=>e.tagName===n!.tagName):[]
      names.unshift(n.tagName.toLowerCase()+Array.from(n.classList,c=>'.'+c).join('')+(twins.length>1?':nth-of-type('+(twins.indexOf(n)+1)+')':''))
    }
    const text=el.textContent!.trim().replace(/\s+/g,' ').slice(0,40)
    return {at:names.join(' > '),...(text?{text}:{})}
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
        else{
          try{list=Array.from(root.querySelectorAll<HTMLElement>(spec.parts[name])).filter(el=>index.has(el))}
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
      return /^-?[\d.]+(px)?$/.test(value)?round(parseFloat(value)):value
    }
    return spec.rules.map(rule=>{
      const result:RuleResult={matched:0,misses:[],values:[]},near=rule.tolerance??.5
      if(rule.gap){
        const [from,to]=rule.gap,axis=rule.axis??'y',allowed=[rule.is].flat() as number[]
        const starts=part(from)
        for(const a of starts){
          // A second title further along belongs to the next card. One beside it does not.
          const further=from===to?undefined:follows(a,axis,starts),next=further?index.get(further)!:Infinity
          const b=follows(a,axis,to==='next'?order.filter(painted):part(to).filter(el=>index.get(el)!<next))
          if(!b)continue
          result.matched++
          const actual=distance(a,b,axis)
          if(!allowed.some(n=>Math.abs(n-actual)<=near))result.misses.push({...spot(a),to:spot(b).at,actual,expected:rule.is})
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
          group.forEach((el,i)=>{if(Math.abs(spots[i]-line)>near)result.misses.push({...spot(el),property:edge,actual:spots[i],expected:line})})
        }
      }else if(rule.style){
        for(const el of part(rule.style)){
          result.matched++
          for(const [property,want] of Object.entries(rule.is as Record<string,unknown>)){
            const actual=read(el,property),slack=rule.tolerance??(property==='width'||property==='height'?.5:.05)
            const ok=([want].flat() as (string|number)[]).some(v=>typeof v==='number'?typeof actual==='number'&&Math.abs(actual-v)<=slack:
              String(css(el).getPropertyValue(property))===resolve(property,v))
            if(!ok)result.misses.push({...spot(el),property,actual,expected:want})
          }
        }
      }else if(rule.same){
        for(const el of part(rule.same)){
          result.matched++
          for(const property of rule.of!)result.values.push({...spot(el),property,value:read(el,property)})
        }
      }else if(rule.known){
        const members=new Set(rule.as!.flatMap(part))
        for(const el of part(rule.known)){
          result.matched++
          if(!members.has(el))result.misses.push({...spot(el),actual:'not a known part',expected:rule.as})
        }
      }
      return result
    })
  }
  function facts():Fact[]{
    const visible=order.filter(painted),name=(el:Element)=>({tag:el.tagName.toLowerCase(),classes:Array.from(el.classList).sort()})
    return visible.map(el=>{
      const values:Record<string,string|number>={}
      const wanted=[...(worded(el)?['font-size','font-weight','line-height','color']:[]),
        // The height of a container follows from what is in it today.
        ...(surface(el)&&(worded(el)||!el.childElementCount)?['height']:[]),...(surface(el)?['padding','border-radius','background-color']:[])]
      for(const property of wanted){
        const raw=property==='height'?String(round(el.getBoundingClientRect().height)):css(el).getPropertyValue(property)
        values[property]=/^-?[\d.]+(px)?$/.test(raw)?round(parseFloat(raw)):raw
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
}
