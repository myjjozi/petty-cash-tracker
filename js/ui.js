/* Petty Cash Tracker – shell, navigation, modals, onboarding, lock screen. MIT licensed. */
"use strict";

const REPO_URL="https://github.com/myjjozi/petty-cash-tracker";

/* ---------- toast / tooltip / theme ---------- */
function toast(t,bad){S.msg={t,bad};render();window.scrollTo(0,0);}
(function(){const tip=document.getElementById("tip");
  document.addEventListener("mousemove",e=>{const t=e.target.closest&&e.target.closest("[data-tip]");if(!t){tip.classList.remove("on");return;}
    tip.textContent=t.getAttribute("data-tip");tip.classList.add("on");const w=tip.offsetWidth;let x=e.clientX+14;if(x+w>innerWidth-8)x=e.clientX-w-14;tip.style.left=x+"px";tip.style.top=(e.clientY+16)+"px";});
  document.addEventListener("mouseleave",()=>tip.classList.remove("on"));})();
function setTheme(t){document.documentElement.setAttribute("data-theme",t);try{localStorage.setItem("pct-theme",t);}catch(e){}}
(function(){try{const t=localStorage.getItem("pct-theme");if(t)document.documentElement.setAttribute("data-theme",t);}catch(e){}})();
const isDark=()=>{const t=document.documentElement.getAttribute("data-theme");return t?t==="dark":matchMedia("(prefers-color-scheme:dark)").matches;};

/* ---------- modals ---------- */
function modal(title,body,opts){
  const bg=h("div",{class:"modalbg",onclick:e=>{if(e.target===bg)bg.remove();}});
  bg.append(h("div",{class:"modal",style:opts&&opts.wide?"max-width:780px":""},
    h("div",{style:"display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"},h("h3",{style:"margin:0",text:title}),h("button",{class:"iconbtn",onclick:()=>bg.remove()},ic("x"))),...[].concat(body)));
  document.body.append(bg); return bg;
}
function askReason(title,msg,okLabel,onOk,opts){
  let reason=""; const err=h("div",{class:"note bad",style:"margin-top:10px;display:none"});
  const need=!(opts&&opts.optional);
  const bg=modal(title,[h("div",{class:"muted",style:"margin-bottom:8px"},msg),
    h("label",{text:need?"Reason (required)":"Note (optional)"}),h("input",{placeholder:(opts&&opts.placeholder)||"",oninput:e=>{reason=e.target.value;}}),err,
    h("div",{class:"row",style:"margin-top:16px;justify-content:flex-end"},
      h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>bg.remove()},"Cancel"),
      h("button",{class:"btn "+((opts&&opts.danger)?"red":""),style:"flex:0 0 auto",onclick:async()=>{
        if(need&&reason.trim().length<3){err.style.display="block";err.textContent="Please write a short reason (at least 3 letters).";return;}
        try{await onOk(reason.trim());bg.remove();}catch(e){err.style.display="block";err.textContent="Could not complete: "+(e.message||e);}}},okLabel))]);
  setTimeout(()=>bg.querySelector("input")?.focus(),30); return bg;
}
function confirmBox(title,msg,okLabel,onOk,danger){
  const bg=modal(title,[h("div",{style:"margin-bottom:6px"},msg),
    h("div",{class:"row",style:"margin-top:16px;justify-content:flex-end"},
      h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>bg.remove()},"Cancel"),
      h("button",{class:"btn "+(danger?"red":""),style:"flex:0 0 auto",onclick:async()=>{bg.remove();await onOk();}},okLabel))]);
}

/* ---------- receipts: thumbnails and viewer ---------- */
const PDFTILE=open=>h("div",{class:"thumb",style:"display:grid;place-items:center;font-weight:700;font-size:12px;color:var(--accent-deep);background:var(--accent-soft)",onclick:open||null},"PDF");
function thumbFor(id){
  const holder=h("div",{class:"thumb",style:"display:grid;place-items:center;font-size:11px;color:var(--faint)"},"…");
  getBlob(id).then(async b=>{
    if(!b){holder.replaceWith(h("span",{class:"chip rejected",text:"Missing"}));return;}
    const open=()=>viewReceipt(id);
    if(b.type==="application/pdf"){holder.replaceWith(PDFTILE(open));return;}
    const url=await blobUrl(id); holder.replaceWith(h("img",{class:"thumb",src:url,alt:"receipt",title:"Open receipt",onclick:open}));
  }).catch(()=>holder.replaceWith(h("span",{class:"chip rejected",text:"Missing"})));
  return holder;
}
/* draws a receipt (image or PDF pages) into an element; used by the pop-up viewer and by the approval screen */
async function drawReceipt(body,id,opt){
  opt=opt||{}; const maxH=opt.maxH||"";
  try{
    const b=await getBlob(id); if(!b) throw new Error("file not found – ask the employee to re-send it");
    const url=await blobUrl(id);
    if(b.type!=="application/pdf"){
      body.replaceChildren(h("img",{src:url,alt:"receipt",style:"max-width:100%;"+(maxH?"max-height:"+maxH+";":"")+"border-radius:10px;border:1px solid var(--line);background:#fff;"+(opt.onclick?"cursor:zoom-in":""),onclick:opt.onclick||null}));return;}
    try{
      const lib=await import(CDN.pdf); lib.GlobalWorkerOptions.workerSrc=CDN.pdfWorker;
      const pdf=await lib.getDocument({data:new Uint8Array(await b.arrayBuffer())}).promise; body.replaceChildren(); const N=Math.min(pdf.numPages,opt.pages||12);
      for(let n=1;n<=N;n++){const pg=await pdf.getPage(n);const v0=pg.getViewport({scale:1});const w=Math.min(720,body.clientWidth||720);
        const vp=pg.getViewport({scale:(w/v0.width)*Math.min(2,window.devicePixelRatio||1)});const cv=document.createElement("canvas");cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);
        cv.style.cssText="width:100%;border:1px solid var(--line);border-radius:8px;margin-bottom:10px;background:#fff";body.append(cv);await pg.render({canvasContext:cv.getContext("2d"),viewport:vp}).promise;}
    }catch(e){body.replaceChildren(h("div",{class:"note warn"},"The PDF preview could not load (no internet?). "),h("a",{href:url,target:"_blank",rel:"noopener",text:"Open the PDF in a new tab"}));}
  }catch(e){body.replaceChildren(h("div",{class:"note bad"},"This receipt could not be displayed ("+(e&&e.message||e)+"). ",h("a",{href:"#",text:"Try again",onclick:ev=>{ev.preventDefault();body.replaceChildren(h("div",{class:"muted",style:"padding:20px",text:"Loading receipt…"}));drawReceipt(body,id,opt);}})));}
}
async function viewReceipt(id){
  if(!id) return;
  const body=h("div",{style:"max-height:78vh;overflow:auto;text-align:center"},h("div",{class:"muted",style:"padding:30px",text:"Loading receipt…"}));
  modal("Receipt",[body],{wide:true});
  await drawReceipt(body,id);
}
/* large inline receipt for the approver: the original invoice is always in front of them */
function receiptPanel(id){
  const body=h("div",{style:"text-align:center;overflow:auto"},h("div",{class:"muted",style:"padding:24px",text:"Loading the invoice…"}));
  drawReceipt(body,id,{maxH:"60vh",pages:3,onclick:()=>viewReceipt(id)});
  return h("div",{style:"margin:12px 0 4px"},h("div",{style:"display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:6px"},
      h("b",{style:"font-size:13px",text:"Invoice / receipt uploaded by the employee"}),h("button",{class:"btn sec sm",style:"flex:0 0 auto",onclick:()=>viewReceipt(id)},"Open full size")),body);
}
async function downloadReceipt(c){
  const b=await getBlob(c.receipt); if(!b) return toast("Receipt file not found on this device.",true);
  const u8=new Uint8Array(await b.arrayBuffer()); saveBlob(rcName(c,sniffExt(u8)),b);
}
function rcName(c,ext){const sp=safeName(c.supplier)||"supplier",iv=safeName(c.invoiceNo)||"no-invoice";return (c.serial||"NO-SERIAL")+"_"+(c.date||"nodate")+"_"+sp+"_"+iv+(ext?"."+ext:"");}

/* ---------- small shared widgets ---------- */
function emptyState(icon,t,sub){return h("div",{class:"card"},h("div",{class:"empty"},ic(icon,40),h("div",{style:"font-weight:650;color:var(--ink)",text:t}),sub?h("div",{class:"muted",text:sub}):null));}
const flagEls=f=>f.map(x=>h("span",{class:"flag "+(x.hard?"hard":""),text:x.t}));
function filePick(accept,multiple,onFiles){
  const inp=h("input",{type:"file",accept,class:"hide",multiple:multiple||null,onchange:async e=>{const fs=[...e.target.files];e.target.value="";if(fs.length)await onFiles(fs);}});
  document.body.append(inp); setTimeout(()=>inp.remove(),600000); return inp;
}

/* ---------- navigation ---------- */
const TITLES={scan:["New expense","Scan a receipt – the details are filled in for you"],mine:["My expenses","Your claims, balance and statement"],
  appr:["Approvals","Receive claims, then approve, return or reject"],rec:["Records & receipts","Every expense on file, receipts, serial numbers, exports"],
  month:["Month-end","Check, export for your accounting system and close the period"],dash:["Dashboard","Spend, controls and approvals at a glance"],
  act:["Activity","Who did what, and when"],team:["Team","Employees and the files you send them"],eled:["Employee ledger","Every deposit and expense of one employee, with running balance"],
  att:["Attendance","Clock in and out, daily sheet and hours"],fleet:["Fleet","Vehicles, drivers, daily log, fuel and costs"],bal:["Deposits & balances","Record transfers to employees and see what each one holds"],setup:["Setup","Company, categories, backup and security"]};
const fleetTab=()=>typeof fleetSee==="function"&&fleetSee()?[{k:"fleet",t:"Fleet"}]:[];
function tabsDef(){
  if(!S.me) return [];
  if(!isOffice()){
    const ret=S.claims.filter(c=>c.status==="returned").length, unsent=unsentClaims().length;
    return [{g:"Workspace",k:"scan",t:"Scan receipt"},{k:"mine",t:"My expenses",b:ret||unsent||0}].concat(S.cloud?[{k:"eled",t:"My ledger"},...(S.att.cfg?.emp?.[S.me.empId]?.mode==="off"?[]:[{k:"att",t:"Attendance"}]),{k:"dash",t:"My dashboard"},...fleetTab()]:[]);
  }
  const pend=S.claims.filter(c=>c.status==="submitted").length;
  if(S.cloud&&!isAdmin()) return [{g:"Workspace",k:"appr",t:"Approvals",b:pend},{k:"dash",t:"Dashboard"},{k:"att",t:"Attendance"},...fleetTab(),{k:"scan",t:"New expense"},{k:"mine",t:"My expenses",b:S.claims.filter(c=>c.empId===S.me.empId&&c.status==="returned").length||0},{g:"Finance",k:"rec",t:"Records"},{k:"bal",t:"Deposits"},{k:"eled",t:"Employee ledger"}];
  return [{g:"Workspace",k:"dash",t:"Dashboard"},...(S.cloud?[{k:"att",t:"Attendance"}]:[]),...fleetTab(),{k:"appr",t:"Approvals",b:pend},{k:"scan",t:"New expense"},
    {g:"Finance",k:"rec",t:"Records"},{k:"bal",t:"Deposits"},{k:"eled",t:"Employee ledger"},{k:"month",t:"Month-end"},{k:"act",t:"Activity"},
    {g:"Admin",k:"team",t:"Team"},{k:"setup",t:"Setup"}];
}
function monthPicker(){
  const ms=new Set(S.claims.map(c=>monthOf(c.date)).filter(Boolean)); ms.add(S.month); ms.add(today().slice(0,7));
  /* from 2027 every month of the year, used or not; from December, the whole next year too */
  const [ty,tm]=today().split("-").map(Number); for(let i=ty>2026?ty*12:ty*12+tm-1,end=(tm===12?ty+1:ty)*12+11;i<=end;i++) ms.add(Math.floor(i/12)+"-"+String(i%12+1).padStart(2,"0"));
  const all=S.tab==="dash";
  return h("select",{class:"mp","aria-label":"Period",onchange:e=>{const v=e.target.value;if(all)S.dash.allm=v==="all";if(v!=="all")S.month=v;S.month_.sel=null;render();}},all?h("option",{value:"all",text:"All months",selected:!!S.dash.allm}):null,[...ms].sort().map(m=>h("option",{value:m,text:mLabel(m,true),selected:m===S.month&&!(all&&S.dash.allm)})));
}
function topControls(){
  const ctl=[]; if(["dash","month"].includes(S.tab)) ctl.push(monthPicker());
  if(typeof langPicker==="function") ctl.push(langPicker());
  ctl.push(h("button",{class:"iconbtn",title:"Light / dark",onclick:()=>{setTheme(isDark()?"light":"dark");render();}},ic(isDark()?"sun":"moon")));
  return ctl;
}
function render(soft){
  const main=document.getElementById("main"); if(!main||!S.ready) return;
  if(soft&&main.contains(document.activeElement)&&/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  const nav=document.getElementById("nav"); const keep=soft?[...main.querySelectorAll(".tbl-wrap")].map(x=>x.scrollLeft):[];
  if(S.tab==="dash"||!S.tab) dashPeriod();
  if(!S.me){ nav.replaceChildren(); document.getElementById("topctl").replaceChildren(...(typeof langPicker==="function"?[langPicker()]:[])); document.getElementById("ttl").textContent="Welcome"; document.getElementById("sub").textContent="";
    document.getElementById("who").textContent="–"; document.getElementById("role").textContent=""; document.getElementById("av").textContent="·"; main.replaceChildren(S.cloud?viewCloudLogin():viewOnboard()); return; }
  if(isOffice()&&S.me.pinHash&&!S.unlocked){ nav.replaceChildren(); document.getElementById("topctl").replaceChildren(); document.getElementById("ttl").textContent="Locked"; document.getElementById("sub").textContent=""; main.replaceChildren(viewLock()); return; }
  const tabs=tabsDef(); if(!S.tab||!tabs.some(t=>t.k===S.tab)) S.tab=tabs[0].k;
  const items=[]; tabs.forEach(t=>{ if(t.g) items.push(h("div",{class:"navgrp",text:t.g}));
    items.push(h("button",{class:"navbtn"+(S.tab===t.k?" on":""),onclick:()=>{S.tab=t.k;S.msg=null;render();window.scrollTo(0,0);}},ic(t.k==="scan"?"scan":t.k),h("span",{text:t.t}),t.b?h("span",{class:"badge",text:t.b}):null)); });
  nav.replaceChildren(...items);
  document.querySelector(".brand b").textContent=S.cfg?.company||"Petty Cash";
  const T=S.tab==="eled"&&!isOffice()?["My ledger",S.me.name||"Your deposits, expenses and running balance"]:TITLES[S.tab]||["",""]; document.getElementById("ttl").textContent=(S.tab==="scan"&&onBehalf())?"New expense (admin)":T[0];
  document.getElementById("sub").textContent=["dash","month"].includes(S.tab)?(S.tab==="dash"&&S.dash.allm?"All months":mLabel(S.month,true))+" · "+(S.cfg?.company||""):T[1];
  document.getElementById("topctl").replaceChildren(...topControls());
  document.getElementById("who").textContent=S.me.name||"–"; document.getElementById("role").textContent=S.cloud?({admin:"Admin",approver:"Approver",employee:"Employee"}[S.me.role]||""):(isOffice()?"Office / approver":"Employee"); cloudChrome(); document.getElementById("av").textContent=initials(S.me.name);
  const v={scan:viewScan,mine:viewMine,appr:viewAppr,month:viewMonth,dash:viewDash,bal:viewBal,setup:viewSetup,rec:viewRec,act:viewAct,team:viewTeam,eled:viewLedger,fleet:typeof viewFleet==="function"?viewFleet:null,att:typeof viewAtt==="function"?viewAtt:()=>h("div",{class:"note bad"},"js/attendance.js is missing. Upload it to the js folder, then reload.")}[S.tab];
  const kids=[];
  if(S.volatile) kids.push(h("div",{class:"note bad"},"This browser window cannot save data (private mode?). Everything will be lost when you close it. Open the app in a normal window."));
  if(S.msg) kids.push(h("div",{class:"note"+(S.msg.bad?" bad":"")},S.msg.t));
  try{kids.push(v());}catch(e){kids.push(h("div",{class:"card"},"Something went wrong showing this page: "+e.message));console.error(e);}
  kids.push(h("div",{class:"muted",style:"text-align:center;margin-top:24px;font-size:12px"},(S.cloud?"Open source (MIT) · shared database · ":"Open source (MIT) · data stays on this device · "),h("a",{href:REPO_URL,target:"_blank",rel:"noopener",text:"View on GitHub"})));
  main.replaceChildren(...kids);
  if(keep.length) main.querySelectorAll(".tbl-wrap").forEach((x,i)=>{if(keep[i])x.scrollLeft=keep[i];});
}

/* ---------- first run ---------- */
function viewOnboard(){
  const wrap=h("div",{style:"max-width:560px;margin:20px auto"});
  const stepRoot=h("div"); wrap.append(
    h("div",{style:"display:flex;align-items:center;gap:12px;margin-bottom:16px"},h("div",{class:"logo"},"PC"),h("div",{},h("b",{style:"font-size:19px",text:"Petty Cash Tracker"}),h("div",{class:"muted",text:"Receipts in, approvals, balances – no server, no sign-up"}))),
    stepRoot);
  const home=()=>{
    stepRoot.replaceChildren(
      h("button",{class:"choice",onclick:officeForm},h("b",{text:"I run the petty cash (office / approver)"}),h("span",{class:"muted",text:"Set up the company ledger on this device. You approve claims, record deposits and close the month."})),
      h("button",{class:"choice",onclick:empForm},h("b",{text:"I am an employee"}),h("span",{class:"muted",text:"Scan receipts and send them to the office. Use the file the office sent you, or just enter your name."})),
      h("button",{class:"choice",onclick:connectForm},h("b",{text:"Connect a shared database (teams)"}),h("span",{class:"muted",text:"Employees sign in with an employee code and PIN from their own phones. The admin chooses who can approve. Needs a free Supabase project."})),
      h("div",{class:"muted",style:"margin-top:12px"},"Single-device modes store everything in this browser only. Nothing is uploaded to any server."));
  };
  const officeForm=()=>{
    const f={company:"",name:"",pin:""}; const err=h("div",{class:"note bad",style:"display:none"});
    stepRoot.replaceChildren(h("div",{class:"card"},h("h2",{text:"Set up the office ledger"}),err,
      h("label",{style:"margin-top:0",text:"Company name"}),h("input",{oninput:e=>f.company=e.target.value,placeholder:"e.g. Right Partners"}),
      h("label",{text:"Your name"}),h("input",{oninput:e=>f.name=e.target.value}),
      h("label",{text:"PIN to lock this device (optional, 4+ digits)"}),h("input",{type:"password",inputmode:"numeric",oninput:e=>f.pin=e.target.value}),
      h("div",{class:"row",style:"margin-top:16px"},h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:home},"Back"),
        h("button",{class:"btn",onclick:async()=>{
          if(f.company.trim().length<2||f.name.trim().length<2){err.style.display="block";err.textContent="Enter the company and your name.";return;}
          if(f.pin&&!/^\d{4,}$/.test(f.pin)){err.style.display="block";err.textContent="The PIN must be at least 4 digits.";return;}
          const empId=uuid(); S.cfg={...defaultCfg(),company:f.company.trim(),prefix:(f.company.trim().split(/\s+/).map(w=>w[0]).join("").slice(0,3).toUpperCase()||"PC").replace(/[^A-Z0-9]/g,"")||"PC"};
          S.me={id:"me",mode:"office",empId,name:f.name.trim(),createdAt:nowIso()}; await saveCfg(); await saveMe(); await saveRoster({id:empId,name:f.name.trim(),position:"Office"});
          if(f.pin) await setPin(f.pin); S.unlocked=true; S.tab="dash"; render();
        }},"Create ledger"))));
  };
  const connectForm=()=>{
    const f={url:"",key:""}; const err=h("div",{class:"note bad",style:"display:none"});
    stepRoot.replaceChildren(h("div",{class:"card"},h("h2",{text:"Connect a shared database"}),err,
      h("div",{class:"muted",style:"margin-bottom:8px"},"Follow SUPABASE_SETUP.md in the repository, then paste the two values from Project Settings > API."),
      h("label",{style:"margin-top:0",text:"Project URL"}),h("input",{placeholder:"https://xxxx.supabase.co",oninput:e=>f.url=e.target.value.trim()}),
      h("label",{text:"anon public key"}),h("input",{oninput:e=>f.key=e.target.value.trim()}),
      h("div",{class:"row",style:"margin-top:16px"},h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:home},"Back"),
        h("button",{class:"btn",onclick:()=>{ if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(f.url)||f.key.length<30){err.style.display="block";err.textContent="Check the URL (https://….supabase.co) and the anon public key.";return;}
          try{localStorage.setItem("pct-cloud",JSON.stringify({url:f.url,key:f.key}));}catch(e){} location.href=location.pathname; }},"Connect"))));
  };
  const empForm=()=>{
    const f={name:""}; const err=h("div",{class:"note bad",style:"display:none"});
    const pick=filePick("application/json,.json",false,async fs=>{try{const b=await readBundle(fs[0]); if(b.type!=="statement") throw new Error("Please open the statement file the office sent you."); const r=await importStatement(b); S.tab="mine"; S.msg={t:"Welcome, "+r.name+". Your account is ready."}; render();}catch(e){err.style.display="block";err.textContent=e.message;}});
    stepRoot.replaceChildren(h("div",{class:"card"},h("h2",{text:"Join as an employee"}),err,
      h("button",{class:"btn",style:"width:100%",onclick:()=>pick.click()},ic("file",16),"I have the file from the office"),
      h("div",{class:"muted",style:"margin:14px 0 4px;text-align:center",text:"or"}),
      h("label",{style:"margin-top:0",text:"Your full name"}),h("input",{oninput:e=>f.name=e.target.value,placeholder:"As the office knows you"}),
      h("div",{class:"row",style:"margin-top:16px"},h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:home},"Back"),
        h("button",{class:"btn",onclick:async()=>{
          if(f.name.trim().length<3){err.style.display="block";err.textContent="Enter your full name.";return;}
          const empId=uuid(); S.cfg=defaultCfg(); S.me={id:"me",mode:"employee",empId,name:f.name.trim(),createdAt:nowIso()};
          await saveCfg(); await saveMe(); await saveRoster({id:empId,name:f.name.trim(),position:""}); S.tab="scan"; render();
        }},"Continue"))),
      h("div",{class:"muted"},"Tip: the office can send you a file that already has the right categories and your balance. You can import it later from My expenses."));
  };
  home(); return wrap;
}
function viewLock(){
  let pin=""; const err=h("div",{class:"note bad",style:"display:none"});
  const go=async()=>{ if(S.lockFails>=5&&Date.now()<(S.lockUntil||0)){err.style.display="block";err.textContent="Too many attempts. Wait 30 seconds.";return;}
    if(await checkPin(pin)){S.unlocked=true;S.lockFails=0;render();} else {S.lockFails=(S.lockFails||0)+1;if(S.lockFails>=5)S.lockUntil=Date.now()+30000;err.style.display="block";err.textContent="Wrong PIN.";} };
  return h("div",{class:"lock"},h("div",{class:"card"},h("div",{style:"display:flex;align-items:center;gap:12px;margin-bottom:12px"},h("div",{class:"logo"},"PC"),h("div",{},h("b",{text:S.cfg?.company||"Petty Cash"}),h("div",{class:"muted",text:"Enter your PIN"}))),
    err,h("input",{type:"password",inputmode:"numeric",autofocus:true,placeholder:"PIN",oninput:e=>pin=e.target.value,onkeydown:e=>{if(e.key==="Enter")go();}}),
    h("button",{class:"btn",style:"width:100%;margin-top:14px",onclick:go},"Unlock"),
    h("div",{class:"muted",style:"margin-top:10px;font-size:12px",text:"The PIN only stops casual access on this device. It is not encryption."})));
}
