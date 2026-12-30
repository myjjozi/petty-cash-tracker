/* Petty Cash Tracker – own fleet: vehicles, who has them, daily log (time sheet), fuel, other expenses, fixed costs. MIT licensed.
   Needs js/fleet.sql in Supabase. The admin names one person in charge; approvers can look. The database enforces the same rule.
   These figures are for control only: they do not change petty cash balances. */
"use strict";

S.fleet={rows:[],state:"load",people:[],view:"day",d:"",from:"",rev:"",sql:"",cfg:{}};
const VTYPES=["Car","Pickup","SUV","Van","Bus","Truck","Truck head","Trailer","Equipment","Other"];
const EXP_TYPES=["Maintenance & repair","Oil & service","Tyres","Spare parts","Registration (Istimara)","Inspection (Fahas)","Traffic fine","Car wash","Toll & parking","Other"];
const COST_TYPES=["Monthly installment","Insurance","Rent","GPS tracking","Parking","Other"];
const PAID_BY=["Petty cash","Fuel card","Company bank","Driver paid","On credit"];
const FUELS=["Petrol 91","Petrol 95","Diesel","Electric"];
const fleetMgr=()=>isAdmin()||(!!S.me&&S.fleet.cfg.incharge===S.me.empId);
const fleetSee=()=>!!S.cloud&&(fleetMgr()||isApprover());
const fRows=k=>S.fleet.rows.filter(r=>r.kind===k).map(r=>r.data);
const vehs=all=>fRows("vehicle").filter(v=>all||v.active!==false).sort((a,b)=>a.name.localeCompare(b.name));
const vehOf=id=>fRows("vehicle").find(v=>v.id===id)||{id,name:"?"};
const vName=v=>v.name+(v.plate?" · "+v.plate:"");
const fAssigns=id=>fRows("assign").filter(a=>a.veh===id).sort((a,b)=>b.from.localeCompare(a.from)||String(b.at).localeCompare(String(a.at)));
const driverOn=(id,d)=>fAssigns(id).find(a=>a.from<=d&&(!a.to||d<=a.to))||null;
const num=x=>x===""||x==null?null:+x;
const addD=(d,n)=>new Date(Date.parse(d+"T00:00:00Z")+n*864e5).toISOString().slice(0,10);
const logKm=l=>num(l.kmStart)!=null&&num(l.kmEnd)!=null?r2(l.kmEnd-l.kmStart):0;
const logHrs=l=>{ if(!l.out||!l.in) return 0; const m=t=>+t.slice(0,2)*60+ +t.slice(3,5); let x=m(l.in)-m(l.out); if(x<0) x+=1440; return x/60; };
/* the week runs Saturday to Friday, because Friday is the rest day */
function fRange(view,d){ if(view==="day") return [d,d]; if(view==="month"){const m=monthOf(d);return [m+"-01",m+"-"+dimOf(m)];} const a=addD(d,-((dowOf(d)+1)%7)); return [a,addD(a,6)]; }
const fDate=d=>d.slice(8).replace(/^0/,"")+" "+mLabel(d.slice(0,7))+" "+d.slice(0,4);
const fLabel=(view,a,b)=>view==="month"?mLabel(monthOf(a),true):view==="day"?fDate(a):fDate(a)+" – "+fDate(b);
/* fixed cost for a period: a full month carries the full monthly amount; a yearly amount is spread over 12 months; days carry their share */
function fixedIn(c,a,b){
  let t=0; const f=monthOf(c.from), u=c.until?monthOf(c.until):"9999-12";
  for(let m=monthOf(a);m<=monthOf(b);m=shiftM(m,1)){ if(m<f||m>u) continue; const s=m+"-01",e=m+"-"+dimOf(m), x=a>s?a:s, y=b<e?b:e, n=(Date.parse(y)-Date.parse(x))/864e5+1; t+=(c.every==="year"?c.amount/12:+c.amount)*n/dimOf(m); }
  return t;
}
function fleetSum(a,b,id){
  const ok=r=>(!id||r.veh===id), L=fRows("log").filter(l=>ok(l)&&l.day>=a&&l.day<=b), X=fRows("exp").filter(e=>ok(e)&&e.day>=a&&e.day<=b);
  const t={n:L.length,km:0,hours:0,litres:0,fuel:0,other:0,fixed:0}; L.forEach(l=>{t.km+=logKm(l);t.hours+=logHrs(l);t.litres+=+l.litres||0;t.fuel+=+l.fuel||0;}); X.forEach(e=>t.other+=+e.amount||0);
  fRows("cost").filter(ok).forEach(c=>t.fixed+=r2(fixedIn(c,a,b)));
  ["km","litres","fuel","other","fixed"].forEach(k=>t[k]=r2(t[k])); t.total=r2(t.fuel+t.other+t.fixed); t.kml=t.km&&t.litres?t.km/t.litres:0; return t;
}
const lastKm=(id,d,skip)=>{const L=fRows("log").filter(l=>l.veh===id&&l.id!==skip&&l.day<=d&&(num(l.kmEnd)??num(l.kmStart))!=null).map(l=>num(l.kmEnd)??num(l.kmStart)); return L.length?Math.max(...L):num(vehOf(id).km);};
/* kilometres that nobody logged between two entries, or a reading that goes backwards */
function kmGap(l){ if(num(l.kmStart)==null) return null; const P=fRows("log").filter(x=>x.veh===l.veh&&x.id!==l.id&&num(x.kmEnd)!=null&&(x.day<l.day||(x.day===l.day&&String(x.out||"")<String(l.out||"")))).sort((a,b)=>b.day.localeCompare(a.day)||String(b.out||"").localeCompare(String(a.out||"")))[0]; if(!P) return null; return r2(l.kmStart-P.kmEnd)||null; }

/* ---------- loading: quick check first, full read only when something changed ---------- */
async function loadFleet(force){
  const F=S.fleet; F.d=F.d||attToday();
  if(!fleetSee()){ F.rows=[]; F.state="none"; return; }
  if(!force&&F.state==="ok"&&S.tab!=="fleet") return;
  const first=shiftM(monthOf(attToday()),-5)+"-01", want=shiftM(monthOf(F.d),-1)+"-01", from=want<first?want:first, sb=CLOUD.sb;
  try{
    const p=await sb.from("fleet").select("updated_at",{count:"exact"}).order("updated_at",{ascending:false}).limit(1); if(p.error) throw p.error;
    const rev=(p.count||0)+"|"+((p.data[0]||{}).updated_at||"")+"|"+from; if(rev===F.rev&&F.state==="ok"&&!force) return;
    const all=async q=>{const out=[];for(let i=0;;i+=1000){const {data,error}=await q().order("id").range(i,i+999);if(error)throw error;out.push(...data);if(data.length<1000)return out;}};
    const [A,B]=await Promise.all([all(()=>sb.from("fleet").select("id,kind,data").in("kind",["vehicle","assign","cost"])),all(()=>sb.from("fleet").select("id,kind,data").in("kind",["log","exp"]).gte("day",from))]);
    if(fleetMgr()&&!isAdmin()){ const r=await sb.rpc("fleet_people"); if(r.error) throw r.error; F.people=r.data||[]; }
    F.rows=A.concat(B); F.rev=rev; F.state="ok";
  }catch(e){ if(/PGRST205|42P01/.test(e.code||"")||/could not find the table|does not exist/i.test(e.message||"")) F.state="setup"; else { console.warn("fleet",e); if(F.state!=="ok") F.state="error"; } }
}
const fPeople=()=>isAdmin()?Object.values(S.roster).filter(p=>p.active!==false).sort((a,b)=>a.name.localeCompare(b.name)):S.fleet.people;
async function fSave(kind,o){ const sb=CLOUD.sb; const r=o.id?await sb.from("fleet").update({data:o}).eq("id",o.id).select("id"):await sb.from("fleet").insert({id:uuid(),kind,data:o}).select("id"); if(r.error) throw new Error(CLOUD.friendly(r.error)); if(!r.data.length) throw new Error("Only the fleet in-charge or the admin can do this"); await loadFleet(true); }
async function fDel(id){ const r=await CLOUD.sb.from("fleet").delete().eq("id",id).select("id"); if(r.error) throw new Error(CLOUD.friendly(r.error)); if(!r.data.length) throw new Error("Only the fleet in-charge or the admin can do this"); await loadFleet(true); }

/* ---------- form helpers ---------- */
const fl=(t,el)=>h("div",{style:"min-width:0"},h("label",{text:t}),el), two=(...x)=>h("div",{class:"row",style:"flex-wrap:nowrap;align-items:flex-end"},...x);
const inN=(o,k,ph)=>h("input",{type:"number",inputmode:"decimal",step:"0.01",min:"0",value:o[k]??"",placeholder:ph||"",oninput:e=>o[k]=e.target.value});
const inT=(o,k,ph)=>h("input",{value:o[k]||"",placeholder:ph||"",dir:"auto",oninput:e=>o[k]=e.target.value});
const inD=(o,k,on)=>h("input",{type:"date",value:o[k]||"",oninput:e=>{o[k]=e.target.value;on&&on();}});
const inC=(o,k)=>h("input",{type:"time",value:o[k]||"",oninput:e=>o[k]=e.target.value});
const inS=(o,k,L,on,empty)=>h("select",{onchange:e=>{o[k]=e.target.value;on&&on();}},empty?h("option",{value:"",text:empty}):null,L.map(x=>Array.isArray(x)?x:[x,x]).map(([v,t])=>h("option",{value:v,text:t,selected:o[k]===v})));
const vPick=(o,on)=>inS(o,"veh",vehs().concat(o.veh&&vehOf(o.veh).active===false?[vehOf(o.veh)]:[]).map(v=>[v.id,vName(v)]),on,"– choose –");
/* a team member, or any other person by name */
function driverPick(o){
  const box=h("div"), L=fPeople(); if(o.emp&&!L.some(p=>p.id===o.emp)) L.push({id:o.emp,name:o.name});
  const draw=()=>{const other=!o.emp&&(o.other||!!o.name); box.replaceChildren(h("select",{"aria-label":"Driver",onchange:e=>{const v=e.target.value;o.other=v==="*";o.emp=v==="*"?"":v;o.name=v&&v!=="*"?L.find(p=>p.id===v).name:"";draw();}},h("option",{value:"",text:"No driver"}),L.map(p=>h("option",{value:p.id,text:p.name,selected:o.emp===p.id})),h("option",{value:"*",text:"Other person (not in the app)",selected:other})),
    ...(other?[h("input",{style:"margin-top:8px",placeholder:"Driver name",dir:"auto",value:o.name||"",oninput:e=>o.name=e.target.value})]:[]));};
  draw(); box.redraw=draw; return box;
}
function fForm(title,body,o,kind,check,delOk){
  const err=errBox(); const bg=modal(title,[...body.filter(Boolean),err,foot(delOk?h("button",{class:"btn red",style:"flex:0 0 auto",onclick:()=>confirmBox("Delete this entry?","It is removed for everyone. The old values stay in Activity.","Delete",async()=>{try{await fDel(o.id);bg.remove();toast("Deleted.");render();}catch(e){showErr(err,e.message);}},true)},"Delete"):null,
    h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>bg.remove()},"Cancel"),
    h("button",{class:"btn",style:"flex:0 0 auto",onclick:async e=>{const m=check(o); if(m) return showErr(err,m); const b=e.target; b.disabled=true; const c={...o}; delete c.other;
      try{ await fSave(kind,c); bg.remove(); toast("Saved."); render(); }catch(z){ b.disabled=false; showErr(err,z.message||String(z)); }}},"Save"))]); return bg;
}
const futureDay=d=>!d?"Enter the date":d>attToday()?"The date is in the future":"";

/* ---------- entries ---------- */
function logModal(l,veh,day){
  const o=l?{...l}:{veh:veh||"",day:day||(S.fleet.d>attToday()?attToday():S.fleet.d)||attToday(),emp:"",name:"",out:"",in:"",kmStart:"",kmEnd:"",place:"",litres:"",fuel:"",paid:"",note:""};
  const km0=inN(o,"kmStart"), info=h("div",{class:"muted",style:"margin-top:6px"}), dp=driverPick(o); let touched=!!l; km0.addEventListener("input",()=>touched=true);
  const auto=()=>{ if(!o.veh||!o.day) return; const k=lastKm(o.veh,o.day,o.id); info.textContent=k!=null?"Last reading: "+k.toLocaleString("en-US")+" km":""; if(l) return; const a=driverOn(o.veh,o.day); o.emp=a?a.emp:"";o.name=a?a.name:"";o.other=false;dp.redraw(); if(!touched){o.kmStart=k??"";km0.value=o.kmStart;} };
  fForm(l?"Daily log":"Add daily log",[fl("Vehicle",vPick(o,auto)),fl("Date",inD(o,"day",auto)),fl("Driver",dp),two(fl("Time out",inC(o,"out")),fl("Time in",inC(o,"in"))),
    two(fl("Km at start",km0),fl("Km at end",inN(o,"kmEnd"))),info,fl("Project / place",inT(o,"place","e.g. Ras Al Khair")),two(fl("Fuel, litres",inN(o,"litres")),fl("Fuel, amount SAR",inN(o,"fuel"))),fl("Paid by",inS(o,"paid",PAID_BY,null,"– choose –")),fl("Note (optional)",inT(o,"note"))],o,"log",
    x=>!x.veh?"Choose the vehicle":futureDay(x.day)||(num(x.kmStart)!=null&&num(x.kmEnd)!=null&&+x.kmEnd<+x.kmStart?"The end reading is lower than the start reading":num(x.kmEnd)!=null&&num(x.kmStart)==null?"Enter the km at start":+x.litres>0&&!(+x.fuel>0)?"Enter the fuel amount":!x.out&&num(x.kmStart)==null&&!(+x.fuel>0)?"Enter the times, the km or the fuel":""),!!l);
  auto();
}
function expModal(e,veh){
  const o=e?{...e}:{veh:veh||"",day:attToday(),type:EXP_TYPES[0],amount:"",paid:"",note:""};
  fForm(e?"Vehicle expense":"Add vehicle expense",[fl("Vehicle",vPick(o)),fl("Date",inD(o,"day")),fl("Type",inS(o,"type",EXP_TYPES)),fl("Amount, SAR",inN(o,"amount")),fl("Paid by",inS(o,"paid",PAID_BY,null,"– choose –")),fl("Note (optional)",inT(o,"note"))],o,"exp",x=>!x.veh?"Choose the vehicle":futureDay(x.day)||(+x.amount>0?"":"Enter the amount"),!!e);
}
function costModal(c,veh){
  const o=c?{...c}:{veh:veh||"",type:COST_TYPES[0],amount:"",every:"month",from:attToday().slice(0,8)+"01",until:"",note:""};
  const ev=inS(o,"every",[["month","Every month"],["year","Every year"]]);
  fForm(c?"Installment / fixed cost":"Add installment / fixed cost",[fl("Vehicle",vPick(o)),fl("Type",inS(o,"type",COST_TYPES,()=>{ if(!c){o.every=o.type==="Insurance"?"year":"month";ev.value=o.every;} })),two(fl("Amount, SAR",inN(o,"amount")),fl("Paid",ev)),two(fl("First month",inD(o,"from")),fl("Last month (optional)",inD(o,"until"))),fl("Bank / company / note",inT(o,"note")),
    h("div",{class:"muted",style:"margin-top:8px",text:"It is added to every month by itself. A yearly amount is spread over 12 months."})],o,"cost",x=>!x.veh?"Choose the vehicle":!x.from?"Enter the date":!(+x.amount>0)?"Enter the amount":x.until&&x.until<x.from?"The end date is before the start date":"",!!c);
}
function vehEdit(v){
  const o=v?{...v}:{type:"Pickup",name:"",plate:"",fuelType:FUELS[0],km:"",regExp:"",insExp:"",fahasExp:"",active:true};
  const bg=fForm(v?"Edit vehicle":"Add vehicle",[two(fl("Type",inS(o,"type",VTYPES)),fl("Fuel type",inS(o,"fuelType",FUELS))),fl("Vehicle name and model",inT(o,"name","e.g. Toyota Hilux 2022")),two(fl("Plate no.",inT(o,"plate")),fl("Km reading now",inN(o,"km"))),fl("Registration (Istimara) expiry",inD(o,"regExp")),fl("Insurance expiry",inD(o,"insExp")),fl("Inspection (Fahas) expiry",inD(o,"fahasExp")),
    v?h("label",{style:"display:flex;gap:10px;align-items:center;margin-top:14px"},h("input",{type:"checkbox",checked:o.active!==false,style:"width:22px;height:22px;flex:0 0 auto",onchange:e=>o.active=e.target.checked}),"In use"):null],o,"vehicle",x=>{ x.name=(x.name||"").trim(); x.plate=(x.plate||"").trim(); if(x.name.length<2) return "Enter the vehicle name"; const k=s=>String(s||"").replace(/\s/g,"").toUpperCase(); return x.plate&&vehs(true).some(y=>y.id!==x.id&&k(y.plate)===k(x.plate))?"This plate is already in the list":""; },!!v&&isAdmin()); return bg;
}
function pasteVeh(){
  let txt=""; const err=errBox();
  const bg=modal("Paste vehicles",[h("div",{class:"muted",style:"margin-bottom:8px",text:"One vehicle per line: Type, Name, Plate"}),h("textarea",{rows:8,dir:"auto",placeholder:"Pickup, Toyota Hilux 2022, ABC 1234",oninput:e=>txt=e.target.value}),err,foot(h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>bg.remove()},"Cancel"),h("button",{class:"btn",style:"flex:0 0 auto",onclick:async e=>{
    const k=s=>String(s||"").replace(/\s/g,"").toUpperCase(), have=new Set(vehs(true).map(v=>k(v.plate)||k(v.name)));
    const L=txt.split(/\r?\n/).map(x=>x.split(/[,;\t،]/).map(y=>y.trim())).filter(x=>x[0]).map(x=>{const t=VTYPES.find(y=>k(y)===k(x[0]));return t?{type:t,name:x[1]||"",plate:x[2]||""}:{type:"Other",name:x[0],plate:x[1]||""};}).filter(v=>v.name.length>1&&!have.has(k(v.plate)||k(v.name)));
    if(!L.length) return showErr(err,"No new vehicles found. Write one per line: Type, Name, Plate"); e.target.disabled=true;
    const r=await CLOUD.sb.from("fleet").insert(L.map(v=>({id:uuid(),kind:"vehicle",data:{...v,fuelType:/truck/i.test(v.type)?"Diesel":FUELS[0],km:"",regExp:"",insExp:"",fahasExp:"",active:true}}))); if(r.error){e.target.disabled=false;return showErr(err,CLOUD.friendly(r.error));}
    await loadFleet(true); bg.remove(); toast(L.length+" vehicles added."); render(); }},"Add vehicles"))]);
}
function assignModal(v){
  const cur=fAssigns(v.id).find(a=>!a.to), o={emp:"",name:"",from:attToday()}, err=errBox();
  const bg=modal("Change driver – "+vName(v),[h("div",{class:"muted"},cur?"Now with "+cur.name+" since "+cur.from:"No driver now"),fl("New driver",driverPick(o)),fl("From date",inD(o,"from")),err,foot(h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>bg.remove()},"Cancel"),h("button",{class:"btn",style:"flex:0 0 auto",onclick:async e=>{
    if(!o.from) return showErr(err,"Enter the date"); if(o.other&&o.name.trim().length<2) return showErr(err,"Enter the driver name"); if(!o.name&&!cur) return showErr(err,"Choose the driver"); if(cur&&o.name&&cur.name===o.name) return showErr(err,"This person already has the vehicle"); e.target.disabled=true;
    const r=await CLOUD.sb.rpc("fleet_assign",{p_veh:v.id,p_emp:o.emp||"",p_name:o.name.trim(),p_from:o.from}); if(r.error){e.target.disabled=false;return showErr(err,CLOUD.friendly(r.error));}
    await loadFleet(true); bg.remove(); toast("Saved."); render(); }},"Save"))]);
}
const DOCS=[["regExp","Registration (Istimara)"],["insExp","Insurance"],["fahasExp","Inspection (Fahas)"]];
const docFlags=v=>DOCS.filter(([k])=>v[k]&&v[k]<=addD(attToday(),30)).map(([k,t])=>h("span",{class:"flag "+(v[k]<attToday()?"hard":""),text:t+(v[k]<attToday()?" expired ":" expires ")+v[k]}));
const payLeft=c=>{ if(!c.until||c.every==="year") return ""; const [y,m]=attToday().split("-").map(Number),[a,b]=c.until.split("-").map(Number),f=c.from>attToday()?c.from.split("-").map(Number):[y,m]; const n=(a-f[0])*12+b-f[1]+1; return n>0?n+" payments left":"Finished"; };
function vehModal(v){
  const M=fleetMgr(), C=fRows("cost").filter(c=>c.veh===v.id), A=fAssigns(v.id), go=f=>()=>{bg.remove();f();}, line=(a,b,on)=>h("div",{class:"sumrow",style:"align-items:center"+(on?";cursor:pointer":""),onclick:on||null},h("span",{},a),h("b",{style:"text-align:end"},b));
  const bg=modal(vName(v),[line("Type",v.type),line("Fuel type",v.fuelType||"–"),line("Last km reading",(k=>k!=null?k.toLocaleString("en-US"):"–")(lastKm(v.id,"9999"))),...DOCS.map(([k,t])=>line(t+" expiry",v[k]||"Not set")),
    h("h2",{style:"font-size:15px;margin:18px 0 4px",text:"Installments and fixed costs"}),...(C.length?C.map(c=>line(h("span",{},h("span",{text:c.type}),h("div",{class:"muted"},h("span",{text:c.every==="year"?"Every year":"Every month"}),payLeft(c)?" · ":"",h("span",{text:payLeft(c)}),c.note?" · "+c.note:"")),money(c.amount),M?go(()=>costModal(c)):null)):[h("div",{class:"muted",text:"None yet."})]),
    h("h2",{style:"font-size:15px;margin:18px 0 4px",text:"Who had it"}),...(A.length?A.map(a=>line(a.name,a.from+" – "+(a.to||"now"),isAdmin()?()=>confirmBox("Delete this driver record?",a.name+" · "+a.from,"Delete",async()=>{try{await fDel(a.id);bg.remove();render();}catch(e){toast(e.message,true);}},true):null)):[h("div",{class:"muted",text:"No driver yet."})]),
    M?h("div",{class:"row",style:"margin-top:16px"},[["Change driver",()=>assignModal(v)],["Add fixed cost",()=>costModal(null,v.id)],["Edit vehicle",()=>vehEdit(v)]].map(([t,f])=>h("button",{class:"btn sec",style:"flex:1 1 auto",onclick:go(f)},t))):null].filter(Boolean));
}

/* ---------- screen ---------- */
function viewFleet(){
  const F=S.fleet, M=fleetMgr();
  if(F.state==="setup") return isAdmin()?fleetSetup():h("div",{class:"card muted"},"Fleet is not switched on yet. The admin has one step left.");
  if(F.state!=="ok") return h("div",{class:"card"},h("div",{text:F.state==="load"?"Loading…":"Could not load the fleet."}),h("button",{class:"btn",style:"margin-top:10px",onclick:async()=>{await loadFleet(true);render();}},"Try again"));
  const V=vehs(); if(!V.length&&!vehs(true).length) return h("div",{},vehListCard(),inchargeCard());
  const [a,b]=fRange(F.view,F.d), t=fleetSum(a,b), tdy=attToday(), go=d=>async()=>{F.d=d;await loadFleet();render();}, step=n=>F.view==="month"?shiftM(monthOf(F.d),n)+"-01":addD(F.d,n*(F.view==="week"?7:1));
  const head=h("div",{class:"card"},h("div",{style:"display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between"},h("div",{class:"pills"},[["day","Day"],["week","Week"],["month","Month"]].map(([k,x])=>h("button",{class:"pill"+(F.view===k?" on":""),onclick:()=>{F.view=k;if(F.d>tdy)F.d=tdy;render();}},x))),
      h("div",{style:"display:flex;gap:6px;align-items:center;direction:ltr"},h("button",{class:"iconbtn",title:"Earlier",onclick:go(step(-1))},"‹"),h("b",{dir:"auto",style:"min-width:120px;text-align:center",text:fLabel(F.view,a,b)}),h("button",{class:"iconbtn",title:"Later",disabled:fRange(F.view,step(1))[0]>tdy,onclick:go(step(1))},"›"))),
    M?h("div",{class:"row",style:"margin-top:14px"},h("button",{class:"btn",style:"flex:1 1 130px",onclick:()=>logModal(null)},"+ Daily log"),h("button",{class:"btn sec",style:"flex:1 1 130px",onclick:()=>expModal(null)},"+ Expense"),h("button",{class:"btn sec",style:"flex:1 1 130px",onclick:()=>costModal(null)},"+ Installment / insurance")):null);
  const kp=h("div",{class:"kpis",style:"grid-template-columns:repeat(auto-fit,minmax(140px,1fr))"},[[money(t.total),"Total cost, SAR"],[money(t.fuel),"Fuel, SAR"],[money(t.other),"Other expenses, SAR"],[money(t.fixed),"Installments & fixed, SAR"],[t.litres.toLocaleString("en-US"),"Litres"],[t.km.toLocaleString("en-US"),"Km"],[t.kml?t.kml.toFixed(1):"–","Km per litre"],[t.km?money(t.total/t.km):"–","Cost per km, SAR"]].map(([v,x])=>h("div",{class:"kpi"},h("b",{style:"font-size:20px",text:v}),h("span",{text:x}))));
  return h("div",{},head,kp,sheetCard(a,b),F.view==="day"?null:byVehCard(a,b),trendCard("week"),trendCard("month"),vehListCard(),inchargeCard(),
    h("div",{class:"muted",style:"margin:4px 2px",text:"Fleet figures are for control only. They do not change petty cash balances or Wafeq."}));
}
const thR=(L,n)=>h("thead",{},h("tr",{},L.map((t,i)=>h("th",{text:t,class:i>=n?"num":"",style:i?"":stick})))), tdN=(v,b)=>h("td",{class:"num",style:"white-space:nowrap"+(b?";font-weight:700":""),text:v}), dash0=x=>x?money(x):"–", kmT=x=>x?x.toLocaleString("en-US"):"–";
function sheetCard(a,b){
  const F=S.fleet, M=fleetMgr(), day=F.view==="day", tdy=attToday();
  const L=fRows("log").filter(l=>l.day>=a&&l.day<=b).map(l=>({l,d:l.day})).concat(fRows("exp").filter(e=>e.day>=a&&e.day<=b).map(e=>({e,d:e.day}))).sort((x,y)=>y.d.localeCompare(x.d)||vehOf((x.l||x.e).veh).name.localeCompare(vehOf((y.l||y.e).veh).name)||String((x.l||{}).out||"99").localeCompare(String((y.l||{}).out||"99")));
  const none=day?vehs().filter(v=>!L.some(x=>x.l&&x.l.veh===v.id)):[], veh=v=>h("td",{style:stick+"min-width:120px"},h("b",{text:v.name}),h("div",{class:"muted",text:v.plate||""}));
  const row=x=>{ const r=x.l||x.e, v=vehOf(r.veh), on=M?()=>x.l?logModal(x.l):expModal(x.e):null, g=x.l?kmGap(x.l):null, dr=x.l?r.name:(driverOn(r.veh,r.day)||{}).name;
    return h("tr",{style:on?"cursor:pointer":"",onclick:on},veh(v),day?null:h("td",{style:"white-space:nowrap",text:r.day}),h("td",{style:"min-width:140px"},dr||"–",x.l?(r.place?h("div",{class:"muted",text:r.place}):null):h("div",{class:"muted"},h("span",{text:r.type}),r.note?" · "+r.note:""),g?h("div",{},h("span",{class:"flag "+(g<0?"hard":""),text:g>0?g.toLocaleString("en-US")+" km not logged before this":"Start is below the last reading"})):null),
      tdN(x.l&&r.out||"–"),tdN(x.l?(r.in||(r.out&&r.day===tdy?"Out now":"–")):"–"),tdN(x.l&&logHrs(r)?hm(logHrs(r)):"–"),tdN(x.l?kmT(logKm(r)):"–"),tdN(x.l&&+r.litres?(+r.litres).toLocaleString("en-US"):"–"),tdN(x.l?dash0(+r.fuel):"–"),tdN(x.e?money(r.amount):"–")); };
  const t=fleetSum(a,b);
  return h("div",{class:"card"},h("h2",{},"Daily log sheet",h("span",{class:"hint",text:day?(vehs().length-none.length)+" of "+vehs().length+" vehicles filled":L.length+" entries"})),
    L.length||none.length?h("div",{class:"tbl-wrap"},h("table",{},thR(["Vehicle",...(day?[]:["Date"]),"Driver","Out","In","Hours","Km","Litres","Fuel","Other"],day?2:3),h("tbody",{},none.map(v=>h("tr",{style:M?"cursor:pointer":"",onclick:M?()=>logModal(null,v.id,F.d):null},veh(v),h("td",{style:"min-width:140px"},(driverOn(v.id,F.d)||{}).name||"No driver",h("div",{},h("span",{class:"chip submitted",text:"Not filled"}))),h("td",{colspan:7,class:"num"},M?h("button",{class:"btn sec sm"},"Fill now"):"–"))),L.map(row),
      L.length?h("tr",{},h("td",{style:stick+"font-weight:700",text:"Total"}),day?null:h("td"),h("td"),h("td"),h("td"),tdN(t.hours?hm(t.hours):"–",1),tdN(kmT(t.km),1),tdN(kmT(t.litres),1),tdN(dash0(t.fuel),1),tdN(dash0(t.other),1)):null))):h("div",{class:"muted",text:"No entries in this period."}),
    h("div",{class:"row",style:"margin-top:12px"},h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>fleetExcel(monthOf(F.d))},"Download Excel for the month")));
}
function byVehCard(a,b){
  const R=vehs(true).map(v=>({v,t:fleetSum(a,b,v.id)})).filter(o=>o.v.active!==false||o.t.total||o.t.n).sort((x,y)=>y.t.total-x.t.total), T=fleetSum(a,b), cells=(t,x)=>[tdN(t.n||"–",x),tdN(kmT(t.km),x),tdN(kmT(t.litres),x),tdN(t.kml?t.kml.toFixed(1):"–",x),tdN(dash0(t.fuel),x),tdN(dash0(t.other),x),tdN(dash0(t.fixed),x),tdN(money(t.total),1)];
  return h("div",{class:"card"},h("h2",{},"Cost by vehicle"),h("div",{class:"tbl-wrap"},h("table",{},thR(["Vehicle","Trips","Km","Litres","Km/L","Fuel","Other","Fixed","Total"],1),h("tbody",{},R.map(o=>h("tr",{style:"cursor:pointer",onclick:()=>vehModal(o.v)},h("td",{style:stick+"min-width:120px"},h("b",{text:o.v.name}),h("div",{class:"muted",text:(driverOn(o.v.id,b<attToday()?b:attToday())||{}).name||"No driver"})),...cells(o.t))),h("tr",{},h("td",{style:stick+"font-weight:700",text:"Total"}),...cells(T,1))))));
}
function trendCard(kind){
  const tdy=attToday(), R=[...Array(kind==="week"?8:6)].map((_,i)=>{const [a,b]=kind==="week"?fRange("week",addD(tdy,-7*i)):fRange("month",shiftM(monthOf(tdy),-i)+"-01");return {a,b,t:fleetSum(a,b)};}), mx=Math.max(1,...R.map(r=>r.t.total));
  const sg=(v,c)=>h("i",{style:`display:block;height:8px;width:${v/mx*100}%;background:${c}`}), lg=[["Fuel","var(--c1)"],["Other","var(--warn)"],["Fixed","var(--faint)"]];
  return h("div",{class:"card"},h("h2",{},kind==="week"?"Spend by week":"Spend by month",h("span",{class:"hint",style:"display:flex;gap:10px"},lg.map(([t,c])=>h("span",{style:"display:inline-flex;gap:5px;align-items:center"},h("i",{style:`width:9px;height:9px;border-radius:3px;background:${c}`}),h("span",{text:t}))))),
    R.map(r=>h("div",{style:"padding:8px 0;cursor:pointer;border-bottom:1px solid var(--line2)",onclick:()=>{S.fleet.view=kind;S.fleet.d=r.b>tdy?tdy:r.b;render();window.scrollTo(0,0);}},h("div",{style:"display:flex;justify-content:space-between;gap:10px;font-size:13.5px"},h("span",{text:fLabel(kind,r.a,r.b)}),h("b",{class:"num",text:money(r.t.total)})),h("div",{style:"display:flex;border-radius:4px;overflow:hidden;margin-top:6px;background:var(--line2)"},sg(r.t.fuel,"var(--c1)"),sg(r.t.other,"var(--warn)"),sg(r.t.fixed,"var(--faint)")))));
}
function vehListCard(){
  const M=fleetMgr(), L=vehs(true).sort((a,b)=>(a.active===false)-(b.active===false));
  return h("div",{class:"card"},h("h2",{},"Vehicles and drivers",h("span",{class:"hint",text:vehs().length+" in use"})),L.length?null:h("div",{class:"muted",style:"margin-bottom:10px",text:M?"Add your cars, pickups and SUVs first. Then choose who has each one.":"No vehicles yet."}),
    L.map(v=>{const d=fAssigns(v.id).find(a=>!a.to);return h("div",{class:"sumrow",style:"align-items:center;cursor:pointer;min-height:48px"+(v.active===false?";opacity:.55":""),onclick:()=>vehModal(v)},h("span",{style:"min-width:0"},h("b",{text:v.name}),h("div",{class:"muted"},h("span",{text:v.type}),v.plate?" · "+v.plate:""),v.active===false?h("span",{class:"chip",text:"Not in use"}):docFlags(v)),h("span",{style:"text-align:end"},h("b",{text:d?d.name:"No driver"}),d?h("div",{class:"muted",style:"white-space:nowrap",text:"since "+d.from}):null));}),
    M?h("div",{class:"row",style:"margin-top:14px"},h("button",{class:"btn",style:"flex:0 0 auto",onclick:()=>vehEdit(null)},"+ Add vehicle"),h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:pasteVeh},"Paste vehicles")):null);
}
function inchargeCard(){
  if(!isAdmin()) return null; const id=S.fleet.cfg.incharge||"";
  return h("div",{class:"card"},h("h2",{},"Person in charge",h("span",{class:"hint",text:"admin only"})),h("div",{class:"muted",style:"margin-bottom:8px",text:"This person gets the Fleet tab: adds vehicles, drivers, daily logs and expenses. Approvers can only look. Other employees do not see it."}),
    h("select",{"aria-label":"Person in charge",onchange:async e=>{const v=e.target.value;const {error}=await CLOUD.sb.from("settings").upsert({id:"fleet",data:{incharge:v}});if(error)return toast(CLOUD.friendly(error),true);S.fleet.cfg={incharge:v};toast(v?nm(v)+" is now in charge of the fleet.":"Nobody is in charge now.");render();}},h("option",{value:"",text:"Nobody (only me)"}),Object.values(S.roster).filter(p=>p.active!==false&&p.role!=="admin").sort((a,b)=>a.name.localeCompare(b.name)).map(p=>h("option",{value:p.id,text:p.name,selected:p.id===id}))));
}
function fleetSetup(){
  const F=S.fleet; if(!F.sql) fetch("js/fleet.sql").then(r=>r.ok?r.text():"").then(t=>{F.sql=t;if(S.tab==="fleet")render(true);}).catch(()=>{});
  const ref=(/^https:\/\/([a-z0-9]+)\.supabase\.co/.exec(CLOUD.url)||[])[1];
  return h("div",{class:"card",style:"max-width:800px"},h("h2",{text:"Switch on the fleet"}),h("ol",{style:"margin:0 0 14px;padding-left:20px;line-height:1.9"},["Copy the database update.","Open Supabase, paste it into the empty query and press Run.","Come back here and press Check again."].map(t=>h("li",{text:t}))),
    h("div",{class:"row"},h("button",{class:"btn",style:"flex:0 0 auto",disabled:!F.sql,onclick:async()=>{try{await navigator.clipboard.writeText(F.sql);S.msg={t:"Copied. Now open Supabase and paste it."};render();}catch(e){toast("Copy failed. Open js/fleet.sql on GitHub and copy it there.",true);}}},F.sql?"1. Copy the update":"Loading…"),
      h("a",{class:"btn sec",style:"flex:0 0 auto;padding:10px 6px",target:"_blank",rel:"noopener",href:"https://supabase.com/dashboard/project/"+(ref||"_")+"/sql/new"},"2. Open Supabase"),
      h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:async()=>{await loadFleet(true);S.msg=null;render();if(F.state==="setup")toast("The update is not in the database yet.",true);else toast("Fleet is on.");}},"3. Check again")),
    h("div",{class:"muted",style:"margin-top:12px",text:"It only adds things. Your receipts, deposits, attendance, team and PINs stay as they are."}));
}

/* ---------- Excel: company format, live formulas ---------- */
async function fleetExcel(m){
  try{ if(!window.ExcelJS) await loadScript("https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js"); saveBlob("Fleet_"+m+".xlsx",new Blob([await fleetBook(m).xlsx.writeBuffer()],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"})); }
  catch(e){ toast("Could not make the Excel file ("+(e.message||e)+")",true); }
}
function fleetBook(m){
  const {wb,sheet,xd,NF,tag}=houseBook(m), a=m+"-01", b=m+"-"+dimOf(m), DF="d-mmm-yy", n=x=>num(x), S1=(l,c)=>`SUM(${c}16:${c}${l})`;
  const V=vehs(true).map(v=>({v,t:fleetSum(a,b,v.id)})).filter(o=>o.v.active!==false||o.t.total||o.t.n), T=fleetSum(a,b);
  const L=fRows("log").filter(l=>l.day>=a&&l.day<=b).sort((x,y)=>x.day.localeCompare(y.day)||String(x.out).localeCompare(String(y.out))), X=fRows("exp").filter(e=>e.day>=a&&e.day<=b).sort((x,y)=>x.day.localeCompare(y.day));
  const C=fRows("cost").map(c=>({c,x:r2(fixedIn(c,a,b))})).filter(o=>o.x), W=[]; for(let w=fRange("week",a)[0];w<=b;w=addD(w,7)){const s=w<a?a:w,e=addD(w,6)>b?b:addD(w,6);W.push([s,e,fleetSum(s,e)]);}
  const lg="'Daily Log "+tag+"'!", ex="'Expenses "+tag+"'!", fx="'Fixed Costs "+tag+"'!", eL=15+Math.max(1,L.length), eX=15+Math.max(1,X.length), eC=15+Math.max(1,C.length), si=(sh,k,v,e,r,res)=>({formula:`SUMIFS(${sh}$${v}$16:$${v}$${e},${sh}$${k}$16:$${k}$${e},$C${r})`,result:res});
  sheet("Fleet "+tag,"FLEET COST BY VEHICLE",[{h:"No.",w:6},{h:"Type",w:14},{h:"Vehicle",w:36},{h:"Driver",w:28},{h:"Km",w:12,fmt:NF,sum:1},{h:"Litres",w:12,fmt:NF,sum:1},{h:"Km per Litre",w:11,fmt:NF},{h:"Fuel",w:14,fmt:NF,sum:1},{h:"Other Expenses",w:14,fmt:NF,sum:1},{h:"Installments & Fixed",w:16,fmt:NF,sum:1},{h:"Total Cost",w:16,fmt:NF,sum:1,key:1}],
    V.map((o,i)=>{const r=16+i,t=o.t;return [i+1,o.v.type,vName(o.v),(driverOn(o.v.id,b<attToday()?b:attToday())||{}).name||"",si(lg,"C","I",eL,r,t.km),si(lg,"C","J",eL,r,t.litres),{formula:`IF(F${r}>0,E${r}/F${r},0)`,result:t.kml},si(lg,"C","K",eL,r,t.fuel),si(ex,"C","F",eX,r,t.other),si(fx,"C","I",eC,r,t.fixed),{formula:`H${r}+I${r}+J${r}`,result:t.total}];}),
    [["Fuel",l=>S1(l,"H"),T.fuel],["Other Expenses",l=>S1(l,"I"),T.other],["Installments & Fixed",l=>S1(l,"J"),T.fixed],["Total Cost",l=>S1(l,"K"),T.total]]);
  const bt=(sh,k,v,e,r,res)=>({formula:`SUMIFS(${sh}$${v}$16:$${v}$${e},${sh}$${k}$16:$${k}$${e},">="&B${r},${sh}$${k}$16:$${k}$${e},"<="&C${r})`,result:res});
  sheet("Weekly "+tag,"WEEKLY SPEND",[{h:"No.",w:6},{h:"From",w:13,fmt:DF},{h:"To",w:24,fmt:DF},{h:"Km",w:20,fmt:NF,sum:1},{h:"Litres",w:12,fmt:NF,sum:1},{h:"Fuel",w:14,fmt:NF,sum:1},{h:"Other Expenses",w:14,fmt:NF,sum:1},{h:"Installments & Fixed",w:16,fmt:NF,sum:1},{h:"Total Cost",w:16,fmt:NF,sum:1,key:1}],
    W.map(([s,e,t],i)=>{const r=16+i,q=`${fx}$I$16:$I$${eC}`;return [i+1,xd(s),xd(e),bt(lg,"B","I",eL,r,t.km),bt(lg,"B","J",eL,r,t.litres),bt(lg,"B","K",eL,r,t.fuel),bt(ex,"B","F",eX,r,t.other),{formula:`SUM(${q})*(C${r}-B${r}+1)/${dimOf(m)}`,result:t.fixed},{formula:`F${r}+G${r}+H${r}`,result:t.total}];}),[["Total Cost",l=>S1(l,"I"),T.total]]);
  sheet("Daily Log "+tag,"VEHICLE DAILY LOG",[{h:"No.",w:6},{h:"Date",w:13,fmt:DF},{h:"Vehicle",w:36},{h:"Driver",w:28},{h:"Time Out",w:9,mid:1},{h:"Time In",w:9,mid:1},{h:"Km Start",w:13,fmt:NF},{h:"Km End",w:13,fmt:NF},{h:"Km",w:11,fmt:NF,sum:1,key:1},{h:"Litres",w:11,fmt:NF,sum:1},{h:"Fuel",w:13,fmt:NF,sum:1,key:1},{h:"Paid By",w:15},{h:"Project / Place",w:26},{h:"Note",w:30}],
    L.map((l,i)=>[i+1,xd(l.day),vName(vehOf(l.veh)),l.name||"",l.out||"",l.in||"",n(l.kmStart),n(l.kmEnd),{formula:`IF(AND(G${16+i}<>"",H${16+i}<>""),H${16+i}-G${16+i},0)`,result:logKm(l)},n(l.litres),n(l.fuel),l.paid||"",l.place||"",l.note||""]),[["Km",l=>S1(l,"I"),T.km],["Litres",l=>S1(l,"J"),T.litres],["Fuel",l=>S1(l,"K"),T.fuel]]);
  sheet("Expenses "+tag,"VEHICLE EXPENSES",[{h:"No.",w:6},{h:"Date",w:13,fmt:DF},{h:"Vehicle",w:36},{h:"Driver",w:28},{h:"Type",w:26},{h:"Amount",w:15,fmt:NF,sum:1,key:1},{h:"Paid By",w:15},{h:"Note",w:36}],
    X.map((e,i)=>[i+1,xd(e.day),vName(vehOf(e.veh)),(driverOn(e.veh,e.day)||{}).name||"",e.type,n(e.amount),e.paid||"",e.note||""]),[["Other Expenses",l=>S1(l,"F"),T.other]]);
  sheet("Fixed Costs "+tag,"INSTALLMENTS, INSURANCE AND FIXED COSTS",[{h:"No.",w:6},{h:"Type",w:22},{h:"Vehicle",w:36},{h:"Bank / Company / Note",w:28},{h:"Amount",w:15,fmt:NF},{h:"Paid",w:10,mid:1},{h:"First Month",w:13,fmt:DF},{h:"Last Month",w:13,fmt:DF},{h:"Cost This Month",w:16,fmt:NF,sum:1,key:1}],
    C.map(({c,x},i)=>[i+1,c.type,vName(vehOf(c.veh)),c.note||"",n(c.amount),c.every==="year"?"Yearly":"Monthly",xd(c.from),c.until?xd(c.until):null,{formula:`ROUND(IF(F${16+i}="Yearly",E${16+i}/12,E${16+i}),2)`,result:x}]),[["Installments & Fixed",l=>S1(l,"I"),T.fixed]]);
  return wb;
}
