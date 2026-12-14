import test from 'node:test'
import assert from 'node:assert/strict'
import {memoryTrial} from '../benchmarks/memory.mjs'

test('memory trial compares post-collection maps and excludes forced GC from the trace',async()=>{
  let listener,done,tracing=false,mode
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
  const page={locator:id=>({click(){mode=id;clicks.push(id)}}),waitForFunction(){}}
  const result=await memoryTrial(page,cdp,()=>{})
  assert.deepEqual(clicks,['#map','#play','#map','#play','#map','#play','#map'])
  assert.equal(result.deltaBytes,10)
  assert.equal(result.reclaimedBytes,50)
  assert.deepEqual(result.events,[{kind:'MinorGC',ms:.55}])
  assert.equal(listener,null)
})
