import {normalize,kindOf} from './rules.mjs';
import {trackedView,canReadDurability} from './player-view.mjs';
import {MOD,readFlag} from './storage.mjs';
const {ApplicationV2,HandlebarsApplicationMixin}=foundry.applications.api;
const state=item=>normalize(readFlag(item,'durability'),game.settings.get(MOD,'defaultMax'));
export function buildPlayerContext(doc,user,getState=state){
 const allowed=canReadDurability(doc,user);
 const items=allowed?(doc.documentName==='Actor'?Array.from(doc.items?.values?.()??doc.items??[]):[doc]):[];
 const rows=items.flatMap(item=>{
   const view=trackedView(item,getState);
   if(!view||!canReadDurability(item,user))return [];
   return [{...view,name:item.name,img:item.img||'icons/svg/item-bag.svg',kind:kindOf(item),percent:Math.round(view.current/view.max*100)}];
 });
 return {allowed,name:allowed?doc.name:'',rows,hasItems:rows.length>0,count:rows.length};
}
export class PlayerDurabilityWindow extends HandlebarsApplicationMixin(ApplicationV2){
 static instances=new Map();
 static DEFAULT_OPTIONS={
   classes:['ads-player-window'],
   window:{title:'Averis Durability',icon:'fa-solid fa-hammer',resizable:true,minimizable:true},
   position:{width:460,height:440}
 };
 static PARTS={main:{template:'modules/averis-artisan-system/durability/templates/player-durability-0.4.1.hbs'}};
 constructor(doc,options={}){
   super({...options,id:'ads-player-'+doc.uuid.replace(/[^a-zA-Z0-9_-]/g,'-')});
   this.source=doc;
 }
 get title(){return 'Averis Durability — '+(canReadDurability(this.source,game.user)?this.source.name:'Equipment');}
 static async open(doc){
   if(!canReadDurability(doc,game.user))return null;
   let app=this.instances.get(doc.uuid);
   if(!app){app=new this(doc);this.instances.set(doc.uuid,app);}
   try{await app.render({force:true});app.bringToFront?.();return app;}
   catch(e){this.instances.delete(doc.uuid);throw e;}
 }
 async _prepareContext(options){
   return {...await super._prepareContext(options),...buildPlayerContext(this.source,game.user)};
 }
 _onRender(context,options){
   super._onRender(context,options);
   const root=this.element?.querySelector?this.element:this.element?.[0];
   const button=root?.querySelector('[data-ads-close]');
   if(button)button.onclick=event=>{event.preventDefault();event.stopPropagation();void this.close();};
 }
 _onClose(options){PlayerDurabilityWindow.instances.delete(this.source.uuid);return super._onClose(options);}
 static refresh(item){
   const actor=item.actor??(item.parent?.documentName==='Actor'?item.parent:null);
   for(const app of this.instances.values()){
     if(app.source.uuid!==item.uuid&&app.source.uuid!==actor?.uuid)continue;
     if(!canReadDurability(app.source,game.user)){void app.close();continue;}
     if(app.source.uuid===item.uuid&&!actor?.items?.has?.(item.id)&&item.parent?.documentName==='Actor'){void app.close();continue;}
     if(app.rendered)void app.render({force:true}).catch(e=>console.error(MOD,e));
   }
 }
}
