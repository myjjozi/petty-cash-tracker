/* Petty Cash Tracker – local storage, business rules, file exchange. MIT licensed.
   Everything lives in this browser (IndexedDB). There is no server. */
"use strict";

const APP_ID="petty-cash-tracker";
const STORES=["meta","claims","advances","roster","activity","audit","periods","blobs"];
const S={
  ready:false,volatile:false,cloud:false,cloudErr:null,cfg:null,me:null,
  claims:[],advances:[],roster:{},activity:[],audit:[],periods:{},
  tab:"",month:today().slice(0,7),msg:null,busy:false,draft:null,unlocked:false,
  att:{rows:[],pay:{},cfg:null,state:"load",month:"",sql:""},
  dash:{cat:null,model:null,line:null,emp:null,flag:null,basis:"all",allm:null},rec:{q:"",status:"all",month:"all",emp:"all",sel:new Set(),lim:60,busy:"",showLog:false},
  act:{who:"",action:"all"},led:{key:null},month_:{sel:null},
};

/* ---------- IndexedDB (with an in-memory fallback for private windows) ---------- */
let _db=null; const _mem={}; STORES.forEach(s=>_mem[s]=new Map());
const req=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
const idb={
  async open(){
    try{
      if(typeof indexedDB==="undefined") throw new Error("no indexedDB");
      _db=await new Promise((res,rej)=>{const r=indexedDB.open(APP_ID,1);
        r.onupgradeneeded=()=>{const d=r.result;for(const s of STORES) if(!d.objectStoreNames.contains(s)) d.createObjectStore(s,{keyPath:"id"});};
        r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);r.onblocked=()=>rej(new Error("blocked"));});
    }catch(e){_db=null;S.volatile=true;}
  },
  st(s,m){return _db.transaction(s,m).objectStore(s);},
  async all(s){if(S.cloud) return [];return _db?req(this.st(s,"readonly").getAll()):[..._mem[s].values()];},
  async get(s,id){if(S.cloud) return undefined;return _db?req(this.st(s,"readonly").get(id)):_mem[s].get(id);},
  async put(s,o){if(S.cloud) return CLOUD.put(s,o);if(_db) await req(this.st(s,"readwrite").put(o)); else _mem[s].set(o.id,o); return o;},
  async del(s,id){if(S.cloud) return CLOUD.del(s,id);if(_db) await req(this.st(s,"readwrite").delete(id)); else _mem[s].delete(id);},
  async clear(s){if(S.cloud) throw new Error("Not available in shared mode.");if(_db) await req(this.st(s,"readwrite").clear()); else _mem[s].clear();},
};

/* ---------- defaults & loading ---------- */
const DEFAULT_CATS=[["fuel","Fuel"],["office","Office supplies"],["repairs","Repairs & maintenance"],["food","Food & refreshments"],["transport","Transport & delivery"],["tools","Tools & small equipment"],["fees","Government fees"],["other","Other"]];
const defaultCfg=()=>({id:"cfg",company:"My Company",prefix:"PC",currency:"SAR",vatRate:0.15,enforceBalance:true,
  categories:DEFAULT_CATS.map(([id,name])=>({id,name,account:""})),models:[{id:"general",name:"General"}],paidThrough:"Petty Cash"});

async function loadAll(){
  await idb.open();
  const [meta,claims,adv,roster,act,audit,per]=await Promise.all(["meta","claims","advances","roster","activity","audit","periods"].map(s=>idb.all(s)));
  S.cfg=meta.find(m=>m.id==="cfg")||null; S.me=meta.find(m=>m.id==="me")||null;
  S.claims=claims; S.advances=adv; S.roster={}; roster.forEach(r=>S.roster[r.id]=r); S.activity=act; S.audit=audit; S.periods={}; per.forEach(p=>S.periods[p.id]=p);
  S.ready=true;
}
async function saveCfg(){await idb.put("meta",S.cfg);}
async function saveMe(){await idb.put("meta",S.me);}
function upsert(arr,o){const i=arr.findIndex(x=>x.id===o.id);if(i<0)arr.push(o);else arr[i]=o;return o;}
async function saveClaim(c){c.updatedAt=nowIso();upsert(S.claims,c);await idb.put("claims",c);return c;}
async function saveAdvance(a){upsert(S.advances,a);await idb.put("advances",a);return a;}
async function saveRoster(r){S.roster[r.id]=r;await idb.put("roster",r);return r;}
async function delClaim(id){S.claims=S.claims.filter(c=>c.id!==id);await idb.del("claims",id);}
async function delAdvance(id){S.advances=S.advances.filter(c=>c.id!==id);await idb.del("advances",id);}
async function logAct(action,c,note){
  const a={id:uuid(),by:S.me?.name||"?",byEmp:S.me?.empId||"",action,claimId:c?.id||"",supplier:c?.supplier||"",total:+c?.total||0,date:c?.date||"",owner:c?.empId||"",note:note||"",at:nowIso()};
  S.activity.push(a); try{await idb.put("activity",a);}catch(e){}
}

/* ---------- lookups ---------- */
const cats=()=>S.cfg?.categories||[], models=()=>S.cfg?.models||[];
/* a project belongs to a business line (Setup); with none set, the entry itself is the business line */
const lineOf=id=>{const m=modelOf(id);return m?(String(m.line||"").trim()||m.name):"";};
const catOf=id=>cats().find(c=>c.id===id), modelOf=id=>models().find(m=>m.id===id);
/* per-employee limits (cloud): spending cap per day or month, and which expense types the person may use */
const limitOf=id=>(S.limits&&S.limits[id])||{};
const catsFor=id=>{const L=limitOf(id).cats,all=cats();if(!(L&&L.length)) return all;const m=all.filter(c=>L.includes(c.id));return m.length?m:all;};
function capInfo(empId,date,excludeId){
  const L=limitOf(empId),cap=+L.cap||0; if(!cap||!date) return null;
  const per=L.per==="day"?"day":"month", key=per==="day"?date:monthOf(date);
  const used=S.claims.filter(c=>c.empId===empId&&c.id!==excludeId&&["submitted","approved","posted"].includes(c.status)&&(per==="day"?c.date===key:monthOf(c.date)===key)).reduce((t,c)=>t+(+c.total||0),0);
  return {cap,per,key,used:r2(used),left:r2(cap-used)};
}
const nm=id=>S.roster[id]?.name||S.claims.find(c=>c.empId===id)?.empName||("Employee …"+String(id||"").slice(-4));
const STAT={submitted:"Pending",approved:"Approved",posted:"Posted",rejected:"Rejected",returned:"Returned"};
const ADV_KIND={advance:"Deposit (transfer)",opening:"Opening balance",reimburse:"Reimbursement paid",return:"Cash returned"};
const advSign=a=>a.kind==="return"?-1:1;
const isOffice=()=>S.me?.mode==="office";
const isClosed=m=>!!S.periods[m]?.closed;
const serialNum=c=>{const m=/-(\d+)$/.exec(c.serial||"");return m?+m[1]:0;};
function nextSerial(){const mx=S.claims.reduce((m,c)=>Math.max(m,serialNum(c)),0);return (S.cfg?.prefix||"PC")+"-"+String(mx+1).padStart(4,"0");}

/* ---------- testing period: before the go-live date the admin may delete anything ---------- */
const goLive=()=>S.cfg?.goLive||(typeof window!=="undefined"&&window.PCT_CONFIG&&window.PCT_CONFIG.goLive)||"";
const testing=()=>!!goLive()&&new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Riyadh"})<goLive();

/* ---------- balances ---------- */
function calcBal(adv,claims,exceptId){
  const funded=adv.reduce((s,a)=>s+advSign(a)*(+a.amount||0),0);
  const cl=claims.filter(c=>c.id!==exceptId);
  const sum=st=>cl.filter(c=>st.includes(c.status)).reduce((s,c)=>s+(+c.total||0),0);
  const spent=sum(["approved","posted"]),pending=sum(["submitted"]);
  return {funded,spent,pending,used:spent+pending,balance:funded-spent-pending,avail:funded-spent,reimburse:Math.max(0,spent-funded)};
}
const advOf=id=>S.advances.filter(a=>a.empId===id);
const claimsOf=id=>S.claims.filter(c=>c.empId===id);
const balanceOf=(id,except)=>calcBal(advOf(id),claimsOf(id),except);
function people(){
  return Object.values(S.roster).filter(p=>p.active!==false).map(p=>({...p,adv:advOf(p.id),claims:claimsOf(p.id),b:calcBal(advOf(p.id),claimsOf(p.id))})).sort((a,b)=>a.name.localeCompare(b.name));
}

/* ---------- checks (flags) ---------- */
function flagsFor(c){
  const f=[]; const rate=S.cfg?.vatRate??0.15; const total=+c.total||0,vat=+c.vat||0;
  const others=S.claims.filter(o=>o.id!==c.id&&o.status!=="rejected");
  const inv=norm(c.invoiceNo);
  if(inv){
    const same=others.filter(o=>norm(o.invoiceNo)===inv);
    const hard=same.find(o=>(c.vatNo&&norm(o.vatNo)===norm(c.vatNo))||norm(o.supplier)===norm(c.supplier));
    if(hard) f.push({code:"dupInv",hard:true,t:`DUPLICATE – invoice no. ${c.invoiceNo} was already uploaded by ${nm(hard.empId)} on ${hard.date} (${money(hard.total)}, ${hard.supplier||"no supplier"}). An invoice number can be claimed only once.`});
    else if(same[0]) f.push({code:"invSoft",hard:!!(S.cloud&&S.me&&S.me.role!=="admin"),t:`Invoice no. ${c.invoiceNo} is already used by ${nm(same[0].empId)} (${same[0].supplier||"another supplier"}, ${same[0].date}) – an invoice number must not repeat`});
  }
  const pay=others.find(o=>o.empId===c.empId&&o.date===c.date&&o.categoryId===c.categoryId&&r2(o.total)===r2(total)&&total>0);
  if(pay) f.push({code:"dupPay",t:"Possible duplicate payment – same employee, date, type and amount as another claim"});
  if(vat>0&&!validVat(c.vatNo)) f.push({code:"vat",t:"VAT claimed but supplier VAT no. is missing or not a valid 15-digit KSA number"});
  else if(vat>0&&Math.abs(vat-total*rate/(1+rate))>0.1) f.push({code:"vat",t:`VAT ${money(vat)} differs from ${money(total*rate/(1+rate))} expected at ${rate*100}%`});
  else if(vat===0&&validVat(c.vatNo)) f.push({code:"vat0",t:"Supplier has a VAT no. but VAT is 0 – check the receipt"});
  const strict=!!(S.cloud&&S.me&&S.me.role!=="admin");
  if(models().length>1&&!c.modelId) f.push({code:"noProj",hard:true,t:"Choose the project / business line – it is required on every expense"});
  { const L=limitOf(c.empId); if(c.categoryId&&L.cats&&L.cats.length&&!L.cats.includes(c.categoryId)) f.push({code:"catNo",hard:strict,t:"This expense type is not assigned to this employee"});
    const ci=capInfo(c.empId,c.date,c.id); if(ci&&total>0&&ci.used+total>ci.cap+0.005) f.push({code:"cap",hard:strict,t:`Over the ${ci.per==="day"?"daily":"monthly"} limit – limit ${money(ci.cap)}, already used ${money(ci.used)} for ${ci.key}, this claim ${money(total)}`}); }
  if(!c.receipt) f.push({code:"noRcpt",hard:!!(S.cloud&&S.me&&S.me.role!=="admin"),t:"No receipt attached – photograph or upload the invoice first"});
  if(!c.supplier||!c.date||!(total>0)||!c.categoryId) f.push({code:"miss",hard:true,t:"Missing supplier, date, amount or category"});
  if(c.date&&c.date>today()) f.push({code:"future",hard:true,t:"Receipt date is in the future"});
  if(c.date&&isClosed(monthOf(c.date))) f.push({code:"closed",hard:true,t:`Period ${monthOf(c.date)} is closed`});
  if(S.cfg?.enforceBalance&&c.empId){const b=balanceOf(c.empId,c.id);if(b.funded>0&&b.balance<total)f.push({code:"bal",t:`Over balance – available ${money(b.balance)}`});else if(b.funded<=0)f.push({code:"bal",t:"No petty cash deposit recorded for this employee"});}
  return f;
}

/* ---------- receipts (blobs) ---------- */
async function putBlob(blob){if(S.cloud) return CLOUD.putBlob(blob);const id=uuid();await idb.put("blobs",{id,type:blob.type||"image/jpeg",blob});return id;}
async function getBlob(id){if(S.cloud) return CLOUD.getBlob(id);const r=await idb.get("blobs",id);return r?r.blob:null;}
const _urlCache={};
async function blobUrl(id){if(_urlCache[id])return _urlCache[id];const b=await getBlob(id);if(!b)return null;return _urlCache[id]=URL.createObjectURL(b);}

/* ---------- PIN (office) ---------- */
async function setPin(pin){
  if(!pin){delete S.me.pinHash;delete S.me.pinSalt;}
  else{S.me.pinSalt=uuid();S.me.pinHash=await sha(S.me.pinSalt+pin);}
  await saveMe();
}
async function checkPin(pin){return !S.me.pinHash||(await sha(S.me.pinSalt+pin))===S.me.pinHash;}

/* ---------- file exchange ---------- */
const bundleName=(kind,name)=>`PCT_${kind}_${safeName(name)||"file"}_${today()}.json`;
const jsonBlob=o=>new Blob([JSON.stringify(o)],{type:"application/json"});
const strip=c=>{const x={...c};delete x.sentAt;return x;};
async function receiptsFor(claims){
  const out={};
  for(const c of claims){ if(!c.receipt||out[c.receipt]) continue; const b=await getBlob(c.receipt); if(b) out[c.receipt]={type:b.type,data:await blobToDataUrl(b)}; }
  return out;
}
/* employee device -> office */
async function buildClaimsBundle(claims){
  return {app:APP_ID,v:1,type:"claims",company:S.cfg.company,from:{empId:S.me.empId,name:S.me.name},exportedAt:nowIso(),claims:claims.map(strip),receipts:await receiptsFor(claims)};
}
/* office -> employee (also used as the first invitation) */
function buildStatement(empId){
  const r=S.roster[empId]; const cl=claimsOf(empId); const adv=advOf(empId);
  return {app:APP_ID,v:1,type:"statement",company:S.cfg.company,exportedAt:nowIso(),
    cfg:{company:S.cfg.company,prefix:S.cfg.prefix,currency:S.cfg.currency,vatRate:S.cfg.vatRate,enforceBalance:S.cfg.enforceBalance,categories:S.cfg.categories.map(c=>({id:c.id,name:c.name})),models:S.cfg.models},
    closedMonths:Object.keys(S.periods).filter(m=>S.periods[m].closed),
    emp:{empId,name:r.name,position:r.position||""},advances:adv,
    claims:cl.map(c=>({...strip(c),receipt:null,history:(c.history||[]).slice(-6)})),balance:calcBal(adv,cl)};
}
async function buildBackup(){
  const stores={};for(const s of STORES.filter(x=>x!=="blobs")) stores[s]=await idb.all(s);
  const blobs={};for(const b of await idb.all("blobs")) blobs[b.id]={type:b.type,data:await blobToDataUrl(b.blob)};
  return {app:APP_ID,v:1,type:"backup",exportedAt:nowIso(),stores,blobs};
}
async function restoreBackup(b){
  for(const s of STORES) await idb.clear(s);
  for(const s of STORES.filter(x=>x!=="blobs")) for(const o of (b.stores[s]||[])) await idb.put(s,o);
  for(const [id,v] of Object.entries(b.blobs||{})) await idb.put("blobs",{id,type:v.type,blob:await dataUrlToBlob(v.data)});
  await loadAll();
}
async function readBundle(file){
  let o; try{o=JSON.parse(await file.text());}catch(e){throw new Error("This is not a Petty Cash Tracker file.");}
  if(!o||o.app!==APP_ID||!o.type) throw new Error("This is not a Petty Cash Tracker file.");
  return o;
}
/* office: receive claims from an employee */
async function importClaims(b){
  if(!isOffice()) throw new Error("Claims files are opened on the office device.");
  const res={added:0,updated:0,skipped:0,name:b.from?.name||"?",flagged:0};
  const empId=b.from?.empId; if(!empId) throw new Error("The file has no employee id.");
  if(!S.roster[empId]) await saveRoster({id:empId,name:b.from.name||"New employee",position:"",createdAt:nowIso(),viaFile:true});
  for(const c of (b.claims||[])){
    const rc=c.receipt&&b.receipts&&b.receipts[c.receipt];
    if(rc&&!(await idb.get("blobs",c.receipt))) await idb.put("blobs",{id:c.receipt,type:rc.type,blob:await dataUrlToBlob(rc.data)});
    const ex=S.claims.find(x=>x.id===c.id);
    if(!ex){
      const n={...c,empId,empName:b.from.name,status:"submitted",serial:nextSerial(),importedAt:nowIso(),rev:c.rev||1,history:[...(c.history||[]),{at:nowIso(),by:"office",action:"received"}]};
      await saveClaim(n); res.added++; await logAct("received",n,"from "+b.from.name);
    }else if(ex.empId===empId&&(c.rev||1)>(ex.rev||1)&&["submitted","returned"].includes(ex.status)){
      const n={...ex,...c,empId,serial:ex.serial,status:"submitted",rev:c.rev,history:[...(ex.history||[]),{at:nowIso(),by:"office",action:"received again"}]};
      await saveClaim(n); res.updated++; await logAct("received again",n,"from "+b.from.name);
    }else res.skipped++;
  }
  return res;
}
/* employee: receive statement / invitation from the office */
async function importStatement(b){
  if(S.me&&S.me.mode==="office") throw new Error("Statements are opened on the employee's own phone.");
  if(S.me&&S.me.empId!==b.emp.empId) throw new Error("This statement is for "+b.emp.name+", not for "+S.me.name+".");
  if(!S.me){S.me={id:"me",mode:"employee",empId:b.emp.empId,name:b.emp.name};await saveMe();}
  S.cfg={...(S.cfg||defaultCfg()),...b.cfg,id:"cfg"}; await saveCfg();
  S.periods={}; await idb.clear("periods"); for(const m of (b.closedMonths||[])){const p={id:m,closed:true};S.periods[m]=p;await idb.put("periods",p);}
  await saveRoster({id:b.emp.empId,name:b.emp.name,position:b.emp.position||""});
  await idb.clear("advances"); S.advances=[]; for(const a of (b.advances||[])) await saveAdvance(a);
  let changed=0;
  for(const c of (b.claims||[])){
    const ex=S.claims.find(x=>x.id===c.id);
    if(ex){ if(ex.status!==c.status||ex.serial!==c.serial||(c.history||[]).length>(ex.history||[]).length){await saveClaim({...ex,status:c.status,serial:c.serial,categoryId:c.categoryId,modelId:c.modelId,history:c.history||ex.history});changed++;} }
    else {await saveClaim({...c,receipt:null});changed++;}
  }
  return {changed,name:b.emp.name,balance:b.balance};
}

/* ---------- month-end export (CSV ready to key or import into your accounting system) ---------- */
function acctOf(c){const k=catOf(c.categoryId);return k?.account||"";}

if(typeof module!=="undefined") module.exports={calcBal};
