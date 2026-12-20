import {LEVELS,kindOf,penalty} from './rules.mjs';
export function canReadDurability(doc,user){
 if(!doc||!user)return false;
 if(user.isGM)return true;
 const subject=doc.documentName==='Item'?(doc.actor??(doc.parent?.documentName==='Actor'?doc.parent:doc)):doc;
 if(typeof subject.testUserPermission==='function')return subject.testUserPermission(user,'OWNER')===true;
 return subject.isOwner===true;
}
export function trackedView(item,getState){
 const kind=kindOf(item);if(!kind)return null;
 const s=getState(item);if(!s?.enabled)return null;
 return {level:s.level,label:LEVELS[s.level],current:s.current,max:s.max,penalty:penalty(kind,s.level)};
}
function indicator(doc,view,className){
 const el=doc.createElement('span');el.className=className;el.dataset.level=String(view.level);
 el.textContent='Durability '+view.current+'/'+view.max+' · '+view.label;
 el.title=view.penalty;el.setAttribute('aria-label',el.textContent+'. '+view.penalty);
 return el;
}
export function decorateInventory(root,actor,getState){
 for(const el of root.querySelectorAll('.ads-inventory-status'))el.remove();
 for(const row of root.querySelectorAll('[data-item-id]')){
   // Ignore activities and nested controls; resolve exact owned item, never a world item by name.
   const id=row.dataset.itemId,item=actor.items?.get(id);
   if(!item||row.closest('[data-activity-id]'))continue;
   const view=trackedView(item,getState);if(!view)continue;
   const name=row.querySelector(':scope > .item-row .item-name .name, :scope > .item-name .name, :scope > .item-row .item-name, :scope > .item-name, :scope > .item-row .item-title, :scope > .item-title, :scope > .item-name-container');
   if(!name||name.querySelector('.ads-inventory-status'))continue;
   name.append(indicator(root.ownerDocument,view,'ads-inventory-status'));
 }
}
export function decorateItemSheet(root,item,getState){
 for(const el of root.querySelectorAll('.ads-item-status'))el.remove();
 const view=trackedView(item,getState);if(!view)return;
 const header=root.querySelector('.window-header');
 if(!header)return;
 const label=indicator(root.ownerDocument,view,'ads-item-status');
 const close=header.querySelector('[data-action="close"]');
 if(close?.parentElement===header)header.insertBefore(label,close);else header.append(label);
}
