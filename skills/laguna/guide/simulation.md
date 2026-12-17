# Actors, events and time

Try `laguna init notes --template documents` for the complete example. Declare simulation
features in model.js. Names in spec.json alone only describe the product.

    actors:['Alice','Bob'],
    initial:{actor:'Alice',now:0,invited:false,expired:false},
    actions:s=>s.now<60000&&!s.invited?{
      invite:{label:'Invite',allowedActors:['Alice'],run:s=>({...s,invited:true})}
    }:{},
    events:s=>s.invited?{
      bounced:{label:'Email bounced',run:s=>({...s,invited:false})}
    }:{},
    clock:{until:120000,schedule:s=>s.invited&&!s.expired?[{
      at:60000,label:'Expire',run:s=>({...s,expired:true,invited:false})
    }]:[]}

Use state.actor to render each perspective and to enforce changing ownership in actions(s).
Use allowedActors for fixed permissions. Actor switches preserve shared data. Never change
actor or now yourself. Every reviewer can switch perspectives and inspect state. Use fake data.

Scenarios and agent plans accept the following steps:

    {"actor":"Alice","action":"invite"}
    {"actor":"Bob","expectUnavailable":["invite"]}
    {"advance":"30s"}
    {"event":"bounced","expect":{"invited":false}}

External events use the action contract. Return only events possible right now. Use
Simulate to try them in the workspace. An advance accepts positive integer milliseconds or
an integer followed by ms, s, m, h or d. Use a finite until in milliseconds. Timers must
be strictly in the future, at or before until. Simultaneous timers run in array order.
Exploration jumps to deadlines and the horizon. Add scenarios for relevant times in between.
Verify with check --strict and atlas 500. Test both sides of a permission change, concurrent
edits in different orders and cancellation before a deadline.

## Transitions

Use transitions alongside or instead of actions. Keys are stable IDs.

    transitions:{
      save:{on:'action',when:s=>s.draft,run:s=>({...s,draft:false,waiting:true})},
      sync:{on:'entry',when:s=>!!s.waiting,outcomes:{
        ok:s=>({...s,waiting:false}),
        offline:s=>({...s,waiting:false,draft:true})
      }}
    }

Entry fires initially or when its guard becomes true. Use condition to repeat while true,
event for external input or time with at for an absolute clock deadline. Keep automatic
guards exclusive. Inspect each child and its trigger. Scenarios and agents choose a result
with {"outcome":"offline"}. Atlas explores every named result within budget.
