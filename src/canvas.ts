// A checkpoint occupies one depth column. Siblings never change relative order.
interface Entry {id:string;parent:string|null}
interface Position extends Entry {
  x:number;y:number;band:number;children:Position[];slot:number
}
interface Viewport {width:number;height:number}
function lower(column:Position[],before:(p:Position)=>boolean){
  let lo=0,hi=column.length
  while(lo<hi){
    const mid=(lo+hi)>>>1
    if(before(column[mid]))lo=mid+1
    else hi=mid
  }
  return lo
}

export class Layout {
  private readonly stride:number
  private readonly cardWidth:number
  private readonly halfCard:number
  private readonly bandHeight:number
  constructor({width,height}:Viewport={width:352,height:720}){
    this.cardWidth=width
    this.stride=width+112
    this.halfCard=(height+40)/2
    this.bandHeight=height+80
  }
  positions=new Map<string,Position>()
  private columns:Position[][]=[]
  width=0
  height=0

  private link(raw:Entry){
    const parent=raw.parent===null?undefined:this.positions.get(raw.parent)
    if(raw.parent!==null&&!parent)throw Error('Missing parent '+raw.parent)
    const x=parent?parent.x+this.stride:0
    const p:Position={id:raw.id,parent:raw.parent,x,y:0,band:this.bandHeight,children:[],slot:parent?.children.length??0}
    parent?.children.push(p)
    this.positions.set(p.id,p)
    this.width=Math.max(this.width,x+this.cardWidth)
    return p
  }

  // Linear bulk construction. Iterative traversal also handles long single paths.
  reset(nodes:readonly Entry[]){
    const work=this.build(nodes)
    while(!work.next().done){ /* synchronous rebuild */ }
  }

  async prepare(nodes:readonly Entry[],yieldTask:()=>Promise<void>){
    let deadline=performance.now()+4
    for(const _ of this.build(nodes)){
      if(performance.now()>=deadline){
        await yieldTask()
        deadline=performance.now()+4
      }
    }
  }

  private *build(nodes:readonly Entry[]){
    this.positions.clear()
    this.columns=[]
    this.width=this.height=0
    if(!nodes.length)return
    let work=0
    for(const raw of nodes){
      this.link(raw)
      if(++work%512===0)yield
    }
    for(let i=nodes.length-1;i>=0;i--){
      const p=this.positions.get(nodes[i].id)!
      if(p.children.length){
        p.band=0
        for(const child of p.children){
          p.band+=child.band
          if(++work%512===0)yield
        }
      }
      if(++work%512===0)yield
    }
    const root=this.positions.get(nodes[0].id)!
    this.height=root.band
    root.y=root.band/2
    const stack=[root]
    while(stack.length){
      const p=stack.pop()!
      ;(this.columns[p.x/this.stride]??=[]).push(p)
      let bottom=p.y+p.band/2
      for(let i=p.children.length-1;i>=0;i--){
        const c=p.children[i]
        c.y=bottom-c.band/2
        bottom-=c.band
        stack.push(c)
        if(++work%512===0)yield
      }
    }
  }

  // Caller guarantees a retained prefix. A first child inherits its leaf's band.
  // A fork grows only its ancestors and moves following sibling subtrees.
  reconcile(nodes:readonly Entry[]){
    if(!this.positions.size||nodes.length<this.positions.size||nodes.length>this.positions.size+64){
      this.reset(nodes)
      return
    }
    for(let i=this.positions.size;i<nodes.length;i++){
      const n=this.link(nodes[i])
      let p=this.positions.get(n.parent!)!
      n.y=p.y
      if(n.slot){
        n.y+=p.band/2+this.bandHeight/2
        this.height+=this.bandHeight
        const shifts:Position[]=[]
        while(true){
          p.y+=this.bandHeight/2
          p.band+=this.bandHeight
          if(!p.parent)break
          const parent:Position=this.positions.get(p.parent)!
          for(let j=p.slot+1;j<parent.children.length;j++)shifts.push(parent.children[j])
          p=parent
        }
        while(shifts.length){
          const moved=shifts.pop()!
          moved.y+=this.bandHeight
          for(const child of moved.children)shifts.push(child)
        }
      }
      const column=this.columns[n.x/this.stride]??=[]
      column.splice(lower(column,p=>p.y<n.y),0,n)
    }
  }

  visible(x:number,y:number,z:number,viewport:Viewport){
    const ids:string[]=[]
    const first=Math.max(0,Math.ceil(((-90-x)/z-this.cardWidth)/this.stride))
    const last=Math.min(this.columns.length-1,Math.floor((viewport.width+90-x)/z/this.stride))
    for(let d=first;d<=last;d++){
      const col=this.columns[d]
      for(let i=lower(col,p=>y+p.y*z+this.halfCard*z<-90);i<col.length;i++){
        const p=col[i]
        if(y+p.y*z-this.halfCard*z>viewport.height+90)break
        ids.push(p.id)
      }
    }
    return ids
  }

  // Both endpoints are monotone within a column, including crossing the
  // viewport when neither endpoint is visible. Emit only intersecting bounds.
  paths(x:number,y:number,z:number,viewport:Viewport){
    const paths:string[]=[]
    const first=Math.max(1,Math.ceil((-90-x)/z/this.stride))
    const last=Math.min(this.columns.length-1,Math.floor(((viewport.width+90-x)/z+112)/this.stride))
    const from=(n:Position)=>this.positions.get(n.parent!)!
    for(let d=first;d<=last;d++){
      const col=this.columns[d]
      for(let i=lower(col,n=>y+Math.max(n.y,from(n).y)*z<-90);i<col.length;i++){
        const n=col[i],p=from(n)
        if(y+Math.min(n.y,p.y)*z>viewport.height+90)break
        paths.push('M'+(p.x+this.cardWidth)+' '+p.y+' C'+(n.x-38)+' '+p.y+' '+(n.x-74)+' '+n.y+' '+n.x+' '+n.y)
      }
    }
    return paths.join(' ')
  }
}

export class Selection<K> {
  private listeners=new Map<K,Set<(active:boolean)=>void>>()
  private current?:K
  subscribe(key:K,fn:(active:boolean)=>void){
    const group=this.listeners.get(key)??new Set()
    group.add(fn)
    this.listeners.set(key,group)
    fn(this.current===key)
    return ()=>{
      group.delete(fn)
      if(!group.size&&this.listeners.get(key)===group)this.listeners.delete(key)
    }
  }
  clear(){this.listeners.clear()}
  select(key:K){
    const old=this.current
    if(old===key)return
    this.current=key
    if(old!==undefined)this.listeners.get(old)?.forEach(fn=>fn(false))
    this.listeners.get(key)?.forEach(fn=>fn(true))
  }
}

type Job=()=>void
export class Frames {
  private queues=[new Map<string,Job>(),new Map<string,Job>(),new Map<string,Job>()]
  private scheduled=false
  private frame:(cb:(time:number)=>void)=>void
  private lastFrame?:number
  private intervals:number[]=[]
  private deadline(start:number){
    // Use recent fast frames so a missed refresh never increases the budget.
    const gap=start-(this.lastFrame??start)
    this.lastFrame=start
    if(gap>0&&gap<32){
      this.intervals.push(gap)
      if(this.intervals.length>12)this.intervals.shift()
    }
    const interval=Math.min(1000/60,...this.intervals)
    return start+Math.max(1,interval*.36)
  }
  private clock:()=>number
  constructor(frame:(cb:(time:number)=>void)=>void=cb=>requestAnimationFrame(cb),clock=()=>performance.now()){
    this.frame=frame
    this.clock=clock
  }
  enqueue(key:string,priority:0|1|2,job:Job){
    this.cancel(key)
    this.queues[priority].set(key,job)
    this.schedule()
  }
  cancel(key:string){for(const q of this.queues)q.delete(key)}
  clear(){for(const q of this.queues)q.clear()}
  private schedule(){
    if(this.scheduled||!this.queues.some(q=>q.size))return
    this.scheduled=true
    this.frame((start)=>{
      const deadline=this.deadline(start??this.clock())
      try{
        do{
          const q=this.queues.find(q=>q.size)
          if(!q)break
          const [key,job]=q.entries().next().value!
          q.delete(key)
          job()
        }while(this.clock()<deadline)
      }finally{
        this.scheduled=false
        this.schedule()
      }
    })
  }
}

export class Profile {
  private samples=new Map<string,number[]>()
  measure<T>(label:string,fn:()=>T):T{
    const start=performance.now()
    try{return fn()}finally{
      const times=this.samples.get(label)??[]
      times.push(performance.now()-start)
      if(times.length>256)times.shift()
      this.samples.set(label,times)
    }
  }
  reset(){this.samples.clear()}
  report(){
    return Object.fromEntries(Array.from(this.samples,([label,times])=>{
      const sorted=times.slice().sort((a,b)=>a-b)
      const percentile=(p:number)=>sorted[Math.ceil(sorted.length*p)-1]
      return [label,{samples:times.length,p50Ms:percentile(.5),p95Ms:percentile(.95)}]
    }))
  }
}
