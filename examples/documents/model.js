const day=86400000
const change=(label,patch)=>({label,run:s=>({...s,...patch})})
const model={
  name:'Margin · shared notes',
  actors:['Alice','Bob'],
  initial:{actor:'Alice',now:0,access:'private',owner:'Alice',revision:0,bridge:false,draft:null},
  title:s=>s.actor===s.owner?'Owner workspace':s.access==='shared'?
    s.draft==='conflict'?'Resolve conflict':'Editor workspace':
    s.access==='invited'?'Invitation':'No access',
  actions(s){
    if(s.actor===s.owner){
      const choices={}
      if(s.access==='private'&&s.now<=day)choices.invite=change('Invite Bob',{access:'invited',expires:s.now+day})
      if(s.access==='invited'||s.access==='shared')choices.revoke=change('Revoke access',{access:'revoked',draft:null})
      if(s.access==='shared'&&!s.draft&&s.owner==='Alice')
        choices.transfer={...change('Transfer ownership',{owner:'Bob'}),allowedActors:['Alice']}
      if(!s.revision)choices.edit=change('Edit document',{revision:1,bridge:true,draft:s.draft?'conflict':null})
      return choices
    }
    if(s.access==='invited')return {accept:change('Accept invitation',{access:'shared'})}
    if(s.access!=='shared')return {}
    if(s.draft==='conflict')return {
      discard:change('Keep remote version',{draft:null}),
      merge:change('Merge both edits',{draft:null,revision:2})
    }
    if(s.draft)return {save:change('Save changes',{draft:null,revision:2})}
    return s.revision<2?{edit:change('Edit document',{draft:'editing'})}:{}
  },
  events:s=>s.access==='shared'&&!s.revision?
    {remoteEdit:change('Edit from another device',{revision:1,bridge:true,draft:s.draft?'conflict':null})}:{},
  clock:{
    until:2*day,
    schedule:s=>s.access==='invited'?[{
      at:s.expires,label:'Invitation expires',run:s=>({...s,access:'expired'})
    }]:[]
  },
  properties:{
    'Revocation clears drafts':s=>s.access!=='revoked'||s.draft===null,
    'Expired links cannot be accepted':s=>s.access!=='expired'||!model.actions(s).accept && s.now>=s.expires,
    'A conflict can be resolved':{when:s=>s.draft==='conflict',reach:s=>s.draft===null&&s.access==='shared'},
    'Only owners can revoke':s=>s.actor===s.owner||!model.actions(s).revoke,
    'Private documents exclude editors':s=>s.actor===s.owner||s.access==='shared'||!model.actions(s).edit
  }
}
export default model
