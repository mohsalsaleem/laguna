export const css=`
.sheet{background:#f8f6f1;min-height:720px;padding:24px 21px;color:#263e36;font:14px/1.5 system-ui}
.sheet header,.sheet footer{display:flex;align-items:center;justify-content:space-between}
.sheet header{font-weight:700;letter-spacing:-.4px;font-size:19px}
.sheet header b{font-size:12px;letter-spacing:0;background:#dce9df;padding:6px 12px;border-radius:22px}
.sheet small{display:block;color:#617368;letter-spacing:1px;text-transform:uppercase;font-size:10px;font-weight:650}
.sheet h1{font:32px/1.09 Georgia;margin:10px 0 18px;letter-spacing:-1px}
.sheet article{background:#fffefa;border:1px solid #deded3;padding:22px;border-radius:12px;margin:28px 0 14px}
.sheet p{font-size:14px;color:#54665e}.sheet article p{font:17px/1.6 Georgia}
.sheet footer{padding:12px 0;border-top:1px solid #dfdfd7;margin:20px 0 10px}
.sheet button{display:block;color:#fff;background:#205c48;border:none;border-radius:9px;padding:12px;width:100%;margin:8px 0;font-weight:600}
.sheet button+button{background:#e3eae3;color:#205c48}
.sheet [data-laguna-action=revoke]{color:#903d29;background:#f5e4dc}
`
export function render({h,state:s,title,actions,button}){
  const owner=s.actor===s.owner,visible=owner||s.access==='shared'
  const messages={invited:'Bob has 24 hours from the invite to accept.',private:'Use Simulate to switch between Alice and Bob.',
    revoked:'Access for the other collaborator has been removed.',expired:'The invitation is no longer valid.',shared:'Changes are shared with the other collaborator.'}
  return h('section',{class:'sheet'},
    h('header',{},'Margin.',h('b',{},s.actor)),
    h('article',{},h('small',{},title),
      h('h1',{},visible?'A quieter city':s.access==='invited'?'Join the notebook':'Private notebook'),
      visible?h('p',{},'Notes for the Sunday walk. Start at the old station and follow the river.',
        s.bridge?' Cross the footbridge.':'',s.revision===2?' Finish at the garden.':''):
        h('p',{},messages[s.access]),
      visible&&h('small',{},'Revision '+s.revision+' · '+s.owner+' owns this note')),
    h('footer',{},h('small',{},s.access),h('small',{},'Hour '+Math.floor(s.now/3600000))),
    h('p',{},s.draft==='conflict'?'Another device saved changes. Choose which edits to keep.':
      s.draft?'Unsaved edit: Finish at the garden.':visible?messages[s.access]:'Switch perspectives with Simulate.'),
    actions.map(a=>button(a.id)))
}
