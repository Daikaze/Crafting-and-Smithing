import './main.js';
import {registerDurability} from '../durability/scripts/main.mjs';
import {LEGACY} from '../durability/scripts/storage.mjs';

Hooks.once('init',()=>{
  if(game.modules.get(LEGACY)?.active){
    Hooks.once('ready',()=>{
      if(game.user.isGM)ui.notifications.warn('Averis: Disable the separate Averis Durability System and reload. Integrated durability is paused to prevent double damage.',{permanent:true});
    });
    return;
  }
  registerDurability();
});
