// Runs in a browser. Reads which React component drew each element.
// This is the only file that touches React's private tree. Keep it free of imports.
export interface Owner {name:string;registered:boolean;props:Record<string,unknown>;fiber:any}
export interface Tree {owners:Map<Element,Owner[]>;fibers:Map<Element,any>;production:boolean;names:Set<string>}
export function componentTree(document:Document):Tree|undefined{
  const roots:any[]=[]
  for(const node of [document,...Array.from(document.querySelectorAll('*'))]){
    const key=Object.keys(node).find(k=>k.startsWith('__reactContainer$'))
    // The container keeps the first tree. Its root always points at the current one.
    const current=key&&(node as any)[key]?.stateNode?.current
    if(current?.child)roots.push(current)
  }
  if(!roots.length)return
  const registered=Object.entries((globalThis as any)[Symbol.for('laguna.components')]??{})
  const nameOf=(type:any):string=>!type?'':typeof type==='function'?type.displayName||type.name:
    typeof type==='object'?type.displayName||nameOf(type.render??type.type):''
  const tree:Tree={owners:new Map(),fibers:new Map(),production:!('_debugOwner' in roots[0]),names:new Set(registered.map(([name])=>name))}
  // A component owns the outermost elements it draws, through any wrappers.
  const pending=roots.map(root=>({fiber:root.child,owners:[] as Owner[]}))
  while(pending.length){
    const {fiber,owners:above}=pending.pop()!
    if(!fiber)continue
    pending.push({fiber:fiber.sibling,owners:above})
    // Server Components leave no fiber. Development builds note their names on what they returned.
    const server=(Array.isArray(fiber._debugInfo)?fiber._debugInfo:[]).filter((info:any)=>typeof info?.name==='string'&&info.env)
      .map((info:any):Owner=>({name:info.name,registered:false,props:info.props??{},fiber:{_debugStack:info.debugStack}}))
    for(const {name} of server)tree.names.add(name)
    const owners=[...above,...server]
    if(typeof fiber.type==='string'&&fiber.stateNode instanceof Element){
      tree.owners.set(fiber.stateNode,owners)
      tree.fibers.set(fiber.stateNode,fiber)
      pending.push({fiber:fiber.child,owners:[]})
      continue
    }
    const known=registered.find(([,component])=>component===fiber.elementType||component===fiber.type)
    const name=known?known[0]:typeof fiber.type==='string'?'':nameOf(fiber.elementType)||nameOf(fiber.type)
    if(name)tree.names.add(name)
    pending.push({fiber:fiber.child,owners:name?[...owners,{name,registered:!!known,props:fiber.memoizedProps??{},fiber}]:owners})
  }
  return tree
}
// Where the JSX for this fiber was written. Development builds only.
export function writtenAt(fiber:any,exact=false):string|undefined{
  const source=fiber?._debugSource
  if(source)return source.fileName+':'+source.lineNumber
  // The first frame is React's own element factory.
  return String(fiber?._debugStack?.stack??'').split('\n').filter(line=>/^\s*at /.test(line)).slice(1)
    .find(line=>exact||!line.includes('/node_modules/'))?.match(/([a-z-]+:\/\/.*:\d+:\d+)\)?$/)?.[1]
}
