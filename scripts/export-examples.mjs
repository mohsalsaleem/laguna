import {execFileSync} from 'node:child_process'
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const demos={alpine:'sample',coffee:'starter',encore:'examples/encore',library:'examples/library',pico:'examples/pico',relay:'examples/operations'}
const temp=mkdtempSync(join(tmpdir(),'laguna-site-'))
const output=join(root,'site','try')
const changed=[]
try{
  for(const [name,source] of Object.entries(demos)){
    // Never read or update a developer's .laguna history.
    const project=join(temp,name)
    mkdirSync(project)
    for(const file of ['model.js','view.js','scenarios.json']){
      copyFileSync(join(root,source,file),join(project,file))
    }
    const spec=join(root,source,'spec.json')
    if(existsSync(spec))copyFileSync(spec,join(project,'spec.json'))
    const cli=(...args)=>execFileSync(process.execPath,[join(root,'cli.js'),...args,'--project',project],
      {cwd:root,encoding:'utf8',env:{...process.env,LAGUNA_NO_SERVER:'1'},timeout:90000})
    const check=JSON.parse(cli('check'))
    if(check.view.skipped)throw Error(check.view.skipped)
    const atlas=JSON.parse(cli('atlas'))
    if(atlas.errors.length||atlas.pending)throw Error(name+' incomplete: '+JSON.stringify(atlas))
    const file=name+'.html'
    cli('export',join(temp,file),'--raw')
    const target=join(output,file)
    if(!existsSync(target)||!readFileSync(target).equals(readFileSync(join(temp,file))))changed.push(file)
    console.log(name,check.view.passed,'checked,',atlas.journeys,'journeys,',atlas.checkpoints,'checkpoints')
  }
  if(process.argv.includes('--check')){
    if(changed.length)throw Error('Run npm run export:examples to refresh '+changed.join(', '))
  }else{
    mkdirSync(output,{recursive:true})
    for(const file of changed)copyFileSync(join(temp,file),join(output,file))
    console.log('Updated',changed.length,'exports')
  }
}finally{rmSync(temp,{recursive:true,force:true})}
