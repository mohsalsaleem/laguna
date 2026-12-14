// Frozen layout and visibility loops from 393ee70 src/app.ts.
// Retain path string generation, exclude SVG and other DOM work.
export class Legacy {
  positions=new Map()
  reconcile(list){
    const positions=this.positions
    let width=this.width??0,height
    // Append-only checkpoints invalidate the branch's ancestor bands only.
    const dirty=new Set()
    for(let i=positions.size;i<list.length;i++){
      const raw=list[i],parent=raw.parent
      const left=parent?positions.get(parent).x+464:0
      positions.set(raw.id,{x:left,y:0,h:760,band:800,parent,children:[]})
      if(parent)positions.get(parent).children.push(raw.id)
      width=Math.max(width,left+352)
      for(let id=raw.id;id&&!dirty.has(id);id=positions.get(id).parent)dirty.add(id)
    }
    for(let i=list.length-1;i>=0;i--){
      const id=list[i].id
      if(!dirty.has(id))continue
      const n=positions.get(id)
      n.band=Math.max(800,n.children.reduce((sum,c)=>sum+positions.get(c).band,0))
    }
    const first=positions.get(list[0].id)
    height=first.band
    const stack=[[list[0].id,0]]
    while(stack.length){
      const [id,top]=stack.pop()
      const n=positions.get(id)
      const center=top+n.band/2
      if(!dirty.has(id)&&n.y===center)continue
      n.y=center
      let cursor=top
      for(const c of n.children){
        stack.push([c,cursor])
        cursor+=positions.get(c).band
      }
    }
    const paths=[]
    for(const n of positions.values()){
      if(!n.parent)continue
      const p=positions.get(n.parent)
      paths.push('M'+(p.x+352)+' '+p.y+' C'+(n.x-38)+' '+p.y+' '+(n.x-74)+' '+n.y+' '+n.x+' '+n.y)
    }
    this.path=paths.join(' ')
    this.width=width
    this.height=height
  }
  visible(x,y,z,viewport){
    const keep=[]
    for(const [id,pos] of this.positions){
      const left=x+pos.x*z,mid=y+pos.y*z
      if(left+352*z< -90||left>viewport.width+90||mid+380*z< -90||mid-380*z>viewport.height+90)continue
      keep.push(id)
    }
    return keep
  }
}
