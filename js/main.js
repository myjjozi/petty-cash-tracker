/* Petty Cash Tracker – boot. MIT licensed. */
"use strict";
(async function boot(){
  try{ await loadAll(); }catch(e){ console.error(e); S.ready=true; S.volatile=true; }
  if(!S.cfg){ S.cfg=defaultCfg(); }
  S.month=S.month||monthOf(today());
  render();
  if("serviceWorker" in navigator && location.protocol.startsWith("http")){ navigator.serviceWorker.register("sw.js").catch(()=>{}); }
})();
