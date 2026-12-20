import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const src=fs.readFileSync(new URL('../scripts/main.js',import.meta.url),'utf8');
const segment=src.slice(src.indexOf('function encodePlayerRequest('),src.indexOf('async function request('));
const F='averis-artisan-system',prefix='flags.'+F+'.';
const {encodePlayerRequest,readPlayerRequest}=new Function('F',segment+'return {encodePlayerRequest,readPlayerRequest};')(F);
const actor={getFlag:()=>null};
const wire=(nonce,op,data)=>({flags:{[F]:{requestEnvelope:encodePlayerRequest(nonce,op,data)}}});
test('repeated identical rests always include the operation and full payload',()=>{
 for(const nonce of ['one','two']){
  assert.deepEqual(readPlayerRequest(actor,wire(nonce,'modRestRequest',{longRest:false,spent:1})),{nonce,op:'modRestRequest',data:{longRest:false,spent:1}});
 }
});
test('new envelope carries no stale fields from prior request and supports flat update paths',()=>{
 const first=readPlayerRequest(actor,wire('a','start',{id:'sword',target:'weapon'}));
 const second=readPlayerRequest(actor,{[prefix+'requestEnvelope']:encodePlayerRequest('b','refresh',{})});
 assert.deepEqual(first.data,{id:'sword',target:'weapon'});assert.deepEqual(second,{nonce:'b',op:'refresh',data:{}});
});
test('legacy nonce-only update reads merged actor flag and snapshots immediately',()=>{
 const stored={nonce:'n',op:'modRestRequest',data:{longRest:true,spent:0}};
 const a={getFlag:()=>stored};
 const r=readPlayerRequest(a,{flags:{[F]:{request:{nonce:'n'}}}});
 stored.data.longRest=false;stored.op='refresh';
 assert.deepEqual(r,{nonce:'n',op:'modRestRequest',data:{longRest:true,spent:0}});
 assert.equal(readPlayerRequest(a,{[prefix+'request.nonce']:'old'}),null);
});
test('unrelated, malformed and incomplete updates cannot replay an old request',()=>{
 const a={getFlag:()=>({nonce:'old',op:'start',data:{id:'sword'}})};
 for(const c of [{system:{hp:1}},{flags:{[F]:{view:{}}}},{flags:{[F]:{request:{data:{id:'x'}}}}},{[prefix+'requestEnvelope']:'bad JSON'},{[prefix+'requestEnvelope']:'{"nonce":"n"}'},{[prefix+'requestEnvelope']:'{"nonce":"n","op":"refresh","data":[]}'},wire('','refresh',{})])assert.equal(readPlayerRequest(a,c),null);
});
test('transport integrated with permission and duplicate checks; rest still bypasses approvals',()=>{
 assert.match(src,/setFlag\(F,'requestEnvelope',encodePlayerRequest\(uid\(\),op,data\)\)/);
 assert.match(src,/testUserPermission\(u,'OWNER'\)\)return;const r=readPlayerRequest\(a,changes\);if\(!r\)return;serialize/);
 assert.match(src,/as\.processed\.includes\(r\.nonce\)/);
 assert.match(src,/await action\(a,r\.op,r\.data\|\|\{\}\)/);
 assert.match(src,/case 'modRestRequest':await synchronizeRest/);
 assert.doesNotMatch(src,/addRequest\(a,'modRest'/);
 assert.match(src,/addRequest\(a,'craft'/);
});
