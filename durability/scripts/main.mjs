import {LEVELS, normalize, lose, mend, penalty, naturalD20, kindOf, fullRepair, equipmentAC, applyWeaponPenalty, criticalHit, defenseItems} from './rules.mjs';
import {decorateInventory,decorateItemSheet,canReadDurability} from './player-view.mjs';
import {PlayerDurabilityWindow} from './player-window-0.4.1.mjs';
import {MOD,LEGACY,readFlag,oldDefault,importSettings} from './storage.mjs';
export function registerDurability(){
const fromUuid=(...args)=>(foundry.utils.fromUuid??globalThis.fromUuid)(...args);
const chatDocument=()=>globalThis.CONFIG?.ChatMessage?.documentClass??foundry.documents?.ChatMessage??globalThis.ChatMessage;
const FLAG='durability', EFFECT='acPenalty';
// D&D5e 6.1.2 uses postRollAttack(rolls, {subject: activity}) and transfer-effect suppression on unequipped equipment.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dialog=()=>foundry.applications.api.DialogV2;
const gm=()=>game.user.isGM;
const queues=new Map(), actorQueues=new Map();
const processed=new Set();
function claim(key){if(!key||processed.has(key))return false;processed.add(key);while(processed.size>2048)processed.delete(processed.values().next().value);return true;}
function activeGM(){return game.users?.activeGM??Array.from(game.users??[]).filter(u=>u.isGM&&u.active).sort((a,b)=>a.id.localeCompare(b.id))[0];}
function designated(userId){const g=activeGM();return g?g.id===game.user.id:userId===game.user.id;}
const state=item=>normalize(readFlag(item,FLAG),game.settings.get(MOD,'defaultMax'));
const rarity=item=>item.system?.rarity??Array.from(item.system?.rarities??[])[0]??'';
const fail=e=>{console.error(MOD,e);ui.notifications.error(`Averis Durability: ${e.message??e}`);};
function enqueue(item,fn){const key=item.uuid;const task=(queues.get(key)??Promise.resolve()).catch(()=>{}).then(fn);queues.set(key,task);task.finally(()=>{if(queues.get(key)===task)queues.delete(key);}).catch(()=>{});return task;}
// One module-owned effect on the actor avoids item attunement suppression and double stacking.
function actorOf(item){return item.actor??(item.parent?.documentName==='Actor'?item.parent:null);}
const ownedAC=e=>readFlag(e,EFFECT)===true && !e.flags?.[MOD]?.powerStamp;
async function syncActorAC(actor){
  if(!actor?.isOwner||!actor.system?.attributes?.ac)return;
  const key=actor.uuid;
  const task=(actorQueues.get(key)??Promise.resolve()).catch(()=>{}).then(async()=>{
    // Clean up earlier versions' item-owned transfer effects, never external effects.
    for(const item of Array.from(actor.items??[])){
      const old=Array.from(item.effects??[]).filter(ownedAC);
      if(old.length)await item.deleteEmbeddedDocuments('ActiveEffect',old.map(e=>e.id));
    }
    const total=equipmentAC(actor.items,state);
    const effects=Array.from(actor.effects??[]).filter(ownedAC);
    if(!total){if(effects.length)await actor.deleteEmbeddedDocuments('ActiveEffect',effects.map(e=>e.id));return;}
    // Test the persisted override. Prepared values can contain this very penalty.
    const ac=actor.system.attributes.ac;
    const source=actor._source?.system?.attributes?.ac??ac;
    const field=Number.isFinite(source.override)?'system.attributes.ac.override':
      (ac.calc==='flat'?'system.attributes.ac.flat':'system.attributes.ac.bonus');
    const data={name:'Durability: Armor & Shield AC',img:'icons/svg/shield.svg',transfer:false,disabled:false,changes:[{key:field,type:'add',value:String(total),priority:20}],flags:{[MOD]:{[EFFECT]:true}}};
    if(effects[0]){const e=effects[0],change=e.changes?.[0];if(e.disabled||e.transfer||e.changes?.length!==1||change?.key!==field||Number(change?.value)!==total||change?.type!=='add'||e.flags?.[MOD]?.[EFFECT]!==true||change?.priority!==20)await e.update(data);}
    else await actor.createEmbeddedDocuments('ActiveEffect',[data]);
    if(effects.length>1)await actor.deleteEmbeddedDocuments('ActiveEffect',effects.slice(1).map(e=>e.id));
  });
  actorQueues.set(key,task);try{await task;}finally{if(actorQueues.get(key)===task)actorQueues.delete(key);}
}
async function syncAC(item){
  const actor=actorOf(item);
  if(actor)return syncActorAC(actor);
  const old=Array.from(item.effects??[]).filter(ownedAC);
  if(old.length)await item.deleteEmbeddedDocuments('ActiveEffect',old.map(e=>e.id));
}
async function gmRepair(item){
  if(!gm()||!item?.isOwner||!kindOf(item))return;
  return enqueue(item,async()=>{const old=state(item);if(!old.enabled)return ui.notifications.warn('Enable tracking first.');return persist(item,fullRepair(old),'GM instant full repair');});
}
async function repairAll(actor){
  if(!gm()||!actor?.isOwner)return;
  let count=0;
  for(const item of Array.from(actor.items??[]).filter(kindOf)){
    const s=state(item);if(!s.enabled||(!s.level&&s.current===s.max))continue;
    await gmRepair(item);count++;
  }
  await syncActorAC(actor);ui.notifications.info('GM repaired '+count+' equipment item(s).');
}
async function persist(item,next,reason,{automatic=false}={}){
  if(!kindOf(item)||!item.isOwner||(!gm()&&!automatic))throw Error('GM permission required.');
  const owner=actorOf(item);
  if(owner&&owner.items.get(item.id)!==item)throw Error('Equipment was removed or replaced. Reopen its sheet.');
  const s=normalize(next);await item.setFlag(MOD,FLAG,s);
  try{await syncAC(item);}catch(e){ui.notifications.warn('Durability saved, but AC synchronization failed. Use Resync Effects from the Actor Durability window.');console.error(MOD,e);}
  if(reason){const line=`${item.name}: ${LEVELS[s.level]} (${s.current}/${s.max}) — ${reason}`;ui.notifications.info(line);if(game.settings.get(MOD,'chatLog'))try{await chatDocument().create({content:`<div class="ads-chat"><strong>Averis Durability</strong><p>${esc(line)}</p><p>${esc(penalty(kindOf(item),s.level))}</p></div>`,speaker:chatDocument().getSpeaker({actor:item.actor})});}catch(e){console.warn(MOD,e);}}
  return s;
}
async function damage(item,reason='Manual damage',automatic=false){return enqueue(item,async()=>{
  const s=state(item);if(!s.enabled)return ui.notifications.warn('Enable Durability on this item first.');
  if(s.level===4)return ui.notifications.warn('This item is already Broken.');
  const next=lose(s,kindOf(item));await persist(item,next,reason,{automatic});
  if(next.level===3&&next.current===0)ui.notifications.warn(`${item.name}: Battleworn and depleted. GM decides if it breaks.`);
  return next;
});}
const option=(v,label,selected)=>`<option value="${esc(v)}"${selected?' selected':''}>${esc(label)}</option>`;
async function openItem(item){
  if(!kindOf(item)||!canReadDurability(item,game.user))return;
  const s=state(item),kind=kindOf(item),locked=!gm();
  if(locked&&!s.enabled)return ui.notifications.info('Durability is not tracked for this item.');
  const summary=`<div class="ads-panel"><p><strong>${esc(item.name)}</strong> · ${esc(kind)} · ${esc(rarity(item)||'No rarity')}</p><p class="ads-stage">${s.enabled?`${LEVELS[s.level]} · ${s.current}/${s.max} Durability`:'Not tracked'}</p><progress value="${s.current}" max="${s.max}"></progress><p>${esc(penalty(kind,s.level))}</p>`;
  if(locked)return PlayerDurabilityWindow.open(item);
  const content=summary+`<div class="form-group"><label>Enable tracking</label><input name="enabled" type="checkbox" ${s.enabled?'checked':''}></div><div class="form-group"><label>Maximum Durability</label><input name="max" type="number" min="3" max="100" value="${s.max}"></div><div class="form-group"><label>Current Durability</label><input name="current" type="number" min="0" max="100" value="${s.current}"></div><div class="form-group"><label>Damage Level</label><select name="level">${LEVELS.map((n,i)=>option(i,n,i===s.level)).join('')}</select></div><p class="hint">Save enables or changes tracking. GM Full Repair restores maximum Durability and Intact immediately, without requirements. Repair (Rules) retains the normal campaign procedure.</p></div>`;
  const action=await dialog().wait({window:{title:'Averis Durability System'},content,rejectClose:false,buttons:[
    {action:'save',label:'Save',default:true,callback:(_e,b)=>({action:'save',enabled:b.form.elements.enabled.checked,max:b.form.elements.max.value,current:b.form.elements.current.value,level:b.form.elements.level.value})},
    {action:'damage',label:kind==='weapon'?'Natural 1':'Critical Hit'}, {action:'gm-repair',label:'GM Full Repair'}, {action:'mend',label:'Mending'}, {action:'repair',label:'Repair (Rules)'}, {action:'close',label:'Close'}]});
  if(!action||action==='close')return;
  if(action.action==='save'){await enqueue(item,()=>{
    if(JSON.stringify(state(item))!==JSON.stringify(s))throw Error('Equipment changed while this dialog was open. Reopen to review it.');
    return persist(item,action,'GM configuration');
  });}
  else if(action==='damage')await damage(item,kind==='weapon'?'Natural 1':'Critical Hit');
  else if(action==='mend'){await enqueue(item,async()=>{const n=mend(state(item),rarity(item));if(!n)return ui.notifications.warn('Mending restores 1 Durability only on a Common, Intact item with missing Durability.');await persist(item,n,'Mending');});}
  else if(action==='gm-repair')await gmRepair(item);
  else if(action==='repair')await repair(item);
}
async function repair(item){
  if(!gm())return;
  const s=state(item);if(!s.enabled)return ui.notifications.warn('Enable tracking first.');
  const content=`<div class="ads-panel"><p>Choose the result of the repair. The GM adjudicates the repair amount and consumes materials/payment outside this module.</p><div class="form-group"><label>Method</label><select name="method"><option value="kit">Matching-rarity Repair Kit</option><option value="smith">Blacksmith / Armorsmith (1 day)</option></select></div><div class="form-group"><label>Kit rarity (if used)</label><select name="rarity">${['common','uncommon','rare','veryRare','legendary','artifact'].map(r=>option(r,r,r.toLowerCase()===rarity(item).toLowerCase())).join('')}</select></div><div class="form-group"><label>Resulting Damage Level</label><select name="level">${LEVELS.slice(0,s.level+1).map((n,i)=>option(i,n,i===s.level)).join('')}</select></div><div class="form-group"><label>Resulting Durability</label><input name="current" type="number" min="0" max="${s.max}" value="${s.max}"></div><div class="form-group"><label>Repair requirements met</label><input name="confirmed" type="checkbox"></div></div>`;
  const v=await dialog().input({window:{title:'Repair equipment'},content,rejectClose:false,ok:{label:'Apply repair',callback:(_e,b)=>({method:b.form.elements.method.value,rarity:b.form.elements.rarity.value,level:Number(b.form.elements.level.value),current:Number(b.form.elements.current.value),confirmed:b.form.elements.confirmed.checked})}});
  if(!v)return;if(!v.confirmed)return ui.notifications.warn('Confirm the kit or completed 1-day repair first.');
  if(v.method==='kit'&&(!rarity(item)||v.rarity.toLowerCase()!==rarity(item).toLowerCase()))return ui.notifications.warn('Repair Kit rarity must match the item.');
  await enqueue(item,async()=>{const old=state(item);if(JSON.stringify(old)!==JSON.stringify(s))throw Error('Equipment changed. Reopen to review it.');const next=normalize({...old,current:v.current,level:v.level});if(next.level>old.level||(next.level===old.level&&next.current<old.current))return ui.notifications.warn('Repair cannot worsen equipment.');await persist(item,next,v.method==='kit'?'Matching-rarity Repair Kit':'Completed 1-day smith repair');});
}
async function openActor(actor){
  if(!canReadDurability(actor,game.user))return;
  if(!gm())return PlayerDurabilityWindow.open(actor);
  const items=Array.from(actor.items??[]).filter(i=>kindOf(i));
  if(!items.length)return ui.notifications.info(gm()?'No supported equipment on this actor.':'No tracked equipment on this character.');
  const content=`<div class="ads-panel"><p>Choose a weapon, armor or shield to view or manage its durability.</p><div class="ads-list">${items.map(i=>{const s=state(i);return `<p><strong>${esc(i.name)}</strong> — ${s.enabled?`${LEVELS[s.level]} · ${s.current}/${s.max} Durability · ${esc(penalty(kindOf(i),s.level))}`:'Not tracked'}</p>`;}).join('')}</div><div class="form-group"><label>Equipment</label><select name="itemId">${items.map(i=>option(i.id,i.name,false)).join('')}</select></div></div>`;
  const buttons=[{action:'open',label:'Open equipment',default:true,callback:(_e,b)=>({action:'open',id:b.form.elements.itemId.value})}];
  if(gm())buttons.push({action:'repair-selected',label:'GM Repair Selected',callback:(_e,b)=>({action:'repair-selected',id:b.form.elements.itemId.value})},{action:'repair-all',label:'GM Repair All'},{action:'resync',label:'Resync Effects'});
  buttons.push({action:'close',label:'Close'});
  const result=await dialog().wait({window:{title:`Durability — ${actor.name}`},content,rejectClose:false,buttons});
  if(result?.action==='open')await openItem(actor.items.get(result.id));
  else if(gm()&&result?.action==='repair-selected'){await gmRepair(actor.items.get(result.id));await openActor(actor);}
  else if(gm()&&result==='repair-all'){await repairAll(actor);await openActor(actor);}
  else if(gm()&&result==='resync'){await syncActorAC(actor);ui.notifications.info('Durability effects synchronized.');await openActor(actor);}
}
// Native sheet header buttons, not attack or activity dialogs.
function headerButton(app,document,kind,fn){
  const root=app.element?.querySelector?app.element:app.element?.[0];if(!root?.querySelector||!canReadDurability(document,game.user))return;
  if(!gm()&&kind==='item'&&!state(document).enabled)return;
  const header=root.querySelector('.window-header');if(!header||header.querySelector('.ads-header-button'))return;
  const b=globalThis.document.createElement('button');b.type='button';b.className='header-control icon fa-solid fa-shield-halved ads-header-button';b.title=gm()?'Averis Durability Manager':'View Tracked Durability';b.setAttribute('aria-label',b.title);
  b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();Promise.resolve(fn(document)).catch(fail);});
  const close=header.querySelector('[data-action="close"]');if(close?.parentElement===header)header.insertBefore(b,close);else header.append(b);
}
function setup(){
  game.settings.register(MOD,'defaultMax',{name:'Default Durability',hint:'Minimum 3. Override per equipment item to reflect quality.',scope:'world',config:true,type:Number,range:{min:3,max:100,step:1},default:oldDefault('defaultMax',3)});
  game.settings.register(MOD,'autoWeapon',{name:'Automatic weapon Natural 1',hint:'Tracked weapons lose 1 Durability on an actual selected d20 result of 1. Disable if another automation tracks this.',scope:'world',config:true,type:Boolean,default:oldDefault('autoWeapon',true)});
  game.settings.register(MOD,'autoDefense',{name:'Automatic armor and shield critical damage',hint:'Native single-target critical hits and confirmed Midi-QOL hit targets. Only tracked equipped gear is affected.',scope:'world',config:true,type:Boolean,default:oldDefault('autoDefense',true)});
  game.settings.register(MOD,'automationVersion',{scope:'world',config:false,type:Number,default:0});
  game.settings.register(MOD,'chatLog',{name:'Show changes in chat',scope:'world',config:true,type:Boolean,default:oldDefault('chatLog',true)});
  (game.modules.get(MOD).api??={}).durability={openItem,openActor,getState:state,kindOf,levels:LEVELS,penalty,
    isBroken:item=>!!kindOf(item)&&state(item).enabled&&state(item).level===4,damage:(item)=>gm()?damage(item):Promise.reject(Error('GM only')),repair:gmRepair,repairAll,resync:(actor)=>gm()?syncActorAC(actor):Promise.reject(Error('GM only'))};
}
setup();
// Read-only visibility on native D&D5e and compatible third-party sheets.
const visibleSheets=new Map();
function sheetRoot(app,html){return app.element?.querySelector?app.element:app.element?.[0]??(html?.querySelector?html:html?.[0]);}
function paintSheet(app,doc,kind,html){
  const root=sheetRoot(app,html);if(!root?.querySelector)return;
  if(!canReadDurability(doc,game.user)){
    root.querySelectorAll('.ads-inventory-status,.ads-item-status,.ads-header-button').forEach(el=>el.remove());return;
  }
  visibleSheets.set(app,{doc,kind});
  if(kind==='actor'){
    headerButton(app,doc,kind,openActor);
    decorateInventory(root,doc,state);
  }else if(kindOf(doc)){
    if(!gm()&&!state(doc).enabled)root.querySelector('.ads-header-button')?.remove();
    else headerButton(app,doc,kind,openItem);
    decorateItemSheet(root,doc,state);
  }
}
function actorRender(app,html){const doc=app.document??app.actor;if(doc?.documentName==='Actor')paintSheet(app,doc,'actor',html);}
function itemRender(app,html){const doc=app.document??app.item;if(doc?.documentName==='Item')paintSheet(app,doc,'item',html);}
for(const hook of ['renderActorSheetV2','renderActorSheet','renderTidy5eCharacterSheet','renderTidy5eNPCSheet'])Hooks.on(hook,actorRender);
for(const hook of ['renderItemSheetV2','renderItemSheet','renderTidy5eItemSheet'])Hooks.on(hook,itemRender);
Hooks.on('renderApplicationV2',(app,html)=>{
  const root=sheetRoot(app,html);if(!root?.querySelector)return;
  const doc=app.document??app.actor??app.item;
  if(doc?.documentName==='Actor'&&(root.matches?.('.actor.sheet,.dnd5e2.sheet.actor')||root.querySelector('.inventory-element,[data-tab="inventory"],[data-item-id]')))actorRender(app,html);
  else if(doc?.documentName==='Item'&&(root.matches?.('.item.sheet,.dnd5e2.sheet.item')||app.constructor?.name?.includes('ItemSheet')))itemRender(app,html);
});
function forgetSheet(app){visibleSheets.delete(app);}
for(const hook of ['closeApplicationV2','closeApplication','closeActorSheet','closeItemSheet'])Hooks.on(hook,forgetSheet);
function refreshVisibility(item){
  PlayerDurabilityWindow.refresh(item);
  const actor=actorOf(item);
  for(const [app,entry] of visibleSheets){
    const root=sheetRoot(app);if(!root?.isConnected){visibleSheets.delete(app);continue;}
    if(entry.doc.uuid===item.uuid||(actor&&entry.doc.uuid===actor.uuid))paintSheet(app,entry.doc,entry.kind);
  }
}
for(const hook of ['updateItem','createItem','deleteItem'])Hooks.on(hook,item=>refreshVisibility(item));
// A single owner handles each document mutation; hooks do not modify unrelated effects.
function shouldSync(userId,actor){return actor?.isOwner&&designated(userId);}
// A sheet restore may replace every Item followed by every ActiveEffect.
// Wait for a burst of document updates to settle and then read current documents.
const pendingAC=new Map();
function scheduleAC(actor){
  const key=actor.uuid;
  clearTimeout(pendingAC.get(key));
  pendingAC.set(key,setTimeout(()=>{
    pendingAC.delete(key);
    if(actor.isOwner&&(!activeGM()||activeGM().id===game.user.id))syncActorAC(actor).catch(fail);
  },100));
}
function changed(data,key){
  return foundry.utils.getProperty(data,key)!==undefined||Object.keys(data).some(k=>k===key||k.startsWith(key+'.'));
}
Hooks.on('updateItem',(item,changes,_options,userId)=>{
  const actor=actorOf(item);if(!shouldSync(userId,actor)||(item.type!=='equipment'&&!Object.hasOwn(changes,'type')))return;
  const keys=['type','system.equipped','system.type.value','system.armor.type',...[MOD,LEGACY].flatMap(id=>['flags.'+id+'.'+FLAG,'flags.'+id+'.-='+FLAG])];
  if(keys.some(key=>changed(changes,key)))scheduleAC(actor);
});
for(const event of ['createItem','deleteItem'])Hooks.on(event,(item,_options,userId)=>{
  const actor=actorOf(item);
  if(shouldSync(userId,actor)&&['armor','shield'].includes(kindOf(item)))scheduleAC(actor);
});
Hooks.on('createActiveEffect',(effect,_options,userId)=>{
  const actor=effect.parent;
  if(actor?.documentName==='Actor'&&shouldSync(userId,actor)&&ownedAC(effect))scheduleAC(actor);
});
Hooks.on('updateActor',(actor,changes,_options,userId)=>{
  if(shouldSync(userId,actor)&&['calc','calcs','override','flat','-=override'].some(k=>changed(changes,'system.attributes.ac.'+k)))scheduleAC(actor);
});
function actualWeapon(subject){const item=subject?.item??(subject?.documentName==='Item'?subject:null);return item?.actor?.items?.get(item.id)??item;}
function weaponRollState(process){const item=actualWeapon(process?.subject);return kindOf(item)==='weapon'?state(item):null;}
function modifyRoll(process,roll,index,type,knownState=null){
  const s=knownState??weaponRollState(process);if(!s?.enabled||!s.level||s.level===4)return;
  const base=process.rolls?.findIndex(r=>r.base===true)??-1;
  applyWeaponPenalty(roll,s.level,type,type==='attack'||index===(base<0?0:base));
}
for(const [type,hook] of [['attack','Attack'],['damage','Damage']]){
  Hooks.on('dnd5e.preRoll'+hook,(process,dialog)=>{
    const s=weaponRollState(process);if(!s?.enabled)return;
    if(s.level===4){ui.notifications.warn('Broken weapon: roll blocked.');return false;}
    if(!s.level)return;
    // The damage configuration already contains its parts before the dialog is built.
    if(type==='damage')process.rolls?.forEach((roll,index)=>modifyRoll(process,roll,index,type,s));
    // Attack parts are added by the system's buildConfig callback. Wrap it without changing its return.
    if(type==='attack'&&dialog?.options&&typeof dialog.options.buildConfig==='function'){
      const original=dialog.options.buildConfig;
      dialog.options.buildConfig=function(p,r,form,index){const result=original.call(this,p,r,form,index);modifyRoll(p,r,index,type,s);return result;};
    }
  });
  Hooks.on('dnd5e.postBuild'+hook+'RollConfig',(process,roll,index)=>modifyRoll(process,roll,index,type));
}
// Track this roll through D&D5e 6.1.2's configure, evaluate and message stages.
const configured=new WeakMap();
Hooks.on('dnd5e.preRollAttack',(process,_dialog,message)=>{
  if(!message)return;
  const item=actualWeapon(process.subject);
  const targets=Array.from(game.user.targets??[]).map(t=>t.document??t).filter(t=>t?.uuid&&t.actor)
    .map(t=>({uuid:t.uuid,ac:Number(t.actor.system?.attributes?.ac?.value)}));
  message.data??={};
  foundry.utils.setProperty(message.data,'flags.'+MOD+'.attack',{event:foundry.utils.randomID(),itemUuid:item?.uuid??null,targets});
});
Hooks.on('dnd5e.postAttackRollConfiguration',(rolls,config,_dialog,message)=>{
  if(config?.evaluate===false||!message)return;
  for(const roll of rolls??[])configured.set(roll,message);
});
async function recordWeapon(item,roll,key){
  if(!item?.isOwner||kindOf(item)!=='weapon'||!state(item).enabled||naturalD20(roll)!==1||!game.settings.get(MOD,'autoWeapon'))return;
  if(claim('weapon:'+key))await damage(item,'Automatic Natural 1',true);
}
async function recordDefense(actor,key){
  if(!gm()||!actor?.isOwner||!game.settings.get(MOD,'autoDefense'))return;
  if(!claim('defense:'+key+':'+actor.uuid))return;
  for(const item of defenseItems(actor.items,state))await damage(item,'Automatic received critical hit',true);
}
function authorized(message,userId,actor){
  const sender=game.users.get(userId);
  if(!sender||!actor)return false;
  if(sender.isGM)return true;
  return (message.author?.id??message.author)===sender.id&&message.speaker?.actor===actor.id&&actor.testUserPermission(sender,'OWNER');
}
async function nativeAttack(message,userId){
  if(!designated(userId))return;
  const info=message.getFlag(MOD,'attack');
  if(!info?.itemUuid||!message.id||!message.rolls?.length||message.type!=='attack')return;
  const item=await fromUuid(info.itemUuid);
  if(item?.documentName!=='Item'||!authorized(message,userId,actorOf(item)))return;
  const rolls=message.rolls,key=info.event||message.id;
  for(let i=0;i<rolls.length;i++)await recordWeapon(item,rolls[i],key+':'+i);
  if(game.modules.get('midi-qol')?.active||!gm()||!game.settings.get(MOD,'autoDefense'))return;
  if(info.targets?.length!==1||rolls.length!==1)return;
  const target=info.targets[0];if(!target?.uuid||!criticalHit(rolls[0],target.ac))return;
  const token=await fromUuid(target.uuid);
  if(token?.documentName==='Token'&&token.actor)await recordDefense(token.actor,'native:'+key);
}
Hooks.on('createChatMessage',(message,_options,userId)=>{nativeAttack(message,userId).catch(fail);});
// Only the rolling owner sees a roll whose chat creation was deliberately suppressed.
Hooks.on('dnd5e.postRollAttack',(rolls,data)=>{
  if(!Array.isArray(rolls))return;
  const item=actualWeapon(data?.subject);
  rolls.forEach((roll,index)=>{
    const msg=configured.get(roll);
    if(msg?.create!==false||msg.document||roll.parent?.id)return;
    const event=msg.data?.flags?.[MOD]?.attack?.event;
    if(event)void recordWeapon(item,roll,event+':'+index).catch(fail);
  });
});
const MIDI_FLAG='midiCritical';
async function applyTargets(targets,key,allowed){
  for(const uuid of new Set(targets)){
    if(typeof uuid!=='string'||(allowed&&!allowed.has(uuid)))continue;
    const token=await fromUuid(uuid);
    if(token?.documentName==='Token'&&token.actor)await recordDefense(token.actor,'midi:'+key);
  }
}
async function processMidi(message,userId){
  if(!game.modules.get('midi-qol')?.active||!gm()||!designated(userId))return;
  const info=message.getFlag(MOD,MIDI_FLAG);
  if(!info?.key||info.key!==message.id||!Array.isArray(info.targets)||!info.targets.length)return;
  const attack=message.getFlag(MOD,'attack');
  const source=attack?.itemUuid?(await fromUuid(attack.itemUuid))?.actor:
    (chatDocument().getSpeakerActor?.(message.speaker)??game.actors.get(message.speaker?.actor));
  if(!authorized(message,userId,source))return;
  const allowed=attack?.targets?.length?new Set(attack.targets.map(t=>t.uuid)):null;
  await applyTargets(info.targets,info.key,allowed);
}
Hooks.on('updateChatMessage',(message,changes,_options,userId)=>{
  const path='flags.'+MOD+'.'+MIDI_FLAG;
  if(foundry.utils.getProperty(changes,path)!==undefined||Object.hasOwn(changes,path))processMidi(message,userId).catch(fail);
});
Hooks.on('midi-qol.RollComplete',workflow=>{
  if(!game.modules.get('midi-qol')?.active||!game.settings.get(MOD,'autoDefense')||workflow?.isCritical!==true||
    workflow.aborted||workflow.cancelled||workflow.canceled||!workflow.attackRoll||!workflow.hitTargets?.size||
    workflow.workflowType==='DamageOnlyWorkflow'||workflow.constructor?.name==='DamageOnlyWorkflow')return;
  const targets=[...new Set(Array.from(workflow.hitTargets).map(t=>(t.document??t).uuid).filter(Boolean))];
  if(!targets.length)return;
  const parent=workflow.attackRoll.parent;
  const msg=parent?.documentName==='ChatMessage'?parent:game.messages.get(workflow.itemCardId);
  const key=msg?.id??workflow.uuid??workflow.id;
  if(!key)return;
  if(gm()&&designated(game.user.id))void applyTargets(targets,key).catch(fail);
  else if(msg?.isOwner&&typeof msg.setFlag==='function'&&claim('relay:'+key))void msg.setFlag(MOD,MIDI_FLAG,{key,targets}).catch(fail);
});
// Resync already tracked world actors and old module effects on the active GM's client.
Hooks.once('ready',async()=>{
  if(!gm()||!designated(game.user.id))return;
  try{await importSettings();}catch(e){fail(e);}
  for(const actor of game.actors??[]){
    if(Array.from(actor.items??[]).some(i=>['armor','shield'].includes(kindOf(i))&&(state(i).enabled||Array.from(i.effects??[]).some(ownedAC)))||Array.from(actor.effects??[]).some(ownedAC)){
      try{await syncActorAC(actor);}catch(e){console.error(MOD,e);}
    }
  }
});
Hooks.on('dnd5e.preUseActivity',(activity)=>{const item=activity?.item;if(!item||!kindOf(item))return;const s=state(item);if(s.enabled&&s.level===4){ui.notifications.warn(`${item.name} is Broken and unusable.`);return false;}});

}
