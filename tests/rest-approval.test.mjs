import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const src=fs.readFileSync(new URL('../scripts/main.js',import.meta.url),'utf8');
test('migration clears pending rest approvals only',()=>{
 const segment=src.slice(src.indexOf('const STATE_SCHEMA='),src.indexOf('function validateCatalog('));
 const migrate=new Function(segment+'return migrateState;')();
 const requests=[{id:'r',kind:'modRest',status:'pending'},{id:'c',kind:'craft',status:'pending'},{id:'g',kind:'gather',status:'pending'},{id:'a',kind:'modRest',status:'approved'},{id:'l',kind:'learning',status:'pending'}];
 const state=migrate({catalog:{recipes:[],materials:[],resources:[]},requests,actors:{a:{projects:[{id:'p'}]}}});
 assert.deepEqual(state.requests.map(q=>q.id),['c','g','a','l']);
 assert.equal(state.actors.a.projects[0].id,'p');
});
test('short and long rest synchronizes both meal and modifications without approval',async()=>{
 const segment=src.slice(src.indexOf('async function synchronizeRest('),src.indexOf('async function resetMods('));
 const calls=[];
 const sync=new Function('applyMealRest','resetMods',segment+'return synchronizeRest;')(
  async(a,as,long,spent)=>calls.push(['meal',a,as,long,spent]),async(a,as,long)=>calls.push(['mod',a,as,long]));
 await sync('actor','state',false,2);await sync('actor','state',true,Infinity);
 assert.deepEqual(calls,[['meal','actor','state',false,2],['mod','actor','state',false],['meal','actor','state',true,0],['mod','actor','state',true]]);
});
test('owner request automatically executes rest while normal approvals remain',()=>{
 assert.match(src,/case 'modRestRequest':await synchronizeRest\(a,as,d\.longRest===true,d\.spent\);break;/);
 assert.doesNotMatch(src,/addRequest\(a,'modRest'/);
 assert.match(src,/if\(op!=='modRestRequest'\)ui\.notifications\.info/);
 assert.match(src,/addRequest\(a,'craft'/);
 assert.match(src,/addRequest\(a,'gather'/);
 assert.match(src,/addRequest\(a,'learning'/);
 assert.match(src,/testUserPermission\(u,'OWNER'\)/);
 assert.match(src,/request\(a,'modRestRequest',\{longRest,spent\}\)/);
});
