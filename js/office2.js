/* Petty Cash Tracker – office screens (part 2): deposits, ledger, month-end, activity, team, setup. MIT licensed. */
"use strict";

/* ---------- deposits & balances ---------- */
const balLabel=b=>b.reimburse>0?"Reimburse "+money(b.reimburse):money(Math.max(0,b.avail))+" available";
function depActs(a,name){
  if(typeof isAdmin==="function"&&!isAdmin()) return null;
  return h("span",{style:"display:inline-flex;gap:6px;margin-left:6px;vertical-align:middle"},h("button",{class:"btn sec sm",onclick:()=>depEdit(a,name)},"Edit"),h("button",{class:"btn sec sm",style:"color:var(--bad)",onclick:()=>depDelete(a,name)},"Delete"));
}
function depEdit(a,name){
  const f={kind:a.kind||"advance",amt:String(a.amount),dt:a.date,ref:a.ref||"",note:a.note||""};
  const bg=modal("Edit deposit – "+name,[
    h("label",{text:"Type"}),h("select",{onchange:e=>{f.kind=e.target.value;}},Object.entries(ADV_KIND).map(([k,v])=>h("option",{value:k,text:v,selected:f.kind===k}))),
    h("div",{class:"row"},h("div",{},h("label",{text:"Amount"}),h("input",{type:"number",step:"0.01",value:f.amt,oninput:e=>{f.amt=e.target.value;}})),h("div",{},h("label",{text:"Transfer date"}),h("input",{type:"date",value:f.dt,max:today(),oninput:e=>{f.dt=e.target.value;}}))),
    h("label",{text:"Bank transfer reference"}),h("input",{value:f.ref,oninput:e=>{f.ref=e.target.value;}}),h("label",{text:"Note"}),h("input",{value:f.note,oninput:e=>{f.note=e.target.value;}}),
    h("div",{class:"row",style:"margin-top:14px;justify-content:flex-end"},h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>bg.remove()},"Cancel"),
      h("button",{class:"btn",style:"flex:0 0 auto",onclick:async()=>{
        if(String(f.amt).trim()===""||!(+f.amt>=0)) return toast("Enter the amount (0 is allowed).",true);
        if(!f.dt||f.dt>today()) return toast("Enter a valid date (not in the future).",true);
        const ref=f.ref.trim(); if(ref&&S.advances.some(x=>x.id!==a.id&&String(x.ref||"").trim().toLowerCase()===ref.toLowerCase())) return toast("This transfer reference is already used by another deposit.",true);
        const was=money(a.amount)+" "+(a.date||"")+(a.ref?" ref "+a.ref:"");
        await saveAdvance({...a,kind:f.kind,amount:r2(f.amt),date:f.dt,ref,note:f.note.trim(),editedAt:nowIso(),edits:(a.edits||[]).concat([{at:nowIso(),by:S.me.name,from:{kind:a.kind,amount:a.amount,date:a.date,ref:a.ref||""}}])});
        await logAct("deposit edited",{supplier:name+" – "+ADV_KIND[f.kind],total:r2(f.amt),date:f.dt,empId:a.empId},"was "+was); bg.remove(); toast("Deposit updated.");
      }},"Save changes"))]);
}
function depDelete(a,name){
  askReason("Delete deposit","Delete the "+(ADV_KIND[a.kind]||"deposit")+" of "+money(a.amount)+" for "+name+", dated "+a.date+"? It is removed from their balance and recorded in the deletion log.","Delete deposit",async r=>{
    const au={id:uuid(),claimId:a.id,src:"deposit",serial:"",supplier:"Deposit – "+name+" ("+(ADV_KIND[a.kind]||a.kind)+")",invoiceNo:a.ref||"",date:a.date||"",total:+a.amount||0,vat:0,empId:a.empId||"",status:"deposit",receipt:a.proof||"",reason:r,deletedBy:S.me.name,deletedAt:nowIso()};
    S.audit.push(au); await idb.put("audit",au); await delAdvance(a.id); await logAct("deleted",{supplier:"Deposit – "+name,total:+a.amount,date:a.date,empId:a.empId},r); toast("Deposit deleted and logged.");},{danger:true,placeholder:"e.g. test entry, wrong amount"});
}
function viewBal(){
  const P=people(); const tot=P.reduce((t,p)=>({dep:t.dep+p.b.funded,spent:t.spent+p.b.spent,avail:t.avail+Math.max(0,p.b.avail),rei:t.rei+p.b.reimburse}),{dep:0,spent:0,avail:0,rei:0});
  const kp=h("div",{class:"kpis"},h("div",{class:"kpi"},h("b",{text:money(tot.dep)}),h("span",{text:"Deposited to employees"})),h("div",{class:"kpi"},h("b",{text:money(tot.spent)}),h("span",{text:"Spent (approved + posted)"})),
    h("div",{class:"kpi"},h("b",{style:"color:var(--ok)",text:money(tot.avail)}),h("span",{text:"Available with employees"})),h("div",{class:"kpi"},h("b",{style:"color:var(--"+(tot.rei?"bad":"ok")+")",text:money(tot.rei)}),h("span",{text:"To reimburse to employees"})));
  const rows=P.map(p=>h("tr",{},h("td",{},h("b",{text:p.name}),h("div",{class:"muted",text:p.position})),h("td",{class:"num",text:money(p.b.funded)}),h("td",{class:"num",text:money(p.b.spent)}),h("td",{class:"num",text:money(p.b.pending)}),
    h("td",{class:"num",style:"font-weight:700;color:"+balCls(p.b),text:p.b.reimburse>0?money(p.b.reimburse):money(Math.max(0,p.b.avail))}),
    h("td",{},p.b.reimburse>0?h("span",{class:"chip rejected",text:"Reimburse"}):p.b.funded>0?h("span",{class:"chip approved",text:"Available"}):h("span",{class:"chip submitted",text:"No deposit yet"}))));
  const f=S.depf=S.depf||{who:"",kind:"advance",amt:"",dt:today(),ref:"",note:"",proof:null,pname:""};
  const who=h("select",{onchange:e=>{f.who=e.target.value;}},h("option",{value:"",text:"Choose employee…"}),P.map(p=>h("option",{value:p.id,selected:f.who===p.id,text:p.name+(p.position?" – "+p.position:"")+(p.id===S.me.empId?"  (you)":"")})));
  const proofLbl=h("div",{class:"muted",text:f.proof?"Slip attached: "+f.pname:"Optional: attach the bank transfer slip."});
  const pf=h("input",{type:"file",accept:"image/*,application/pdf",onchange:async e=>{const file=e.target.files[0];if(!file)return;proofLbl.textContent="Saving…";
    try{const blob=file.type.startsWith("image/")?await shrinkImage(file):file;f.proof=await putBlob(blob);f.pname=file.name;proofLbl.textContent="Attached: "+file.name;}catch(x){f.proof=null;proofLbl.textContent="Could not attach the slip. You can still save.";}}});
  const save=async()=>{
    if(!f.who) return toast("Choose the employee.",true); if(!(+f.amt>0)) return toast("Enter the amount.",true); if(!f.dt||f.dt>today()) return toast("Enter a valid transfer date (not in the future).",true);
    const p=P.find(x=>x.id===f.who); if(!p) return toast("Choose the employee.",true); const self=p.id===S.me.empId; const ref=f.ref.trim();
    if(ref&&S.advances.some(a=>String(a.ref||"").trim().toLowerCase()===ref.toLowerCase())) return toast("This transfer reference is already recorded – possible duplicate.",true);
    const dupe=S.advances.find(a=>a.empId===p.id&&a.date===f.dt&&r2(a.amount)===r2(f.amt)&&a.kind===f.kind); if(dupe&&!ref) return toast("Same employee, date and amount already recorded. Add a transfer reference if this is a second transfer.",true);
    const a={id:uuid(),empId:p.id,amount:r2(f.amt),date:f.dt,kind:f.kind,ref,note:f.note.trim(),proof:f.proof||null,self:self||null,by:S.me.name,at:nowIso()};
    await saveAdvance(a); await logAct("deposit",{supplier:p.name+" – "+ADV_KIND[f.kind],total:a.amount,date:f.dt,empId:p.id},(self?"RECORDED FOR SELF · ":"")+ref);
    const amt=f.amt; S.depf=null; toast("Recorded "+money(amt)+" for "+p.name+". Send them an update from Approvals or Team.");
  };
  const form=h("div",{class:"card"},h("h2",{text:"Record a deposit"}),h("div",{class:"muted",style:"margin-bottom:8px"},"Enter this after the bank transfer is made. It becomes the employee's available balance and carries forward until spent. Deposits to yourself are flagged in Activity."),
    h("label",{text:"Employee"}),who,
    h("div",{class:"row"},h("div",{},h("label",{text:"Type"}),h("select",{onchange:e=>{f.kind=e.target.value;}},Object.entries(ADV_KIND).map(([k,v])=>h("option",{value:k,selected:f.kind===k,text:v})))),
      h("div",{},h("label",{text:"Amount ("+S.cfg.currency+")"}),h("input",{type:"number",step:"0.01",inputmode:"decimal",placeholder:"e.g. 5000",value:f.amt,oninput:e=>{f.amt=e.target.value;}})),
      h("div",{},h("label",{text:"Transfer date"}),h("input",{type:"date",value:f.dt,max:today(),oninput:e=>{f.dt=e.target.value;}}))),
    h("div",{class:"row"},h("div",{},h("label",{text:"Bank transfer reference"}),h("input",{placeholder:"Optional but recommended",value:f.ref,oninput:e=>{f.ref=e.target.value;}})),h("div",{},h("label",{text:"Note"}),h("input",{value:f.note,oninput:e=>{f.note=e.target.value;}}))),
    h("label",{text:"Transfer slip"}),pf,proofLbl,h("button",{class:"btn",style:"margin-top:12px",onclick:save},"Save deposit"));
  const hist=[...S.advances].sort((x,y)=>String(y.date+y.at).localeCompare(String(x.date+x.at)));
  const hrows=hist.slice(0,100).map(a=>h("tr",{},h("td",{style:"white-space:nowrap",text:a.date}),h("td",{style:"font-weight:600",text:nm(a.empId)}),h("td",{text:ADV_KIND[a.kind]||a.kind}),
    h("td",{class:"num",style:"font-weight:650;color:var(--"+(a.kind==="return"?"bad":"ok")+")",text:(a.kind==="return"?"−":"+")+money(a.amount)}),h("td",{text:a.ref||"–"}),h("td",{class:"muted",text:"by "+a.by+(a.self?" (self)":"")+(a.edits&&a.edits.length?" · edited":"")}),
    h("td",{style:"text-align:right;white-space:nowrap"},a.proof?h("button",{class:"iconbtn",style:"width:32px;height:32px;display:inline-grid",title:"View transfer slip",onclick:()=>viewReceipt(a.proof)},ic("file",16)):null,depActs(a,nm(a.empId)))));
  return h("div",{},kp,h("div",{class:"card"},h("h2",{},"Employee balances",h("span",{class:"hint",text:"to date, all months"})),
      P.length?h("div",{class:"tbl-wrap"},h("table",{},h("thead",{},h("tr",{},["Employee","Deposited","Spent","Pending","Balance",""].map((t,i)=>h("th",{text:t,class:i>0&&i<5?"num":""})))),h("tbody",{},rows))):h("div",{class:"muted",text:"Add employees in Team first."}),
      h("div",{class:"muted",style:"margin-top:10px"},"Balance = deposits − approved and posted claims. A red amount means the employee paid out of pocket and the company must reimburse them. Pending claims are not counted until approved.")),
    isAdmin()?form:null,h("div",{class:"card"},h("h2",{},"Deposit history",h("span",{class:"hint",text:hist.length+" entries"})),
      hist.length?h("div",{class:"tbl-wrap"},h("table",{},h("thead",{},h("tr",{},["Date","Employee","Type","Amount","Reference","Recorded by",""].map((t,i)=>h("th",{text:t,class:i===3?"num":""})))),h("tbody",{},hrows))):h("div",{class:"muted",text:"No deposits recorded yet."})));
}

/* ---------- employee ledger ---------- */
function viewLedger(){
  const P=people(); const withAct=P.filter(p=>p.adv.length||p.claims.length);
  /* an employee gets his own ledger only: no list to choose from (the database also sends him no one else's rows) */
  const own=!isOffice(); const key=own?S.me.empId:P.some(p=>p.id===S.led.key)?S.led.key:((withAct[0]||P[0]||{}).id||null);
  const cur=P.find(p=>p.id===key);
  const pick=own?null:h("div",{class:"card"},h("div",{class:"row",style:"align-items:flex-end"},h("div",{style:"flex:0 0 360px;max-width:100%"},h("label",{style:"margin-top:0",text:"Employee"}),
    h("select",{onchange:e=>{S.led.key=e.target.value;render();}},P.map(p=>h("option",{value:p.id,selected:p.id===key,text:p.name+(p.position?" – "+p.position:"")+((p.adv.length||p.claims.length)?"":"  (no activity)")}))))));
  if(!cur) return h("div",{},pick,emptyState("rec","No employees yet","Add employees in Team."));
  const b=cur.b;
  const kp=h("div",{class:"kpis",style:own?"grid-template-columns:repeat(auto-fit,minmax(140px,1fr))":""},h("div",{class:"kpi"},h("b",{text:money(b.funded)}),h("span",{text:"Deposited"})),h("div",{class:"kpi"},h("b",{text:money(b.spent)}),h("span",{text:"Spent (approved + posted)"})),
    h("div",{class:"kpi"},h("b",{text:money(b.pending)}),h("span",{text:"Pending approval"})),h("div",{class:"kpi"},h("b",{style:"color:"+balCls(b),text:money(b.reimburse>0?b.reimburse:Math.max(0,b.avail))}),h("span",{text:b.reimburse>0?(own?"Company owes you":"Company must reimburse"):"Available balance"})));
  const ev=[...cur.adv.map(a=>({d:a.date,t:(a.at||"")+"a",label:ADV_KIND[a.kind]||"Deposit",sub:[a.ref,a.note].filter(Boolean).join(" · "),stat:"deposit",inn:advSign(a)>0?+a.amount:0,out:advSign(a)<0?+a.amount:0,proof:a.proof,adv:a,extra:"by "+a.by+(a.self?" (self)":"")+(a.edits&&a.edits.length?" · edited":"")})),
    ...cur.claims.filter(c=>["submitted","approved","posted"].includes(c.status)).map(c=>({d:c.date,t:(c.createdAt||"")+"c",label:c.supplier||"Expense",sub:[c.serial,c.invoiceNo&&("Inv "+c.invoiceNo),catOf(c.categoryId)?.name,modelOf(c.modelId)?.name].filter(Boolean).join(" · "),stat:c.status,inn:0,out:+c.total||0,proof:c.receipt,extra:""}))]
    .sort((x,y)=>String(x.d+(x.t.endsWith("a")?"0":"1")+x.t).localeCompare(String(y.d+(y.t.endsWith("a")?"0":"1")+y.t)));
  let run=0; const rows=ev.map(e=>{const pend=e.stat==="submitted"; if(!pend) run+=e.inn-e.out;
    const chip=e.stat==="deposit"?h("span",{class:"chip approved",text:"Deposit"}):h("span",{class:"chip "+e.stat,text:e.stat==="posted"?"Posted":e.stat==="approved"?"Approved":"Pending"});
    return h("tr",{style:pend?"opacity:.75":""},h("td",{style:"white-space:nowrap",text:e.d}),h("td",{},h("b",{text:e.label}),h("div",{class:"muted",text:e.sub||e.extra})),h("td",{},chip),
      h("td",{class:"num",style:"color:var(--ok)",text:e.inn?"+"+money(e.inn):""}),h("td",{class:"num",text:e.out?"−"+money(e.out):""}),h("td",{class:"num",style:"font-weight:700;color:"+(run<0?"var(--bad)":"inherit"),text:pend?"":money(run)}),
      h("td",{style:"text-align:right;white-space:nowrap"},e.proof?h("button",{class:"iconbtn",style:"width:30px;height:30px;display:inline-grid",title:"View document",onclick:()=>viewReceipt(e.proof)},ic("file",15)):null,e.adv?depActs(e.adv,cur.name):null));});
  const stm=ev.length?h("div",{class:"tbl-wrap"},h("table",{},h("thead",{},h("tr",{},["Date","Details","Status","In","Out","Balance",""].map((t,i)=>h("th",{text:t,class:i>2&&i<6?"num":""})))),h("tbody",{},rows.slice().reverse()))):h("div",{class:"empty"},h("div",{text:"No deposits or expenses for "+cur.name+" yet."}));
  return h("div",{},pick,kp,h("div",{class:"card"},h("h2",{},cur.name+" – ledger",h("span",{class:"hint",text:"newest first · pending claims are not deducted until approved"})),stm,
    isAdmin()?h("div",{style:"margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"},h("button",{class:"btn sec sm",onclick:()=>{S.tab="bal";render();}},"Record a deposit"),
      cur.id!==S.me.empId?h("button",{class:"btn sec sm",onclick:()=>sendStatement(cur.id)},ic("send",14),"Send statement file"):null):null));
}

/* ---------- month-end ---------- */
const acctFor=c=>c.account||acctOf(c);
const taxFor=c=>(+c.vat>0&&validVat(c.vatNo))?"VAT on purchases "+Math.round((S.cfg.vatRate||0.15)*100)+"%":"Out of scope";
const EXP_HEAD=["Date","Reference","Supplier","Supplier VAT no","Description","Account","Net","VAT","Total","Tax treatment","Paid through","Currency","Employee","Project","Business line","Serial","Claim id"];
const expRows=rows=>rows.map(c=>[c.date,c.invoiceNo||c.serial||"",c.supplier,c.vatNo,((c.serial?c.serial+" | ":"")+(c.supplier||"")+" – "+(catOf(c.categoryId)?.name||"")+(c.notes?" – "+c.notes:"")+" (petty cash, "+nm(c.empId)+")"),acctFor(c),c.net,c.vat,c.total,taxFor(c),S.cfg.paidThrough||"Petty Cash",S.cfg.currency,nm(c.empId),modelOf(c.modelId)?.name||"",lineOf(c.modelId),c.serial||"",c.id]);
function viewMonth(){
  const m=S.month; const L=S.claims.filter(c=>monthOf(c.date)===m); const pend=L.filter(c=>["submitted","returned"].includes(c.status));
  const toPost=L.filter(c=>c.status==="approved"); const posted=L.filter(c=>c.status==="posted");
  if(S.month_.m!==m||!S.month_.off) S.month_={m,off:new Set()}; const P=S.month_; const sel=toPost.filter(c=>!P.off.has(c.id));
  const kp=h("div",{class:"kpis"},h("div",{class:"kpi"},h("b",{text:money(sumT(L.filter(c=>["approved","posted"].includes(c.status))))}),h("span",{text:"Approved this month"})),h("div",{class:"kpi"},h("b",{text:money(sumT(posted))}),h("span",{text:"Posted"})),
    h("div",{class:"kpi"},h("b",{text:money(sumT(toPost))}),h("span",{text:"Waiting to post"})),h("div",{class:"kpi"},h("b",{style:"color:var(--"+(pend.length?"bad":"ok")+")",text:pend.length}),h("span",{text:"Still unapproved"})));
  const nNoR=toPost.filter(c=>!c.receipt).length, nNoAcc=toPost.filter(c=>!acctFor(c)).length;
  const nNoProj=toPost.filter(c=>!c.modelId).length, selNoProj=sel.filter(c=>!c.modelId).length;
  const checks=[[pend.length===0,"Every claim for the month is decided",`${pend.length} claim(s) dated ${m} are still waiting for approval or correction`],
    [nNoR===0,"All approved claims have a receipt",`${nNoR} approved claim(s) have no receipt`],
    [nNoProj===0,"Every claim has a project",`${nNoProj} approved claim(s) have no project – choose it in the table below before posting`],
    [nNoAcc===0,"Every claim has an accounting account",`${nNoAcc} claim(s) have no account – type it below or set it for the category in Setup`]];
  const chk=h("div",{class:"card"},h("h2",{text:"Month-end checklist"}),checks.map(([ok,t,b])=>h("div",{class:"check"},h("span",{class:"dot "+(ok?"ok":"warn")}),h("span",{text:ok?t:b}))));
  const rows=toPost.map(c=>h("tr",{},h("td",{},h("input",{type:"checkbox",checked:!P.off.has(c.id),onchange:e=>{e.target.checked?P.off.delete(c.id):P.off.add(c.id);render();}})),
    h("td",{text:c.date}),h("td",{},c.supplier||"?",h("div",{class:"muted"},nm(c.empId)+(c.invoiceNo?" · "+c.invoiceNo:""))),h("td",{class:"num",text:money(c.total)}),h("td",{class:"num",text:money(c.vat)}),
    h("td",{},h("select",{style:c.modelId?"":"border-color:var(--bad)",onchange:async e=>{await saveClaim({...c,modelId:e.target.value});}},h("option",{value:"",text:"– choose –"}),models().map(m=>h("option",{value:m.id,text:m.name,selected:c.modelId===m.id})))),
    h("td",{},h("input",{value:c.account||"",placeholder:acctOf(c)||"Account code / name",dir:"auto",onchange:async e=>{await saveClaim({...c,account:e.target.value.trim()});}}))));
  const tbl=toPost.length?h("div",{class:"card"},h("h2",{text:"Approved – ready for your accounting system"}),h("div",{class:"tbl-wrap"},h("table",{},h("thead",{},h("tr",{},["","Date","Supplier","Total","VAT","Project","Account (override)"].map(t=>h("th",{text:t,class:t==="Total"||t==="VAT"?"num":""})))),h("tbody",{},rows)))):h("div",{class:"card muted"},"Nothing waiting to post for "+m+".");
  const exp=toPost.length?h("div",{class:"card"},h("h2",{text:"Post to your accounting system"}),
    h("div",{},`${sel.length} expense(s) · ${S.cfg.currency} ${money(sumT(sel))} (VAT ${money(sumV(sel))}) · paid from ${S.cfg.paidThrough||"Petty Cash"}`),
    selNoProj?h("div",{class:"note bad",style:"margin:8px 0"},selNoProj+" selected expense(s) have no project. A project is required before posting – choose it in the table above."):null,
    h("div",{class:"muted",style:"margin:6px 0 10px"},"Download the list, enter or import it as cash expenses in Zoho, Wafeq, QuickBooks, Odoo or any system, then come back and mark them as posted so they cannot be exported twice."),
    h("div",{class:"row"},h("button",{class:"btn",style:"flex:0 0 auto",disabled:!sel.length||selNoProj>0,onclick:()=>saveBlob("petty-cash-"+m+".csv",new Blob([csvFor(EXP_HEAD,expRows(sel))],{type:"text/csv"}))},"Download CSV"),
      h("button",{class:"btn sec",style:"flex:0 0 auto",disabled:!sel.length||selNoProj>0,onclick:()=>saveBlob("petty-cash-"+m+".xlsx",buildXlsx(EXP_HEAD,expRows(sel),new Set([6,7,8]),"Cash expenses"))},"Download Excel"),
      h("button",{class:"btn amb",style:"flex:0 0 auto",disabled:!sel.length||selNoProj>0,onclick:()=>confirmBox("Mark as posted?",sel.length+" expense(s), "+S.cfg.currency+" "+money(sumT(sel))+". Do this only after they are entered in your accounting system.","Mark as posted",async()=>{
        for(const c of sel){await saveClaim({...c,status:"posted",postedAt:nowIso(),postedBy:S.me.name,history:(c.history||[]).concat([{at:nowIso(),by:S.me.name,action:"posted"}])});await logAct("posted",c);}
        S.month_={}; toast(sel.length+" expense(s) marked as posted.");})},"Mark selected as posted"))):null;
  const postedCard=posted.length?h("div",{class:"card"},h("h2",{text:"Already posted ("+posted.length+")"}),
    posted.slice(0,50).map(c=>h("div",{class:"sumrow",style:"align-items:center"},h("span",{},h("b",{text:c.supplier||"?"}),h("span",{class:"muted",text:"  "+c.date+" · "+nm(c.empId)})),
      h("span",{},h("b",{class:"num",text:money(c.total)}),isClosed(m)?null:h("button",{class:"btn sec sm",style:"margin-left:10px",onclick:()=>askReason("Undo posted","Move this back to Approved so it can be exported again.","Undo",async r=>{await saveClaim({...c,status:"approved",history:(c.history||[]).concat([{at:nowIso(),by:S.me.name,action:"unposted",comment:r}])});await logAct("unposted",c,r);toast("Moved back to Approved.");},{placeholder:"e.g. not entered after all"})},"Undo"))))):null;
  const close=h("div",{class:"card"},h("h2",{text:"Close "+m}),isClosed(m)?h("div",{},"Closed. No new claims can be dated in this month.",h("button",{class:"btn sec",style:"margin-left:10px",onclick:()=>setClosed(m,false)},"Re-open")):
    h("div",{},h("div",{class:"muted"},m>today().slice(0,7)?"This month has not started yet, so it cannot be closed.":"Closing blocks new claims for the month. Do this after everything is posted."),h("button",{class:"btn",style:"margin-top:8px",disabled:m>today().slice(0,7)||pend.length||toPost.length,onclick:()=>setClosed(m,true)},"Close month")));
  return h("div",{},kp,chk,tbl,exp,postedCard,close);
}
async function setClosed(m,v){const p={id:m,closed:v,by:S.me.name,at:nowIso()};S.periods[m]=p;await idb.put("periods",p);await logAct(v?"closed month":"re-opened month",{date:m},"");toast(v?"Month closed.":"Month re-opened.");}

/* ---------- activity ---------- */
const ACT_LABEL={submitted:"Submitted",resubmitted:"Resubmitted",withdrawn:"Withdrew",approved:"Approved",returned:"Returned",rejected:"Rejected",received:"Received file","received again":"Received correction",posted:"Posted",unposted:"Undid posting",deleted:"Deleted",deposit:"Recorded deposit","deposit edited":"Edited deposit","closed month":"Closed month","re-opened month":"Re-opened month","duplicate blocked":"Duplicate blocked","attendance edited":"Corrected attendance","go-live date":"Set go-live date","fleet edited":"Changed fleet entry","fleet deleted":"Deleted fleet entry"};
function viewAct(){
  const A=S.act; const who=[...new Set(S.activity.map(a=>a.by))].sort();
  const rows=S.activity.filter(a=>(!A.who||a.by===A.who)&&(A.action==="all"||a.action===A.action)).sort((a,b)=>String(b.at).localeCompare(String(a.at)));
  const acts=["all","submitted","received","approved","returned","rejected","posted","deposit","deposit edited","deleted","duplicate blocked","attendance edited"];
  const tools=h("div",{class:"card"},h("div",{class:"row",style:"align-items:flex-end"},
    h("div",{style:"flex:0 0 260px"},h("label",{style:"margin-top:0",text:"Person"}),h("select",{onchange:e=>{A.who=e.target.value;render();}},h("option",{value:"",text:"Everyone"}),who.map(u=>h("option",{value:u,text:u,selected:A.who===u})))),
    h("div",{},h("label",{style:"margin-top:0",text:"Action"}),h("div",{class:"pills"},acts.map(k=>h("button",{class:"pill"+(A.action===k?" on":""),onclick:()=>{A.action=k;render();}},k==="all"?"All":(ACT_LABEL[k]||k)))))));
  const adm=isAdmin(); A.sel=A.sel||new Set(); const shown=rows.slice(0,200);
  const delSel=()=>{ const ids=[...A.sel]; if(!ids.length) return;
    confirmBox("Delete "+ids.length+" activity entr"+(ids.length===1?"y":"ies")+"?","They are removed from the Activity list for everyone. The deletion itself is recorded in the deletion log.","Delete",async()=>{
      try{ for(const id of ids){ await idb.del("activity",id); } S.activity=S.activity.filter(a=>!A.sel.has(a.id));
        const au={id:uuid(),claimId:"",src:"activity",serial:"",supplier:"Activity log – "+ids.length+" entr"+(ids.length===1?"y":"ies")+" deleted",invoiceNo:"",date:today(),total:0,vat:0,empId:"",status:"cleanup",receipt:"",reason:"Deleted from Activity",deletedBy:S.me.name,deletedAt:nowIso()};
        S.audit.push(au); await idb.put("audit",au).catch(()=>{}); A.sel=new Set(); toast(ids.length+" activity entr"+(ids.length===1?"y":"ies")+" deleted."); }
      catch(e){ toast("Could not delete ("+(e.message||e)+")",true); } },true); };
  const adminBar=adm&&rows.length?h("div",{style:"display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px"},
    h("button",{class:"btn sec sm",onclick:()=>{shown.forEach(a=>A.sel.add(a.id));render();}},"Select all shown"),h("button",{class:"btn sec sm",onclick:()=>{A.sel=new Set();render();}},"Select none"),
    h("button",{class:"btn red sm",disabled:!A.sel.size,onclick:delSel},"Delete selected"+(A.sel.size?" ("+A.sel.size+")":"")),h("span",{class:"muted",text:"Use this to clean out test entries."})):null;
  const tbl=rows.length?h("div",{class:"tbl-wrap"},adminBar,h("table",{},h("thead",{},h("tr",{},(adm?[""]:[]).concat(["When","Who","Did","Employee","Supplier","Amount","Note"]).map((t,i)=>h("th",{text:t,class:i===(adm?6:5)?"num":""})))),
    h("tbody",{},shown.map(a=>h("tr",{},adm?h("td",{},h("input",{type:"checkbox",checked:A.sel.has(a.id),onchange:e=>{e.target.checked?A.sel.add(a.id):A.sel.delete(a.id);render();}})):null,h("td",{style:"white-space:nowrap",text:fmtAt(a.at)}),h("td",{style:"font-weight:600",text:a.by}),
      h("td",{},h("span",{class:"chip "+(a.action==="approved"?"approved":a.action==="rejected"||a.action==="deleted"||a.action==="duplicate blocked"?"rejected":a.action==="posted"?"posted":"submitted"),text:ACT_LABEL[a.action]||a.action})),
      h("td",{text:a.owner?nm(a.owner):"–"}),h("td",{text:a.supplier||"–"}),h("td",{class:"num",text:a.total?money(a.total):"–"}),h("td",{class:"muted",text:a.note||""}))))))
    :h("div",{class:"empty"},ic("rec",36),h("div",{text:"No activity yet. Every received claim, approval, rejection, deposit and deletion will appear here."}));
  return h("div",{},tools,h("div",{class:"card"},h("h2",{},"Activity",h("span",{class:"hint",text:rows.length+" event"+(rows.length===1?"":"s")})),tbl));
}

/* ---------- team ---------- */
function canonEmp(id){ if(S.roster[id]) return id; const hit=Object.values(S.roster).find(r=>(r.aliases||[]).includes(id)); return hit?hit.id:id; }
async function mergeEmployee(fromId,toId){
  const to=S.roster[toId],from=S.roster[fromId]; if(!to||!from||fromId===toId) return;
  for(const c of S.claims.filter(x=>x.empId===fromId)) await saveClaim({...c,empId:toId,empName:to.name});
  for(const a of S.advances.filter(x=>x.empId===fromId)) await saveAdvance({...a,empId:toId});
  to.aliases=[...new Set([...(to.aliases||[]),fromId,...(from.aliases||[])])]; await saveRoster(to); delete S.roster[fromId]; await idb.del("roster",fromId);
  await logAct("merged employees",{supplier:from.name+" → "+to.name},""); toast(from.name+" merged into "+to.name+". Send "+to.name+" an update file so their phone follows.");
}
function viewTeam(){
  if(S.cloud) return viewTeamCloud();
  const P=people(); const f={name:"",position:"",phone:""};
  const rows=P.map(p=>{const stat=p.claims.length;const used=p.claims.length||p.adv.length;const isMe=p.id===S.me.empId;
    return h("tr",{},h("td",{},h("div",{style:"display:flex;align-items:center;gap:10px"},h("div",{class:"avatar",style:"background:var(--accent-soft);color:var(--accent-deep);box-shadow:none;width:32px;height:32px",text:initials(p.name)}),
        h("div",{},h("input",{value:p.name,style:"font-weight:650;min-width:170px;padding:6px 8px;font-size:13.5px",dir:"auto",onchange:async e=>{const v=e.target.value.trim();if(v.length<3){e.target.value=p.name;return toast("Enter the full name.",true);}await saveRoster({...S.roster[p.id],name:v});toast("Name updated.");}}),
          h("input",{value:p.position||"",placeholder:"Position",style:"margin-top:4px;min-width:170px;padding:6px 8px;font-size:12.5px",dir:"auto",onchange:async e=>{await saveRoster({...S.roster[p.id],position:e.target.value.trim()});}})))),
      h("td",{},h("input",{value:p.phone||"",placeholder:"+966…",style:"min-width:130px;padding:7px 9px;font-size:13px",onchange:async e=>{await saveRoster({...S.roster[p.id],phone:e.target.value.trim()});toast("Phone saved.");}})),
      h("td",{},isMe?h("span",{class:"chip approved",text:"You"}):p.statementAt?h("span",{class:"chip approved",text:"Update sent "+fmtAt(p.statementAt).slice(0,10)}):h("span",{class:"chip submitted",text:"No file sent yet"}),needsUpdate(p.id)&&!isMe?h("div",{class:"muted",style:"font-size:12px;margin-top:3px",text:"Has news since last file"}):null),
      h("td",{class:"num",text:stat}),h("td",{class:"num",style:"font-weight:650;color:"+balCls(p.b),text:p.b.reimburse>0?"−"+money(p.b.reimburse):money(Math.max(0,p.b.avail))}),
      h("td",{style:"text-align:right;white-space:nowrap"},!isMe?h("button",{class:"btn sm",onclick:()=>sendStatement(p.id)},ic("send",14),p.statementAt?"Send update":"Send invite"):null,
        !isMe&&P.length>1?h("select",{style:"width:auto;margin-left:6px;padding:5px 8px;font-size:12.5px",title:"Merge this person into another (duplicates)",onchange:e=>{const to=e.target.value;e.target.value="";if(to)confirmBox("Merge employees?","All of "+p.name+"'s claims and deposits move to "+S.roster[to].name+". This cannot be undone.","Merge",()=>mergeEmployee(p.id,to),true);}},h("option",{value:"",text:"Merge into…"}),P.filter(o=>o.id!==p.id).map(o=>h("option",{value:o.id,text:o.name}))):null,
        !isMe?h("button",{class:"btn sec sm",style:"margin-left:6px",disabled:!!used,title:used?"Has claims or deposits – cannot remove":"Remove",onclick:()=>confirmBox("Remove "+p.name+"?","They have no claims or deposits.","Remove",async()=>{delete S.roster[p.id];await idb.del("roster",p.id);toast("Removed.");},true)},"Remove"):null));});
  const add=h("div",{class:"row",style:"align-items:flex-end;margin-top:14px"},
    h("div",{style:"flex:2"},h("label",{style:"margin-top:0",text:"Full name"}),h("input",{dir:"auto",oninput:e=>f.name=e.target.value})),h("div",{style:"flex:2"},h("label",{style:"margin-top:0",text:"Position"}),h("input",{dir:"auto",oninput:e=>f.position=e.target.value})),
    h("div",{style:"flex:1.4"},h("label",{style:"margin-top:0",text:"Phone"}),h("input",{oninput:e=>f.phone=e.target.value})),
    h("button",{class:"btn",style:"flex:0 0 auto",onclick:async()=>{if(f.name.trim().length<3)return toast("Enter the employee's full name.",true);await saveRoster({id:uuid(),name:f.name.trim(),position:f.position.trim(),phone:f.phone.trim(),createdAt:nowIso()});toast(f.name.trim()+" added. Tap Send invite to give them their file.");}},"Add employee"));
  return h("div",{},h("div",{class:"card"},h("h2",{},"Employees",h("span",{class:"hint",text:P.length+" people"})),
    h("div",{class:"muted",style:"margin-bottom:10px"},"Add each employee, then tap Send invite. They open the file on their phone and are ready to scan, with your categories and their balance. Employees who join by entering their own name appear here automatically when you open their first claims file – merge them if a person shows up twice."),
    P.length?h("div",{class:"tbl-wrap"},h("table",{},h("thead",{},h("tr",{},["Name","Phone","Files","Claims","Balance",""].map((t,i)=>h("th",{text:t,class:i===3||i===4?"num":""})))),h("tbody",{},rows))):h("div",{class:"empty"},h("div",{text:"No employees yet."})),add),
    statementCard());
}

/* ---------- setup ---------- */
function viewSetup(){
  if(!S.cfgEdit) S.cfgEdit=JSON.parse(JSON.stringify(S.cfg)); const c=S.cfgEdit;
  const txt=(label,key,type)=>h("div",{},h("label",{text:label}),h("input",{type:type||"text",step:type==="number"?"0.01":null,value:c[key]??"",dir:"auto",oninput:e=>{c[key]=type==="number"?+e.target.value:e.target.value;}}));
  const catRows=c.categories.map((x,i)=>h("tr",{},h("td",{},h("input",{value:x.name,dir:"auto",oninput:e=>{x.name=e.target.value;}})),h("td",{},h("input",{value:x.account||"",placeholder:"e.g. 5210 Fuel expense",dir:"auto",oninput:e=>{x.account=e.target.value;}})),h("td",{},h("button",{class:"btn sec",onclick:()=>{c.categories.splice(i,1);render();}},"✕"))));
  const modRows=c.models.map((x,i)=>h("tr",{},h("td",{},h("input",{value:x.name,dir:"auto",placeholder:"Project",oninput:e=>{x.name=e.target.value;}})),h("td",{},h("input",{value:x.line||"",placeholder:"Business line",dir:"auto",list:"bizlines",oninput:e=>{x.line=e.target.value;}})),h("td",{},h("button",{class:"btn sec",onclick:()=>{c.models.splice(i,1);render();}},"✕"))));
  const save=async()=>{
    const out=JSON.parse(JSON.stringify(c)); out.id="cfg"; out.categories=out.categories.filter(x=>x.name.trim()).map(x=>({...x,name:x.name.trim(),id:x.id||("c"+Math.random().toString(36).slice(2,8))}));
    out.models=out.models.filter(x=>x.name.trim()).map(x=>({...x,name:x.name.trim(),line:(x.line||"").trim(),id:x.id||("m"+Math.random().toString(36).slice(2,8))}));
    if(!out.categories.length) return toast("Keep at least one category.",true); if(!out.models.length) out.models=[{id:"general",name:"General"}];
    if(!(out.vatRate>=0&&out.vatRate<1)) return toast("VAT rate must be between 0 and 1 (0.15 = 15%).",true);
    S.cfg=out; await saveCfg(); S.cfgEdit=null; toast(S.cloud?"Setup saved. Everyone sees it right away.":"Setup saved. Send employees an update so their phones get the new categories.");
  };
  const pinIn=h("input",{type:"password",inputmode:"numeric",placeholder:S.me.pinHash?"New PIN (leave empty to keep)":"4+ digits"});
  const restore=filePick("application/json,.json",false,async fs=>{try{const b=await readBundle(fs[0]);if(b.type!=="backup")throw new Error("This is not a backup file.");
    confirmBox("Restore this backup?","Everything on this device is replaced by the backup from "+fmtAt(b.exportedAt)+". This cannot be undone.","Restore",async()=>{await restoreBackup(b);S.cfgEdit=null;S.unlocked=true;toast("Backup restored.");},true);}catch(e){toast(e.message,true);}});
  const C=S.clr=S.clr||{txt:""};
  const wipe=h("button",{class:"btn red",disabled:C.txt.trim().toUpperCase()!=="CLEAR",onclick:async()=>{
    for(const s of ["claims","advances","activity","blobs"]) await idb.clear(s); S.claims=[];S.advances=[];S.activity=[];S.clr=null;
    const a={id:uuid(),src:"cleanup",supplier:"Test data cleared",reason:"Cleared by "+S.me.name,deletedBy:S.me.name,deletedAt:nowIso(),total:0,status:"cleanup"}; S.audit.push(a); await idb.put("audit",a); toast("Claims, deposits, activity and receipts cleared. Employees and settings kept.");}},"Clear data");
  const view=h("div",{},
    h("div",{class:"card"},h("h2",{text:"Company"}),h("div",{class:"row"},txt("Company","company"),txt("Serial prefix (e.g. RP gives RP-0001)","prefix")),
      h("div",{class:"row"},txt("Currency","currency"),txt("VAT rate (0.15 = 15%)","vatRate","number"),txt("Paid-through account name","paidThrough")),
      h("label",{style:"display:flex;gap:8px;align-items:center;color:var(--ink)"},h("input",{type:"checkbox",checked:c.enforceBalance,onchange:e=>{c.enforceBalance=e.target.checked;}}),"Warn when a claim exceeds the employee's balance")),
    h("div",{class:"card"},h("h2",{text:"Categories → default account in your accounting system"}),h("table",{},h("tbody",{},catRows)),h("button",{class:"btn sec sm",style:"margin-top:8px",onclick:()=>{c.categories.push({id:"",name:"",account:""});render();}},"+ Add category")),
    accountsCard(),
    pasteCard("Paste a list of expense accounts","One per line, like: 5213 Repairs and Maintenance  (account code first, then the name). The code becomes the default account.",c.categories,"c",true),
    h("div",{class:"card"},h("h2",{text:"Projects → business line"}),h("div",{class:"muted",style:"margin-bottom:8px",text:"The dashboard totals both. If the business line is empty, the entry is counted as its own business line."}),h("datalist",{id:"bizlines"},[...new Set(c.models.map(x=>(x.line||"").trim()).filter(Boolean))].map(v=>h("option",{value:v}))),h("table",{},h("tbody",{},modRows)),h("button",{class:"btn sec sm",style:"margin-top:8px",onclick:()=>{c.models.push({id:"",name:""});render();}},"+ Add project")),
    pasteCard("Paste a list of projects / business lines","One per line. To set the business line too, write: Project | Business line",c.models,"m",false),
    h("button",{class:"btn",onclick:save},"Save setup"),
    h("div",{class:"card",style:"margin-top:16px"},h("h2",{text:"Security"}),h("div",{class:"muted",style:"margin-bottom:8px"},"A PIN locks this device screen. It does not encrypt the data."),pinIn,
      h("div",{class:"row",style:"margin-top:10px"},h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:async()=>{const v=pinIn.value;if(v&&!/^\d{4,}$/.test(v))return toast("The PIN must be at least 4 digits.",true);if(!v)return toast("Type a new PIN first.",true);await setPin(v);pinIn.value="";toast("PIN saved.");}},"Save PIN"),
        S.me.pinHash?h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:async()=>{await setPin("");toast("PIN removed.");}},"Remove PIN"):null)),
    h("div",{class:"card"},h("h2",{text:"Backup"}),h("div",{class:"muted",style:"margin-bottom:10px"},"All data is stored only in this browser. Clearing browser data or losing this device loses it. Save a backup file regularly and keep it somewhere safe (it includes receipts)."),
      h("div",{class:"row"},h("button",{class:"btn",style:"flex:0 0 auto",onclick:async()=>{const b=await buildBackup();saveBlob("PCT_backup_"+safeName(S.cfg.company)+"_"+today()+".json",jsonBlob(b));S.me.lastBackupAt=nowIso();await saveMe();toast("Backup saved to your downloads.");}},"Download backup"),
        h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>restore.click()},"Restore from backup")),
      S.me.lastBackupAt?h("div",{class:"muted",style:"margin-top:8px",text:"Last backup: "+fmtAt(S.me.lastBackupAt)}):null),
    h("div",{class:"card"},h("h2",{text:"Clear test data"}),h("div",{class:"muted",style:"margin-bottom:8px"},"Removes claims, deposits, activity and receipts. Employees, settings and the deletion log stay."),
      h("label",{text:"Type CLEAR to confirm"}),h("input",{value:C.txt,style:"max-width:200px",oninput:e=>{C.txt=e.target.value;wipe.disabled=C.txt.trim().toUpperCase()!=="CLEAR";}}),h("div",{style:"margin-top:10px"},wipe)));
  if(S.cloud){ for(let i=0;i<3;i++) view.lastElementChild.remove(); view.append(testCard(),...cloudSetupCards()); }
  return view;
}


/* ---------- Wafeq accounts: tick the ones to use as expense types ---------- */
function accountsCard(){
  const have=()=>new Map(S.cfg.categories.map(c=>[(accOf(c)||[])[0],c]).filter(x=>x[0]));
  const open=()=>{ const H=have(), pickd=new Set(ACCOUNTS.filter(a=>H.has(a[0])||a[6]).map(a=>a[0])); let q=""; const list=h("div",{style:"max-height:46vh;overflow:auto;border:1px solid var(--line);border-radius:12px"}), cnt=h("div",{class:"muted",style:"margin:8px 0"}), err=h("div",{class:"note bad",style:"display:none;margin:10px 0 0"});
    const draw=()=>{ const t=q.trim().toLowerCase(), top=list.scrollTop, A=ACCOUNTS.filter(a=>!t||a.slice(0,5).some(v=>String(v).toLowerCase().includes(t)));
      list.replaceChildren(...GROUPS.flatMap(([k,title])=>{const g=A.filter(a=>a[5]===k); if(!g.length) return []; const tick=(a,on)=>{if(H.has(a[0]))return;on?pickd.add(a[0]):pickd.delete(a[0]);};
        return [h("label",{style:"display:flex;gap:10px;align-items:center;margin:0;padding:10px 12px;background:var(--surface2);border-bottom:1px solid var(--line);cursor:pointer;color:var(--ink);font-weight:700;font-size:13px"},h("input",{type:"checkbox",checked:g.every(a=>pickd.has(a[0])),onchange:e=>{g.forEach(a=>tick(a,e.target.checked));draw();}}),title),
          ...g.map(a=>h("label",{style:"display:flex;gap:10px;align-items:center;margin:0;padding:9px 12px;border-bottom:1px solid var(--line);cursor:pointer;color:var(--ink)"},h("input",{type:"checkbox",checked:pickd.has(a[0]),disabled:H.has(a[0]),onchange:e=>{tick(a,e.target.checked);draw();}}),h("span",{style:"flex:1"},a[1]),H.has(a[0])?h("span",{class:"muted",text:"already in"}):null,h("span",{class:"xpc",text:a[0]})))];}));
      list.scrollTop=top; cnt.textContent=[...pickd].filter(c=>!H.has(c)).length+" to add · "+H.size+" already in your list"; };
    const bg=modal("Expense accounts from Wafeq",[h("div",{class:"muted",text:"Everyday operating expenses are ticked for you. Salaries, bank fees, rent and insurance are not, because they are not paid from petty cash."}),h("input",{type:"search",style:"margin-top:10px",placeholder:"Search by name or code…",oninput:e=>{q=e.target.value;draw();}}),cnt,list,err,
      h("div",{class:"row",style:"margin-top:14px;justify-content:flex-end"},h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>bg.remove()},"Cancel"),h("button",{class:"btn",style:"flex:0 0 auto",onclick:async e=>{ e.target.disabled=true;
        /* accounts already in the list keep their id (so claims stay linked) and take the exact Wafeq code and name */
        const cur=S.cfg, seen=new Set(), L=cur.categories.map(c=>{const a=accOf(c); if(!a||seen.has(a[0])) return c; seen.add(a[0]); return {...c,name:a[1],account:a[0]+" "+a[1]};});
        const add=ACCOUNTS.filter(a=>pickd.has(a[0])&&!seen.has(a[0])).map(a=>({id:"w"+a[0],name:a[1],account:a[0]+" "+a[1]}));
        try{ S.cfg={...cur,categories:[...L,...add]}; await saveCfg(); S.cfgEdit=null; bg.remove(); toast(add.length+" expense accounts added. You now have "+S.cfg.categories.length+". Choose who may use them in Team."); }
        catch(z){ S.cfg=cur; e.target.disabled=false; err.style.display="block"; err.textContent="Could not save ("+(z.message||z)+")"; } }},"Save"))],{wide:true}); draw(); };
  return h("div",{class:"card"},h("h2",{},"Expense accounts from Wafeq",h("span",{class:"hint",text:have().size+" of "+ACCOUNTS.length+" in use"})),h("div",{class:"muted",style:"margin-bottom:10px",text:"Add operating expenses with their Wafeq code. The code goes into the month-end export, ready for upload to Wafeq."}),h("button",{class:"btn",onclick:open},"Choose accounts"));
}

/* ---------- testing period (shared database): go-live date and one-tap clean start ---------- */
function testCard(){
  let d=goLive(),txt=""; const on=testing();
  const go=h("button",{class:"btn red",style:"margin-top:10px",disabled:true,onclick:()=>confirmBox("Clear all test data?","Deletes "+S.claims.length+" expenses, "+S.advances.length+" deposits, all receipts, attendance and activity, for everyone. It cannot be undone. Team, PINs, salaries and Setup stay.","Clear everything",clearTests,true)},"Clear all test data");
  return h("div",{class:"card",id:"clearCard"},h("h2",{text:"Testing and go-live"}),h("label",{style:"margin-top:0",text:"Go-live date"}),h("input",{type:"date",value:d,style:"max-width:220px",oninput:e=>d=e.target.value}),
    h("button",{class:"btn sec sm",style:"margin-left:8px",onclick:async()=>{if(!d)return toast("Choose a date.",true);const old=S.cfg;try{S.cfg={...S.cfg,goLive:d};await saveCfg();await logAct("go-live date",{date:d},"");S.cfgEdit=null;toast("Go-live date saved.");}catch(e){S.cfg=old;toast("Could not save ("+(e.message||e)+")",true);}}},"Save date"),
    h("div",{class:"muted",style:"margin:10px 0",text:on?"Until this date you can delete any entry, including posted ones. From this date, posted entries and closed months are locked.":"The app is live. Posted entries and closed months are locked."}),
    on?h("div",{},h("label",{text:"Clean start: type CLEAR to switch on the button"}),h("input",{style:"max-width:220px",autocapitalize:"characters",oninput:e=>{txt=e.target.value;go.disabled=txt.trim().toUpperCase()!=="CLEAR";}}),h("div",{},go)):null);
}
async function clearTests(){
  if(S.busy) return; S.busy=true; const files=[...new Set([...S.claims.map(c=>c.receipt),...S.advances.map(a=>a.proof)].filter(Boolean))]; let left=0;
  try{
    const {error}=await CLOUD.sb.rpc("admin_clear_tests"); if(error) throw error;
    for(let i=0;i<files.length;i+=100){ const r=await CLOUD.sb.storage.from("receipts").remove(files.slice(i,i+100)); if(r.error) left+=files.slice(i,i+100).length; }
    S.att.edit=null; await CLOUD.reload(); S.msg={t:"All test data cleared. The next expense starts at number 0001."+(left?" "+left+" receipt files could not be deleted from storage.":""),bad:!!left};
  }catch(e){ S.msg={t:/admin_clear_tests/.test(e.message||"")?"First run the database update (Attendance tab, Copy the update).":"Could not clear: "+CLOUD.friendly(e),bad:true}; }
  S.busy=false; render(); window.scrollTo(0,0);
}

/* paste a whole list (e.g. copied from the accounting system) into categories or business lines */
function pasteCard(title,hint,list,pfx,withAccount){
  let txt=""; const ta=h("textarea",{rows:5,dir:"auto",oninput:e=>txt=e.target.value});
  const parse=()=>txt.split(/\r?\n/).map(l=>l.trim()).filter(Boolean).map(l=>{ if(!withAccount){const p=l.split(/\t|\|/).map(v=>v.trim());return p[1]?{name:p[0],line:p[1]}:{name:p[0]};} const m=l.match(/^(\d[\d.-]*)\s+(.+)$/); return m?{name:m[2].trim(),account:m[1]+" "+m[2].trim()}:{name:l,account:""}; });
  const mk=x=>({id:pfx+Math.random().toString(36).slice(2,8),...x});
  return h("div",{class:"card"},h("h2",{text:title}),h("div",{class:"muted",style:"margin-bottom:8px",text:hint}),ta,
    h("div",{class:"row",style:"margin-top:10px"},
      h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>{const it=parse(); if(!it.length) return toast("Paste at least one line.",true); const have=new Set(list.map(x=>x.name.trim().toLowerCase())); let n=0; it.forEach(x=>{ if(!have.has(x.name.toLowerCase())){list.push(mk(x));have.add(x.name.toLowerCase());n++;} }); toast(n+" added. Press Save setup at the bottom."); render();}},"Add these"),
      h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>{const it=parse(); if(!it.length) return toast("Paste at least one line.",true); confirmBox("Replace the whole list?","Entries with the same name stay linked to their claims. Claims that use a name missing from the new list will show as Not set on the dashboard, where you can choose again.","Replace",()=>{const old=new Map(list.map(x=>[x.name.trim().toLowerCase(),x])); list.splice(0,list.length,...it.map(x=>{const o=old.get(x.name.toLowerCase());return o?{...o,...x,id:o.id||mk(x).id}:mk(x);})); toast(it.length+" entries loaded. Press Save setup at the bottom."); render();},true);}},"Replace the list")));
}
