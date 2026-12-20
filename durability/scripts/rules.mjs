export const LEVELS = ["Intact", "Scratched", "Worn Down", "Battleworn", "Broken"];
const integer = (v, min, max, fallback) => Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.max(min, Math.min(max, Math.trunc(Number(v)))) : fallback;
export function normalize(raw={}, defaultMax=3) {
  raw ??= {};
  const max=integer(raw.max,3,100,integer(defaultMax,3,100,3));
  const level=integer(raw.level,0,4,0);
  return {enabled:raw.enabled===true,max,current:integer(raw.current,0,max,max),level};
}
export function lose(raw,kind) {
  const s=normalize(raw);
  if(!s.enabled||s.level===4)return s;
  // Shields move directly to the next listed damage level.
  // Breaking after Battleworn is a GM decision, not an invented automatic rule.
  if(kind==="shield") return s.level<3?{...s,level:s.level+1,current:s.max}:{...s,current:0};
  if(s.current>1)return {...s,current:s.current-1};
  if(s.level<3)return {...s,level:s.level+1,current:s.max};
  return {...s,current:0};
}
export function mend(raw,rarity) {
  const s=normalize(raw);
  if(!s.enabled||rarity!=="common"||s.level!==0||s.current>=s.max)return null;
  return {...s,current:s.current+1};
}
export function penalty(kind,level) {
  if(level===4)return "Unusable — Broken (GM adjudication).";
  if(!level)return "No penalty.";
  if(kind!=="weapon")return `−${level} AC`;
  return ["No penalty.","Remove the Ability Modifier from Attack Rolls.","Remove the Ability Modifier from Damage Rolls.","−3 to Attack and Damage Rolls."][level];
}
export function naturalD20(roll) {
  const die=(roll?.dice??[]).find(d=>d.faces===20);
  const active=die?.results?.filter(r=>r.active!==false&&!r.discarded)??[];
  return active.length===1 ? Number(active[0].result) : null;
}
export function kindOf(item) {
  if(item?.type==="weapon")return "weapon";
  if(item?.type!=="equipment")return null;
  const type=item.system?.type?.value??item.system?.armor?.type;
  if(type==="shield")return "shield";
  if(["light","medium","heavy","lightArmor","mediumArmor","heavyArmor"].includes(type))return "armor";
  return null;
}

export function fullRepair(raw) {
  const s=normalize(raw);
  return {...s,level:0,current:s.max};
}
export function equipmentAC(items,getState) {
  return Array.from(items??[]).reduce((sum,item)=>{
    const kind=kindOf(item);if(!["armor","shield"].includes(kind)||!item.system?.equipped)return sum;
    const s=normalize(getState(item));return sum+(s.enabled&&s.level>0&&s.level<4?-s.level:0);
  },0);
}
// Native 6.1.2 postBuild roll configuration; never modify another weapon or actor bonuses.
export function applyWeaponPenalty(roll,level,type,primary=true) {
  if(!roll||!Array.isArray(roll.parts))return false;
  if((level===1&&type==="attack")||(level===2&&type==="damage"&&primary)){
    if(!roll.parts.some(p=>typeof p==="string"&&/@mod\b/.test(p)))return false;
    roll.data={...roll.data,mod:0};return true;
  }
  if(level===3&&(type==="attack"||primary)){
    if(!roll.parts.includes("@averisDurabilityPenalty"))roll.parts.push("@averisDurabilityPenalty");
    roll.data={...roll.data,averisDurabilityPenalty:-3};return true;
  }
  return false;
}

export function criticalHit(roll,ac) {
  if(!roll)return false;
  const natural=naturalD20(roll);
  if(natural===20)return true;
  return roll.isCritical===true&&Number.isFinite(ac)&&Number.isFinite(roll.total)&&roll.total>=ac;
}
export function defenseItems(items,getState) {
  return Array.from(items??[]).filter(i=>["armor","shield"].includes(kindOf(i))&&i.system?.equipped&&normalize(getState(i)).enabled&&normalize(getState(i)).level<4);
}
