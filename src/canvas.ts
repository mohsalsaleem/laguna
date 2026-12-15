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
  private readonly gap:number
  // The defaults space full device cards. A compact layout passes the size of a small
  // label card and tighter spacing, so the same tree takes far less room.
  constructor({width,height}:Viewport={width:352,height:720},{gap=112,head=40,space=40}={}){
    this.cardWidth=width
    this.gap=gap
    this.stride=width+gap
    this.halfCard=(height+head)/2
    this.bandHeight=height+head+space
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

  // The checkpoint closest to a point in map units. Used to keep the same checkpoint under
  // the pointer when the map changes between its full and compact layouts.
  nearest(x:number,y:number){
    if(!this.columns.length)return undefined
    const col=this.columns[Math.min(this.columns.length-1,Math.max(0,Math.round((x-this.cardWidth/2)/this.stride)))]
    const i=lower(col,p=>p.y<y)
    const a=col[i-1],b=col[i]
    return !a?b:!b?a:y-a.y<=b.y-y?a:b
  }

  // Both endpoints are monotone within a column, including crossing the
  // viewport when neither endpoint is visible. Emit only intersecting bounds.
  paths(x:number,y:number,z:number,viewport:Viewport){
    const paths:string[]=[]
    const first=Math.max(1,Math.ceil((-90-x)/z/this.stride))
    const last=Math.min(this.columns.length-1,Math.floor(((viewport.width+90-x)/z+this.gap)/this.stride))
    const near=Math.round(this.gap*38/112),far=Math.round(this.gap*74/112)
    const from=(n:Position)=>this.positions.get(n.parent!)!
    for(let d=first;d<=last;d++){
      const col=this.columns[d]
      for(let i=lower(col,n=>y+Math.max(n.y,from(n).y)*z<-90);i<col.length;i++){
        const n=col[i],p=from(n)
        if(y+Math.min(n.y,p.y)*z>viewport.height+90)break
        paths.push('M'+(p.x+this.cardWidth)+' '+p.y+' C'+(n.x-near)+' '+p.y+' '+(n.x-far)+' '+n.y+' '+n.x+' '+n.y)
      }
    }
    return paths.join(' ')
  }
}

// Zoomed out, cards are too small to read. Group them into cells of a fixed screen size and
// name each cell after its most common screen. Cell edges sit on powers of two in map units,
// so labels stay put while panning and regroup only when the zoom crosses a level.
export interface Region {key:string;col:number;row:number;count:number;title:string;others:number;
  x:number;y:number;left:number;right:number;top:number;bottom:number}
export function cellSize(pixels:number,z:number){return 2**Math.ceil(Math.log2(pixels/z))}
export function regions(positions:Iterable<Position>,title:(id:string)=>string,cellWidth:number,cellHeight:number,cardWidth:number){
  const cells=new Map<string,Region&{titles:Map<string,number>}>()
  for(const p of positions){
    const cx=p.x+cardWidth/2,col=Math.floor(cx/cellWidth),row=Math.floor(p.y/cellHeight),key=col+','+row
    let cell=cells.get(key)
    if(!cell)cells.set(key,cell={key,col,row,count:0,title:'',others:0,x:0,y:0,left:p.x,right:p.x,top:p.y,bottom:p.y,titles:new Map})
    const name=title(p.id)
    cell.titles.set(name,(cell.titles.get(name)??0)+1)
    cell.count++;cell.x+=cx;cell.y+=p.y
    cell.left=Math.min(cell.left,p.x);cell.right=Math.max(cell.right,p.x)
    cell.top=Math.min(cell.top,p.y);cell.bottom=Math.max(cell.bottom,p.y)
  }
  const list:Region[]=[]
  for(const {titles,...cell} of cells.values()){
    let best=0
    for(const [name,n] of titles)if(n>best){best=n;cell.title=name}
    cell.others=titles.size-1
    cell.x/=cell.count;cell.y/=cell.count
    list.push(cell)
  }
  return list
}
// Fits the whole map into a small box. Returns the scale and the offsets that center it.
export function overview(width:number,height:number,boxWidth:number,boxHeight:number,pad=6){
  const scale=Math.min((boxWidth-pad*2)/Math.max(1,width),(boxHeight-pad*2)/Math.max(1,height))
  return {scale,left:(boxWidth-width*scale)/2,top:(boxHeight-height*scale)/2}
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

// At overview scale each cell spans at least 176 × 64 screen pixels.
// Probe the visible cells directly, allowing for labels straddling an edge.
export function* visibleRegions(index:ReadonlyMap<string,Region>,x:number,y:number,
  width:number,height:number,cellWidthPx:number,cellHeightPx:number){
  for(let col=Math.floor((-90-x)/cellWidthPx);col<=Math.floor((width+90-x)/cellWidthPx);col++){
    for(let row=Math.floor((-30-y)/cellHeightPx);row<=Math.floor((height+30-y)/cellHeightPx);row++){
      const zone=index.get(col+','+row)
      if(zone)yield zone
    }
  }
}
