import test from 'node:test'
import assert from 'node:assert/strict'
import {violations,retention} from '../benchmarks/budgets.mjs'
import {memoryTrial} from '../benchmarks/memory.mjs'

test('memory trial compares post-collection maps and excludes forced GC from the trace',async()=>{
  let listener,done,tracing=false,mode,disposed=0
  const heaps=[100,160,110],clicks=[]
  const cdp={
    on(_,fn){listener=fn},
    once(_,fn){done=fn},
    off(){listener=null},
    async send(method){
      switch(method){
        case 'Runtime.getHeapUsage':return {usedSize:heaps.shift()}
        case 'Memory.getDOMCounters':return {nodes:42,jsEventListeners:8}
        case 'HeapProfiler.collectGarbage':
          assert.equal(mode,'#map')
          assert.equal(tracing,false)
          break
        case 'Tracing.start':tracing=true;break
        case 'Tracing.end':
          listener({value:[{ph:'X',name:'MinorGC',dur:550},{ph:'X',name:'Layout',dur:60}]})
          tracing=false
          done()
          break
        default:throw Error(method)
      }
    }
  }
  const page={locator:id=>({click(){mode=id;clicks.push(id)}}),waitForFunction(){return {dispose(){disposed++}}}}
  const result=await memoryTrial(page,cdp,()=>{})
  assert.deepEqual(clicks,['#map','#play','#map','#play','#map','#play','#map'])
  assert.equal(result.deltaBytes,10)
  assert.equal(result.reclaimedBytes,50)
  assert.deepEqual(result.events,[{kind:'MinorGC',ms:.55}])
  assert.equal(disposed,7)
  assert.equal(listener,null)
})

test('budgets flag a lost frame, invalid metrics and the published retention slope',()=>{
  const row={profile:'simple',size:100,selectMs:32,heapMiB:3,latePct:0,readyMs:40,maxGcMs:2}
  assert.deepEqual(violations(row,row),[])
  assert.equal(violations(row,{...row,selectMs:49,readyMs:NaN}).length,2)
  const stable=Array.from({length:100},()=>({heapBytes:1000000,nodes:2751,jsEventListeners:102}))
  assert.deepEqual(retention(stable),[])
  assert.equal(retention(stable.slice(0,10).map((p,i)=>({...p,nodes:p.nodes+i*234,jsEventListeners:p.jsEventListeners+i*24}))).length,2)
})
