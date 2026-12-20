import test from 'node:test';
import assert from 'node:assert/strict';
import {state,formCommandId} from '../public/js/shared.js';

test('lost-response retry on the same form retains its command identity',()=>{
  state.session={user:{id:'owner-a'}};
  const form={},payload={name:'Hall',capacity:120};
  const first=formCommandId(form,'catalog.save',payload);
  assert.equal(formCommandId(form,'catalog.save',{...payload}),first);
});
test('changed data, record version, actor or form cannot reuse another command',()=>{
  state.session={user:{id:'owner-a'}};
  const form={},data={name:'Hall'},row={id:'record-a',row_version:1};
  const first=formCommandId(form,'catalog.save',data,row);
  const changed=formCommandId(form,'catalog.save',{name:'Corrected'},row);
  assert.notEqual(changed,first);
  const newer=formCommandId(form,'catalog.save',{name:'Corrected'},{...row,row_version:2});
  assert.notEqual(newer,changed);
  state.session={user:{id:'owner-b'}};
  const otherActor=formCommandId(form,'catalog.save',{name:'Corrected'},{...row,row_version:2});
  assert.notEqual(otherActor,newer);
  assert.notEqual(formCommandId({},'catalog.save',{name:'Corrected'},{...row,row_version:2}),otherActor);
});
