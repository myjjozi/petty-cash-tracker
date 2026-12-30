/* Petty Cash Tracker – employee screens: scan a receipt, my expenses, send to the office. MIT licensed. */
"use strict";

function newDraft(){return {id:null,blob:null,preview:null,isPdf:false,receiptId:null,date:today(),supplier:"",vatNo:"",invoiceNo:"",total:"",vat:"",vatTouched:false,categoryId:"",modelId:"",notes:"",
  busy:"",prog:0,auto:{},dup:null,dupLogged:"",usedQr:false,usedOcr:false,err:"",editing:false,rev:1,history:null,createdAt:null,serial:null,empId:null};}

const unsentClaims=()=>S.cloud?[]:S.claims.filter(c=>c.empId===S.me?.empId&&c.status==="submitted"&&!c.sentAt);

/* ---------- reading a receipt ---------- */
function knownSupplier(vat){
  const v=latin(vat||"").replace(/\s/g,""); if(!validVat(v)) return "";
  const n={}; S.claims.filter(c=>latin(c.vatNo||"").replace(/\s/g,"")===v&&(c.supplier||"").trim().length>=3).forEach(c=>{const k=c.supplier.trim();n[k]=(n[k]||0)+1;});
  return Object.entries(n).sort((a,b)=>b[1]-a[1])[0]?.[0]||"";
}
function applyScan(d,res,force){
  const f=res.fields; if(!f) return;
  const set=(k,v,dk)=>{ if(v==null||v==="") return; if(force||!d[dk||k]){d[dk||k]=String(v);d.auto[dk||k]=true;} };
  set("supplier",f.supplier); set("vatNo",f.vatNo); set("invoiceNo",f.invoiceNo);
  if(f.date&&(force||d.date===today()||!d.auto.date)){d.date=f.date;d.auto.date=true;}
  if(f.total!=null&&(force||!d.total)){d.total=String(f.total);d.auto.total=true;}
  if(f.vat!=null&&(force||!d.vatTouched)){d.vat=String(f.vat);d.vatTouched=true;d.auto.vat=true;}
  if(f.categoryId&&!d.categoryId&&catsFor(onBehalf()?d.empId:S.me?.empId).some(x=>x.id===f.categoryId)){d.categoryId=f.categoryId;d.auto.categoryId=true;}
  /* same VAT number seen before -> use the supplier name already on file (consistent names, fixes poor text reading) */
  if(!(f.from&&f.from.supplier==="qr")){ const known=knownSupplier(d.vatNo); if(known&&(!d.supplier||d.auto.supplier||force)){d.supplier=known;d.auto.supplier=true;} }
  d.usedQr=d.usedQr||res.usedQr; d.usedOcr=d.usedOcr||res.usedOcr||!!res.usedText;
}
async function onFile(file){
  const d=S.draft=S.draft||newDraft(); if(d.busy) return;
  d.busy="Reading receipt…"; d.prog=0.02; d.err=""; d.auto={}; render();
  const isPdf=file.type==="application/pdf";
  let res; try{res=await scanReceipt(file,{ocr:"auto",onProgress:(t,p)=>{d.busy=t;d.prog=p;updProg();}});}catch(e){res={fields:null,error:"Could not read this file: "+(e.message||e)};}
  const img=res.image||file;
  d.blob=isPdf?file:img; d.isPdf=isPdf; d.receiptId=null; if(d.preview&&d.preview.startsWith("blob:")) URL.revokeObjectURL(d.preview); d.preview=URL.createObjectURL(img);
  applyScan(d,res,false); d.err=res.error||""; d.busy=""; d.prog=0; render(); scheduleDupCheck();
}
async function ocrNow(){
  const d=S.draft; if(!d||!d.blob||d.busy) return; d.busy="Reading text…"; d.prog=0.05; render();
  const src=d.isPdf?await pdfFirstPage(d.blob).catch(()=>null):d.blob;
  if(!src){d.busy="";d.err="Could not open the PDF for reading.";render();return;}
  const res=await scanReceipt(src,{ocr:"force",onProgress:(t,p)=>{d.busy=t;d.prog=p;updProg();}});
  applyScan(d,res,false); d.err=res.error||""; d.busy=""; d.prog=0; render();
}
function updProg(){const bar=document.getElementById("scanProg"),t=document.getElementById("scanMsg");if(bar)bar.style.width=Math.round((S.draft?.prog||0)*100)+"%";if(t&&S.draft)t.textContent=S.draft.busy;}

async function openCamera(fallbackInput){
  const coarse=matchMedia("(pointer:coarse)").matches;
  if(coarse||!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){fallbackInput.click();return;}
  let stream=null; const vid=h("video",{autoplay:true,playsinline:true,muted:true,style:"width:100%;border-radius:12px;background:#000;max-height:60vh"});
  const msg=h("div",{class:"muted",style:"margin:10px 0",text:"Starting camera…"}); const shot=h("button",{class:"btn",disabled:true,style:"flex:0 0 auto"},ic("scan",18),"Capture");
  const bg=modal("Scan receipt",[vid,msg,h("div",{class:"row",style:"margin-top:12px;justify-content:flex-end"},
    h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>{close();fallbackInput.click();}},"Choose a file instead"),h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>close()},"Cancel"),shot)]);
  const close=()=>{try{stream&&stream.getTracks().forEach(t=>t.stop());}catch(e){} bg.remove();};
  shot.onclick=()=>{const w=vid.videoWidth,hh=vid.videoHeight;if(!w)return;const c=document.createElement("canvas");c.width=w;c.height=hh;c.getContext("2d").drawImage(vid,0,0,w,hh);c.toBlob(b=>{close();if(b)onFile(new File([b],"receipt.jpg",{type:"image/jpeg"}));},"image/jpeg",0.92);};
  try{stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1920},height:{ideal:1080}},audio:false});
    vid.srcObject=stream;await vid.play().catch(()=>{});msg.textContent="Hold the receipt flat and fill the frame, then press Capture.";shot.disabled=false;}
  catch(e){msg.textContent="The camera could not start ("+(e.name||"blocked")+"). Allow camera access for this page, or choose a file.";}
}

/* ---------- is this invoice number already claimed? (asks the shared database, so it also catches other employees) ---------- */
let _dupT=null;
function scheduleDupCheck(){
  const d=S.draft; if(!S.cloud||!d) return; clearTimeout(_dupT);
  const inv=(d.invoiceNo||"").trim(); if(!inv){ if(d.dup){d.dup=null;updScanFlags();} return; }
  _dupT=setTimeout(async()=>{
    const r=await CLOUD.invoiceCheck({invoiceNo:inv,vatNo:latin(d.vatNo||"").replace(/\s/g,""),supplier:(d.supplier||"").trim(),excludeId:d.id||""});
    if(S.draft!==d||(d.invoiceNo||"").trim()!==inv) return;
    const hit=r&&r.find(x=>x.blocks); d.dup=hit||null;
    if(hit&&d.dupLogged!==inv){ d.dupLogged=inv; logAct("duplicate blocked",{id:"",supplier:d.supplier,total:+d.total||0,date:d.date,empId:onBehalf()?d.empId:S.me.empId},"Invoice no. "+inv+" was already uploaded by "+hit.by+" on "+(hit.date||"?")+" ("+(hit.serial||"")+")").catch(()=>{}); }
    updScanFlags();
  },450);
}
function scanFlags(c){
  const f=flagsFor(c).filter(x=>x.code!=="miss"||c.total>0||S.draft.total!==""||c.supplier); const d=S.draft;
  if(d&&d.dup&&!f.some(x=>x.code==="dupInv")) f.unshift({code:"dupInv",hard:true,t:"DUPLICATE – invoice no. "+c.invoiceNo+" was already uploaded by "+d.dup.by+" on "+(d.dup.date||"?")+" ("+money(d.dup.total)+(d.dup.supplier?", "+d.dup.supplier:"")+"). An invoice number can be claimed only once."});
  return f;
}
/* one heading for all expense types; tap to open, then a group, then the type. Only the types this employee may use are listed. */
function catPicker(d,A,empId){
  const list=catsFor(empId), root=h("div",{class:"xp"}); let q="";
  const pick=c=>{d.categoryId=c.id;A.categoryId=false;d.xpOpen=false;q="";draw();updScanFlags();};
  const opt=c=>h("button",{type:"button",class:"xpopt"+(c.id===d.categoryId?" on":""),onclick:()=>pick(c)},h("span",{class:"xpn"},catLabel(c)),h("span",{class:"xpc",text:codeOf(c)}));
  const body=h("div");
  const fill=()=>{ const t=q.trim().toLowerCase(), hit=c=>[c.name,c.account,...(accOf(c)||[]).slice(1,5)].some(v=>String(v||"").toLowerCase().includes(t));
    const G=grouped(list.filter(c=>!t||hit(c))), all=!!t||list.length<=12, cur=catOf(d.categoryId); if(d.xpGrp===undefined) d.xpGrp=cur?groupOf(cur):null;
    body.replaceChildren(...(G.length?G.flatMap(g=>{const on=all||d.xpGrp===g.key; return [h("button",{type:"button",class:"xpg"+(on?" on":""),"aria-expanded":String(on),onclick:()=>{if(all)return;d.xpGrp=on?null:g.key;fill();}},h("span",{text:g.title}),h("span",{class:"xpc",text:g.items.length}),all?null:h("span",{class:"xpa",text:on?"▴":"▾"})),...(on?g.items.map(opt):[])];})
      :[h("div",{class:"muted",style:"padding:12px 14px",text:list.length?"No match – try another word":"No expense types are assigned to you yet. Ask the admin."})])); };
  const draw=()=>{ const cur=catOf(d.categoryId), open=!!d.xpOpen;
    root.replaceChildren(h("button",{type:"button",class:"xph"+(A.categoryId&&cur?" auto":"")+(cur?" sel":""),"aria-expanded":String(open),onclick:()=>{d.xpOpen=!open;draw();}},h("span",{class:"xpn"},cur?catLabel(cur):"Choose the type of expense"),h("span",{class:"xpc",text:cur?codeOf(cur):list.length}),h("span",{class:"xpa",text:open?"▴":"▾"})),
      ...(open?[h("div",{class:"xpb"},list.length>12?h("input",{type:"search",placeholder:"Search expense types…",dir:"auto",value:q,oninput:e=>{q=e.target.value;fill();}}):null,body)]:[])); if(open) fill(); };
  draw(); return root;
}
function limitBar(empId,date,exclude){
  if(!S.cloud||!empId) return null; const b=balanceOf(empId); const ci=capInfo(empId,date||today(),exclude);
  const parts=["Deposited to you: "+money(b.funded),(b.balance<0?"Reimbursement due to you: "+money(-b.balance):"Available: "+money(b.balance))];
  if(ci) parts.push((ci.per==="day"?"Daily":"Monthly")+" limit "+money(ci.cap)+" · used "+money(ci.used)+" · left "+money(Math.max(0,ci.left)));
  return h("div",{class:"note",style:"margin:0 0 12px",text:parts.join("   |   ")});
}

/* ---------- the new-expense form ---------- */
function draftClaim(){
  const d=S.draft; const total=r2(d.total),vat=r2(d.vat); const empId=onBehalf()?d.empId:S.me.empId;
  return {id:d.id||"draft",empId,date:d.date,supplier:d.supplier.trim(),vatNo:latin(d.vatNo).replace(/\s/g,""),invoiceNo:d.invoiceNo.trim(),total,vat,net:r2(total-vat),
    categoryId:d.categoryId,modelId:d.modelId,notes:d.notes.trim(),receipt:(d.blob||d.receiptId)?(d.receiptId||"pending"):null,status:"submitted"};
}
function updScanFlags(){
  const box=document.getElementById("scanFlags"); if(!box||!S.draft) return;
  const c=draftClaim(); const f=scanFlags(c);
  box.replaceChildren(...(f.length?flagEls(f):[h("span",{class:"flag okf",text:"✓ No problems found"})]));
  const net=document.getElementById("netTxt"); if(net) net.textContent="Net "+money(c.net)+" + VAT "+money(c.vat);
  const btn=document.getElementById("subBtn"); if(btn) btn.disabled=scanFlags(c).some(x=>x.hard)||S.busy||!!S.draft.busy;
}
function viewScan(){
  if(!S.draft) S.draft=newDraft(); const d=S.draft; const rate=S.cfg?.vatRate??0.15; const A=d.auto||{};
  const fld=(label,key,type,ph)=>h("div",{},h("label",{text:label}),h("input",{type:type||"text",class:A[key]?"auto":"",value:d[key],placeholder:ph||"",dir:"auto",inputmode:type==="number"?"decimal":null,step:type==="number"?"0.01":null,
    oninput:e=>{d[key]=e.target.value;A[key]=false;e.target.classList.remove("auto");
      if(key==="total"&&!d.vatTouched){d.vat=validVat(d.vatNo)&&+d.total>0?String(r2(d.total*rate/(1+rate))):"0";const v=document.getElementById("vatIn");if(v)v.value=d.vat;}
      if(key==="vatNo"&&!d.vatTouched&&+d.total>0){d.vat=validVat(d.vatNo)?String(r2(d.total*rate/(1+rate))):"0";const v=document.getElementById("vatIn");if(v)v.value=d.vat;}
      if(key==="vat")d.vatTouched=true;updScanFlags();if(key==="invoiceNo"||key==="supplier"||key==="vatNo")scheduleDupCheck();}}));
  const file=h("input",{type:"file",accept:"image/*,application/pdf",capture:"environment",class:"hide",onchange:e=>{const f=e.target.files[0];e.target.value="";if(f)onFile(f);}});
  const pick=h("input",{type:"file",accept:"image/*,application/pdf",class:"hide",onchange:e=>{const f=e.target.files[0];e.target.value="";if(f)onFile(f);}});
  const status=d.busy?h("div",{class:"grow"},h("div",{class:"muted",id:"scanMsg",text:d.busy}),h("div",{class:"prog"},h("i",{id:"scanProg",style:"width:"+Math.round((d.prog||0)*100)+"%"})))
    :h("div",{class:"grow muted"},d.usedQr||d.usedOcr?("Receipt read"+(d.usedQr?" from its e-invoice QR code":"")+(d.usedOcr?" with text reading":"")+". Yellow fields were filled automatically – please check them."):"Receipt attached.",
      d.err?h("div",{style:"color:var(--bad);margin-top:4px",text:d.err}):null,
      (d.usedQr&&!d.usedOcr&&d.blob)?h("div",{style:"margin-top:6px"},h("button",{class:"btn sec sm",onclick:ocrNow},"Also read invoice number and category (slower)")):null);
  const card=h("div",{class:"card"},h("h2",{text:d.editing?"Correct and resubmit":(onBehalf()?"New expense on behalf of an employee":"New expense")}),
    d.preview?h("div",{class:"item"},d.isPdf?PDFTILE(null):h("img",{class:"thumb",src:d.preview,alt:"receipt"}),status):null,
    h("button",{class:"btn big",style:"margin-top:"+(d.preview?"12px":"0"),disabled:!!d.busy,onclick:()=>openCamera(file)},ic("scan",26),d.preview?"Retake receipt":"Scan receipt"),
    h("div",{class:"muted",style:"margin:8px 0"},"Take a clear photo of the receipt. The details are filled in for you – just check and submit. ",h("a",{href:"#",onclick:e=>{e.preventDefault();pick.click();}},"Choose a photo or PDF instead")),file,pick);
  const eidNow=onBehalf()?d.empId:S.me.empId; const catBtns=catPicker(d,A,eidNow);
  const form=h("div",{class:"card"},
    limitBar(eidNow,d.date,d.id),
    onBehalf()?h("div",{},h("label",{style:"margin-top:0",text:"Employee"}),h("select",{onchange:e=>{d.empId=e.target.value;if(d.categoryId&&!catsFor(d.empId).some(x=>x.id===d.categoryId))d.categoryId="";render();}},h("option",{value:"",text:"Choose employee…"}),people().map(p=>h("option",{value:p.id,text:p.name,selected:d.empId===p.id})))):null,
    h("div",{class:"row"},fld("Date","date","date"),fld("Total paid ("+(S.cfg?.currency||"SAR")+", incl. VAT)","total","number","0.00")),
    h("div",{class:"row"},fld("Supplier","supplier"),fld("Invoice no.","invoiceNo")),
    h("div",{class:"row"},fld("Supplier VAT no. (15 digits)","vatNo"),h("div",{},h("label",{text:"VAT amount"}),h("input",{id:"vatIn",type:"number",step:"0.01",inputmode:"decimal",class:A.vat?"auto":"",value:d.vat,oninput:e=>{d.vat=e.target.value;d.vatTouched=true;A.vat=false;updScanFlags();}}),h("div",{class:"muted",id:"netTxt"}))),
    h("label",{text:"Type of expense *"}),catBtns,
    models().length>1||onBehalf()?h("div",{class:"row"},h("div",{},h("label",{text:"Project / business line *"}),h("select",{onchange:e=>{d.modelId=e.target.value;updScanFlags();}},h("option",{value:"",text:"– choose –"}),models().map(m=>h("option",{value:m.id,text:m.name,selected:d.modelId===m.id}))))):null,
    h("label",{text:"Note (optional)"}),h("textarea",{value:d.notes,dir:"auto",oninput:e=>{d.notes=e.target.value;}}),
    h("div",{id:"scanFlags",style:"margin-top:10px"}),
    h("div",{class:"row",style:"margin-top:12px"},
      h("button",{class:"btn",id:"subBtn",onclick:submitClaim},d.editing?"Resubmit":(onBehalf()?"Add to approvals":(S.cloud?"Submit expense":"Save expense"))),
      d.editing||d.preview||d.supplier?h("button",{class:"btn sec",onclick:()=>{S.draft=null;render();}},"Clear"):null));
  setTimeout(updScanFlags,0);
  return h("div",{style:"max-width:800px"},card,form);
}
async function submitClaim(){
  const d=S.draft; if(S.busy||d.busy) return; const c=draftClaim();
  if(onBehalf()&&!c.empId) return toast("Choose the employee this expense belongs to.",true);
  const f=scanFlags(c); if(f.some(x=>x.hard)) return toast(f.find(x=>x.hard).t,true);
  if(S.cloud&&c.invoiceNo&&!d.editing){ const r=await CLOUD.invoiceCheck({invoiceNo:c.invoiceNo,vatNo:c.vatNo,supplier:c.supplier,excludeId:d.id||""}); const hit=r&&r.find(x=>x.blocks); if(hit){ d.dup=hit; updScanFlags(); return toast("Duplicate invoice – no. "+c.invoiceNo+" was already uploaded by "+hit.by+" on "+(hit.date||"?")+". An invoice number can be claimed only once.",true); } }
  if(!c.modelId&&models().length>1) return toast("Please choose the project – it is required on every expense.",true);
  S.busy=true;
  try{
    let receipt=d.receiptId||null; if(d.blob&&!d.receiptId) receipt=await putBlob(d.blob);
    const id=d.id||uuid(); const emp=c.empId;
    const claim={...c,id,receipt,empName:nm(emp),status:"submitted",rev:d.editing?(d.rev||1)+1:1,createdAt:d.createdAt||nowIso(),serial:d.serial||((!S.cloud&&isOffice())?nextSerial():null),
      history:(d.history||[]).concat([{at:nowIso(),by:S.me.name,action:d.editing?"resubmitted":"submitted"}]),flags:f.map(x=>x.code),scan:d.usedQr?"qr":d.usedOcr?"ocr":"manual"};
    delete claim.sentAt; if(S.cloud) claim.sentAt=nowIso(); if(!claim.modelId&&models().length===1) claim.modelId=models()[0].id;
    await saveClaim(claim); await logAct(d.editing?"resubmitted":"submitted",claim,onBehalf()?"entered by admin":"");
    S.draft=null; S.tab=onBehalf()?"appr":"mine"; S.msg={t:onBehalf()?"Added to approvals.":(S.cloud?"Submitted ✓ – your approver can see it now.":"Saved ✓ – now tap Send to approver to deliver it to the office.")};
  }catch(e){const m=S.cloud?CLOUD.friendly(e):(e.message||"error");S.msg={t:/already uploaded/.test(m)?m:"Could not save ("+m+"). Please try again.",bad:true};}
  S.busy=false; render();
}

/* ---------- my expenses ---------- */
function editClaim(c){
  S.draft={...newDraft(),id:c.id,editing:true,receiptId:c.receipt||null,preview:null,date:c.date,supplier:c.supplier||"",vatNo:c.vatNo||"",invoiceNo:c.invoiceNo||"",total:String(c.total||""),vat:String(c.vat??""),vatTouched:true,
    categoryId:c.categoryId||"",modelId:c.modelId||"",notes:c.notes||"",history:c.history||[],createdAt:c.createdAt,serial:c.serial||null,rev:c.rev||1,empId:c.empId};
  if(c.receipt) blobUrl(c.receipt).then(u=>{if(S.draft&&S.draft.id===c.id){S.draft.preview=u;render(true);}});
  S.tab="scan"; render();
}
async function withdraw(c){
  confirmBox("Withdraw this expense?",(c.supplier||"This expense")+" · "+money(c.total)+(S.cloud?" will be deleted. It has not been approved yet.":" will be deleted from this phone. It was not sent yet."),"Withdraw",async()=>{await delClaim(c.id);await logAct("withdrawn",c);toast("Withdrawn.");},true);
}
async function sendClaims(list){
  if(!list.length) return toast("Nothing waiting to be sent.");
  try{
    const b=await buildClaimsBundle(list); const blob=jsonBlob(b);
    if(blob.size>25*1024*1024) return toast("This file is too big to send ("+(blob.size/1048576).toFixed(0)+" MB). Send fewer claims at a time.",true);
    const r=await shareFile(bundleName("claims",S.me.name),blob,"Petty cash claims – "+S.me.name);
    if(r==="cancelled") return;
    for(const c of list){c.sentAt=nowIso();await saveClaim(c);}
    toast(r==="shared"?list.length+" claim(s) shared. Once the office has opened the file they will appear in Approvals.":"File saved to your downloads – send it to the office by WhatsApp or email.");
  }catch(e){toast("Could not prepare the file: "+(e.message||e),true);}
}
function myStatement(){
  const id=S.me.empId; const adv=advOf(id); const cl=claimsOf(id).filter(c=>["submitted","approved","posted"].includes(c.status));
  const ev=[...adv.map(a=>({d:a.date,t:(a.at||"")+"a",label:ADV_KIND[a.kind]||"Deposit",sub:a.ref||a.note||"",inn:advSign(a)>0?+a.amount:0,out:advSign(a)<0?+a.amount:0,pend:false})),
    ...cl.map(c=>({d:c.date,t:(c.createdAt||"")+"c",label:c.supplier||"Expense",sub:c.status==="submitted"?"Pending approval":(catOf(c.categoryId)?.name||""),inn:0,out:+c.total||0,pend:c.status==="submitted"}))]
    .sort((x,y)=>String(x.d+(x.t.endsWith("a")?"0":"1")+x.t).localeCompare(String(y.d+(y.t.endsWith("a")?"0":"1")+y.t)));
  if(!ev.length) return h("div",{class:"card"},h("h2",{text:"My petty cash statement"}),h("div",{class:"muted",text:(S.cloud?"No deposits or expenses yet. Your balance starts when the admin records a transfer to you.":"No deposits or expenses yet. Your balance starts when the office records a transfer to you and sends you the update file.")}));
  let run=0; const rows=ev.map(e=>{if(!e.pend)run+=e.inn-e.out;return h("tr",{style:e.pend?"opacity:.7":""},h("td",{style:"white-space:nowrap",text:e.d}),h("td",{},h("b",{text:e.label}),h("div",{class:"muted",text:e.sub})),
    h("td",{class:"num",style:"color:var(--ok)",text:e.inn?"+"+money(e.inn):""}),h("td",{class:"num",text:e.out?"−"+money(e.out):""}),h("td",{class:"num",style:"font-weight:700;color:"+(run<0?"var(--bad)":"inherit"),text:e.pend?"":money(run)}));}).reverse();
  return h("div",{class:"card"},h("h2",{},"My petty cash statement",h("span",{class:"hint",text:"newest first · pending claims are not deducted until approved"})),
    h("div",{class:"tbl-wrap"},h("table",{},h("thead",{},h("tr",{},["Date","Details","In","Out","Balance"].map((t,i)=>h("th",{text:t,class:i>1?"num":""})))),h("tbody",{},rows))));
}
function viewMine(){
  const mine=claimsOf(S.me.empId).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))); const b=balanceOf(S.me.empId); const unsent=unsentClaims();
  const imp=filePick("application/json,.json",false,async fs=>{try{const bd=await readBundle(fs[0]);if(bd.type!=="statement")throw new Error("Please open the update file the office sent you (not a claims file).");const r=await importStatement(bd);toast("Updated from the office. "+r.changed+" claim(s) changed.");}catch(e){toast(e.message,true);}});
  const sendCard=S.cloud?accountCard():h("div",{class:"card"},h("h2",{text:"Send to the office"}),
    h("div",{class:"sendbar"},
      h("button",{class:"btn",disabled:!unsent.length,onclick:()=>sendClaims(unsent)},ic("send",16),unsent.length?"Send "+unsent.length+" claim"+(unsent.length>1?"s":"")+" to approver":"Nothing to send"),
      h("button",{class:"btn sec",onclick:()=>imp.click()},ic("inbox",16),"Open update from office"),
      h("span",{class:"muted",text:"Sending makes one file with your receipts. Share it by WhatsApp or email."})),
    claimsOf(S.me.empId).some(c=>c.status==="returned")?h("div",{class:"note warn",style:"margin:12px 0 0"},"The office returned a claim for correction. Tap Correct & resubmit below."):null);
  const kp=h("div",{class:"kpis"},
    h("div",{class:"kpi"},h("b",{text:money(b.funded)}),h("span",{text:"Deposited to you"})),
    h("div",{class:"kpi"},h("b",{text:money(b.used)}),h("span",{text:"Claimed (pending + approved)"})),
    h("div",{class:"kpi"},h("b",{style:"color:var(--"+(b.balance<0?"bad":"ok")+")",text:money(Math.abs(b.balance))}),h("span",{text:b.balance<0?"Reimbursement due to you (spent above your deposits)":"Available balance"})),
    (()=>{const ci=S.cloud?capInfo(S.me.empId,today()):null;return ci?h("div",{class:"kpi"},h("b",{style:"color:var(--"+(ci.left<=0?"bad":"ok")+")",text:money(Math.max(0,ci.left))}),h("span",{text:(ci.per==="day"?"Left of today's limit ":"Left of this month's limit ")+"("+money(ci.cap)+")"})):null;})());
  const list=mine.length?mine.map(c=>{
    const last=(c.history||[]).filter(x=>x.comment).slice(-1)[0];
    return h("div",{class:"card"},h("div",{class:"item"},c.receipt?thumbFor(c.receipt):null,
      h("div",{class:"grow"},h("b",{text:(c.supplier||"Unknown supplier")+" · "+money(c.total)}),h("div",{class:"muted"},(c.serial?c.serial+" · ":"")+c.date+" · "+(catOf(c.categoryId)?.name||"")),
        h("span",{class:"chip "+c.status,text:c.status==="posted"?"Posted":STAT[c.status]}),
        c.status==="submitted"?h("span",{class:"muted",style:"margin-left:8px",text:S.cloud?"Waiting for approval · sent "+fmtAt(c.sentAt||c.createdAt):(c.sentAt?"Sent "+fmtAt(c.sentAt):"Not sent yet")}):null,
        last&&["returned","rejected"].includes(c.status)?h("div",{class:"note warn",style:"margin-top:6px"},"Office: "+last.comment):null,
        h("div",{class:"row",style:"margin-top:6px"},
          c.status==="returned"?h("button",{class:"btn",style:"flex:0 0 auto",onclick:()=>editClaim(c)},"Correct & resubmit"):null,
          (c.status==="submitted"&&(S.cloud||!c.sentAt))?h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>withdraw(c)},"Withdraw"):null))));
  }):[h("div",{class:"card muted"},"No expenses yet. Tap Scan receipt to add your first one.")];
  return h("div",{style:"max-width:800px"},sendCard,kp,myStatement(),list);
}
