/* Petty Cash Tracker – boot. MIT licensed. */
"use strict";
(async function boot(){
  for(const f of ["accounts","i18n","attendance","fleet"]){ try{ await loadScript("js/"+f+".js"); }catch(e){ console.error(e); } }
  const cc=CLOUD.readConfig();
  if(cc){ try{ await CLOUD.boot(cc); }catch(e){ console.error(e); S.cloud=true; S.ready=true; S.me=null; S.cloudErr="Could not reach the shared database ("+CLOUD.friendly(e)+"). Check the internet connection and reload."; } }
  else { try{ await loadAll(); }catch(e){ console.error(e); S.ready=true; S.volatile=true; } }
  if(!S.cfg){ S.cfg=defaultCfg(); }
  S.month=S.month||monthOf(today());
  render();
  if("serviceWorker" in navigator && location.protocol.startsWith("http")){ navigator.serviceWorker.register("sw.js").catch(()=>{}); }
})();
