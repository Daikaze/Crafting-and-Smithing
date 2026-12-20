export const MOD='averis-artisan-system',LEGACY='averis-durability-system';
export function readFlag(doc,key){
  // The retired namespace may be unavailable to getFlag on an uninstalled package.
  return doc.flags?.[MOD]?.[key]??doc.getFlag?.(MOD,key)??doc.flags?.[LEGACY]?.[key]??doc._source?.flags?.[LEGACY]?.[key];
}
const defaults={defaultMax:3,autoWeapon:true,autoDefense:true,chatLog:true};
function setting(id,key){
  const world=game.settings.storage?.get('world'),name=id+'.'+key;
  return world?.get?.(name)??world?.find?.(s=>s.key===name);
}
export function oldDefault(key,fallback){
  const doc=setting(LEGACY,key);
  let value=doc?.value??doc?._source?.value;
  if(typeof value==='string'){try{value=JSON.parse(value);}catch{return fallback;}}
  if(key==='defaultMax')return Number.isInteger(value)&&value>=3&&value<=100?value:fallback;
  return typeof value==='boolean'?value:fallback;
}
export async function importSettings(){
  if(game.settings.get(MOD,'automationVersion')>=1)return;
  for(const [key,fallback] of Object.entries(defaults)){
    if(setting(MOD,key)||!setting(LEGACY,key))continue;
    await game.settings.set(MOD,key,oldDefault(key,fallback));
  }
  await game.settings.set(MOD,'automationVersion',1);
}
