// Reviewer notes saved with a project. They arrive from an exported review or the local workspace.
import {existsSync,mkdirSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {key,start,recordedStep,step,observe,type Graph,type Prototype} from './core.js'
import type {Note} from './feedback.js'
const file=(project:string)=>join(project,'.laguna','feedback.json')
function saved(project:string):Note[]{
  return existsSync(file(project))?JSON.parse(readFileSync(file(project),'utf8')):[]
}
function valid(value:any):Note{
  const plain=(v:unknown)=>!!v&&typeof v==='object'&&!Array.isArray(v)
  if(!plain(value)||typeof value.text!=='string'||!value.text.trim()||value.text.length>4000)
    throw Error('Each note needs 1–4000 characters of text')
  if(!Array.isArray(value.path)||value.path.length>500||value.path.some((s:any)=>!plain(s)||typeof s.action!=='string'||!s.action))
    throw Error('Each note needs the path of actions to its screen')
  return {title:String(value.title??'').slice(0,200),text:value.text.trim(),at:String(value.at??'').slice(0,40),
    path:value.path.map((s:any)=>({action:s.action,input:s.input??null}))}
}
// Accepts one note, a list or the file a reviewer copied from an export.
export function addNotes(project:string,data:any){
  const incoming:Note[]=(Array.isArray(data)?data:Array.isArray(data?.notes)?data.notes:data?.branches?[]:[data]).map(valid)
  if(incoming.length>500)throw Error('Too many notes')
  const notes=saved(project),known=new Set(notes.map(note=>key(note)))
  let added=0
  for(const note of incoming)if(!known.has(key(note))){notes.push(note);known.add(key(note));added++}
  if(notes.length>2000)throw Error('Clear old feedback before adding more')
  if(!added)return {added,total:notes.length}
  mkdirSync(join(project,'.laguna'),{recursive:true})
  writeFileSync(file(project)+'.tmp',JSON.stringify(notes,null,2)+'\n')
  renameSync(file(project)+'.tmp',file(project))
  return {added,total:notes.length}
}
export function clearNotes(project:string){
  const cleared=saved(project).length
  rmSync(file(project),{force:true})
  return {cleared}
}
// Adds the paths a reviewer explored to the saved graph. Existing checkpoints are reused.
export function mergeBranches(spec:Prototype,graph:Graph,data:any){
  const paths:Note['path'][]=Array.isArray(data?.branches)?data.branches:[]
  if(paths.length>500)throw Error('Too many branches')
  const before=graph.nodes.length,active=graph.active,skipped:string[]=[]
  let merged=0
  for(const path of paths){
    try{
      if(!Array.isArray(path)||path.length>500)throw Error('Invalid path')
      let next=step(spec,graph,{from:graph.nodes[0].id})
      for(const {action,input} of path){
        if(typeof action!=='string'||!action)throw Error('Invalid step')
        next=recordedStep(spec,next,next.active,action,input??null)
      }
      graph=next
      merged++
    }catch(e){skipped.push((e as Error).message)}
  }
  // Keep the author's selection.
  return {graph:step(spec,graph,{from:active}),merged,checkpoints:graph.nodes.length-before,skipped}
}
// Replays each note against the current model so the author sees where it applies today.
export function listNotes(project:string,spec:Prototype){
  return saved(project).map(note=>{
    try{
      let graph=start(spec,false)
      graph=step(spec,graph,{from:graph.nodes[0].id})
      for(const {action,input} of note.path)graph=recordedStep(spec,graph,graph.active,action,input)
      const now=observe(spec,graph)
      return {...note,screen:now.title,state:now.state}
    }catch(e){return {...note,stale:'This path no longer exists: '+(e as Error).message}}
  })
}
