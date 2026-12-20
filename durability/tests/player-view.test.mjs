import {test} from 'node:test';import assert from 'node:assert/strict';import {normalize} from '../scripts/rules.mjs';import {canReadDurability,trackedView,decorateInventory} from '../scripts/player-view.mjs';
const getState=i=>normalize(i.d);
test('only tracked gear displayed, including Intact and Broken',()=>{assert.equal(trackedView({type:'weapon'},getState),null);assert.equal(trackedView({type:'loot',d:{enabled:true}},getState),null);const v=trackedView({type:'weapon',d:{enabled:true,max:5,current:2,level:3}},getState);assert.deepEqual(v,{level:3,label:'Battleworn',current:2,max:5,penalty:'−3 to Attack and Damage Rolls.'});assert.equal(trackedView({type:'weapon',d:{enabled:true,level:4,current:0}},getState).label,'Broken');assert.equal(trackedView({type:'weapon',d:{enabled:true}},getState).label,'Intact');});
test('player may read own items but not other actors',()=>{const player={isGM:false};const owner={documentName:'Actor',testUserPermission:(u,l)=>u===player&&l==='OWNER'};const other={documentName:'Actor',testUserPermission:()=>false};assert.equal(canReadDurability(owner,player),true);assert.equal(canReadDurability({documentName:'Item',actor:owner},player),true);assert.equal(canReadDurability({documentName:'Item',actor:other},player),false);assert.equal(canReadDurability(other,{isGM:true}),true);});
test('inventory badges reflect damage and repair without duplicate or untracked badges',()=>{
 const nodes=[];const makeRow=id=>{const name={querySelector:()=>nodes.find(n=>n.row===id),append:n=>{n.row=id;nodes.push(n);}};return {dataset:{itemId:id},closest:()=>null,querySelector:()=>name};};
 const rows=['a','b'].map(makeRow),root={ownerDocument:{createElement:()=>({dataset:{},setAttribute(){},remove(){nodes.splice(nodes.indexOf(this),1);}})},querySelectorAll:s=>s==='[data-item-id]'?rows:[...nodes]};
 const a={type:'weapon',d:{enabled:true,current:1,level:2}},b={type:'weapon',d:{enabled:false}};const actor={items:new Map([['a',a],['b',b]])};
 decorateInventory(root,actor,getState);assert.equal(nodes.length,1);assert.match(nodes[0].textContent,/1\/3 · Worn Down/);
 a.d={enabled:true,current:3,level:0};decorateInventory(root,actor,getState);assert.equal(nodes.length,1);assert.match(nodes[0].textContent,/3\/3 · Intact/);
 a.d.enabled=false;decorateInventory(root,actor,getState);assert.equal(nodes.length,0);
});
