// Lets laguna react recognize a component by identity, so minified builds work too.
export function register(components:Record<string,unknown>){
  const key=Symbol.for('laguna.components'),store=globalThis as unknown as Record<symbol,Record<string,unknown>>
  for(const [name,component] of Object.entries(components))
    if(!component||typeof component!=='function'&&typeof component!=='object')throw Error('Expected a React component for '+name)
  store[key]={...store[key],...components}
}
