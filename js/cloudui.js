/* Petty Cash Tracker – screens for shared-database mode: sign in, team, account. MIT licensed. */
"use strict";

/* ---------- sign in / first activation ---------- */
function viewCloudLogin(){
  const st={mode:"in",code:"",pin:"",pin2:"",busy:false}; const wrap=h("div",{class:"lock"}); const box=h("div");
  const err=h("div",{class:"note bad",style:"display:none;margin:0 0 10px"});
  const show=t=>{err.style.display=t?"block":"none";err.textContent=t||"";};
  const go=async()=>{
    if(st.busy) return; show("");
    if(!CLOUD.okCode(st.code)) return show("Enter your employee code.");
    if(!CLOUD.okPin(st.pin)) return show("The PIN is 6 to 12 digits.");
    if(st.mode==="act"&&st.pin!==st.pin2) return show("The two PINs are not the same.");
    st.busy=true; draw();
    try{ if(st.mode==="act") await CLOUD.activate(st.code,st.pin); else await CLOUD.login(st.code,st.pin); S.cloudErr=null; S.tab=""; S.msg=null; render(); return; }
    catch(e){ st.busy=false; draw(); show(e.message||String(e)); }
  };
  function draw(){
    const act=st.mode==="act";
    box.replaceChildren(h("form",{onsubmit:e=>{e.preventDefault();go();}},
      h("label",{style:"margin-top:0",text:"Employee code"}),
      h("input",{name:"username",autocomplete:"username",autocapitalize:"characters",autocorrect:"off",spellcheck:"false",placeholder:"e.g. EMP-001",value:st.code,oninput:e=>st.code=e.target.value}),
      h("label",{text:act?"Choose a PIN (6 to 12 digits)":"PIN"}),
      h("input",{type:"password",name:"password",autocomplete:act?"new-password":"current-password",inputmode:"numeric",value:st.pin,oninput:e=>st.pin=e.target.value}),
      act?h("div",{},h("label",{text:"Repeat the PIN"}),h("input",{type:"password",autocomplete:"new-password",inputmode:"numeric",value:st.pin2,oninput:e=>st.pin2=e.target.value})):null,
      h("button",{class:"btn",type:"submit",style:"width:100%;margin-top:16px",disabled:st.busy},st.busy?"Please wait…":(act?"Activate and sign in":"Sign in"))),
      h("div",{class:"muted",style:"margin-top:14px;font-size:13px;text-align:center"},
        act?h("a",{href:"#",onclick:e=>{e.preventDefault();st.mode="in";show("");draw();}},"Back to sign in")
           :h("span",{},"First time as the owner? ",h("a",{href:"#",onclick:e=>{e.preventDefault();st.mode="act";show("");draw();}},"Activate my code"))));
  }
  draw();
  wrap.append(h("div",{class:"card"},h("div",{style:"display:flex;align-items:center;gap:12px;margin-bottom:14px"},h("div",{class:"logo"},"PC"),
    h("div",{},h("b",{style:"font-size:17px",text:"Petty Cash Tracker"}),h("div",{class:"muted",text:"Sign in with your employee code and PIN"}))),
    S.cloudErr?h("div",{class:"note bad",style:"margin:0 0 10px",text:S.cloudErr}):null,err,box),
    h("div",{class:"muted",style:"margin-top:12px;font-size:12px;text-align:center"},"Your code and PIN come from the admin. Lost your PIN? Ask the admin to reset it."));
  return wrap;
}

/* ---------- sidebar sign-out ---------- */
function cloudChrome(){
  const foot=document.querySelector(".sidefoot"); if(!foot) return; let b=document.getElementById("signout");
  if(!S.cloud||!S.me){ if(b) b.remove(); return; }
  if(!b){ b=h("button",{id:"signout",class:"btn sec sm",style:"margin-left:auto;flex:0 0 auto",onclick:()=>confirmBox("Sign out?","You will need your code and PIN to sign in again.","Sign out",()=>CLOUD.logout())},"Sign out"); foot.append(b); }
}

/* ---------- my account ---------- */
function changePinModal(){
  const f={o:"",n:"",n2:""}; const err=h("div",{class:"note bad",style:"display:none;margin-top:10px"});
  const bg=modal("Change my PIN",[h("label",{style:"margin-top:0",text:"Current PIN"}),h("input",{type:"password",inputmode:"numeric",autocomplete:"current-password",oninput:e=>f.o=e.target.value}),
    h("label",{text:"New PIN (6 to 12 digits)"}),h("input",{type:"password",inputmode:"numeric",autocomplete:"new-password",oninput:e=>f.n=e.target.value}),
    h("label",{text:"Repeat the new PIN"}),h("input",{type:"password",inputmode:"numeric",autocomplete:"new-password",oninput:e=>f.n2=e.target.value}),err,
    h("div",{class:"row",style:"margin-top:16px;justify-content:flex-end"},h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>bg.remove()},"Cancel"),
      h("button",{class:"btn",style:"flex:0 0 auto",onclick:async()=>{
        const bad=t=>{err.style.display="block";err.textContent=t;};
        if(!CLOUD.okPin(f.n)) return bad("The new PIN must be 6 to 12 digits."); if(f.n!==f.n2) return bad("The two new PINs are not the same.");
        try{await CLOUD.changePin(S.me.code,f.o,f.n);bg.remove();toast("PIN changed.");}catch(e){bad(e.message||String(e));}}},"Save new PIN"))]);
}
function accountCard(){
  const role={admin:"Admin",approver:"Approver",employee:"Employee"}[S.me.role];
  return h("div",{class:"card"},h("h2",{text:"My account"}),
    h("div",{class:"sumrow"},h("span",{text:"Name"}),h("b",{text:S.me.name})),h("div",{class:"sumrow"},h("span",{text:"Employee code"}),h("b",{text:S.me.code})),h("div",{class:"sumrow"},h("span",{text:"Role"}),h("b",{text:role})),
    h("div",{class:"row",style:"margin-top:12px"},h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:changePinModal},"Change my PIN"),
      h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>confirmBox("Sign out?","You will need your code and PIN to sign in again.","Sign out",()=>CLOUD.logout())},"Sign out")),
    S.me.role==="employee"?h("div",{class:"muted",style:"margin-top:10px",text:"Your claims go straight to your approver. Nothing to send."}):null);
}

/* ---------- team (admin) ---------- */
const randPin=()=>{const a=new Uint32Array(1);crypto.getRandomValues(a);return String(100000+(a[0]%900000));};
function nextCode(){const used=new Set(Object.values(S.roster).map(r=>String(r.code||"").toUpperCase()));let n=Object.keys(S.roster).length;do{n++;}while(used.has("EMP-"+String(n).padStart(3,"0")));return "EMP-"+String(n).padStart(3,"0");}
/* WhatsApp: open the desktop/phone app directly (whatsapp://), with a small "web" fallback link */
function waBtn(label,digits,text,cls,style){
  const q="text="+encodeURIComponent(text), ph=digits?"phone="+digits+"&":"";
  return h("span",{style:"display:inline-flex;align-items:center;gap:6px;"+(style||"")},
    h("a",{class:cls||"btn sec",style:"text-decoration:none;text-align:center;flex:1",href:"whatsapp://send?"+ph+q},label),
    h("a",{class:"muted",style:"font-size:12px;white-space:nowrap",target:"_blank",rel:"noopener",title:"Open WhatsApp Web instead (if the app does not open)",href:"https://wa.me/"+(digits||"")+"?"+q},"web"));
}
function inviteText(code,pin){return (S.cfg?.company||"Petty cash")+" – petty cash app\nOpen: "+CLOUD.shareLink()+"\nEmployee code: "+code+"\nPIN: "+pin+"\nPlease change your PIN after you sign in (My expenses > Change my PIN).";}
function resetPinModal(p){
  let pin=randPin(); const err=h("div",{class:"note bad",style:"display:none;margin-top:10px"}); const inp=h("input",{value:pin,inputmode:"numeric",oninput:e=>pin=e.target.value});
  const bg=modal("Reset PIN – "+p.name,[h("div",{class:"muted",text:"Choose a new PIN (6 to 12 digits) and tell "+p.name+". They can change it after signing in."}),h("label",{text:"New PIN"}),inp,err,
    h("div",{class:"row",style:"margin-top:16px;justify-content:flex-end"},h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>bg.remove()},"Cancel"),
      h("button",{class:"btn",style:"flex:0 0 auto",onclick:async()=>{try{await CLOUD.resetPin(p.id,p.code,pin);bg.remove();S.invite={name:p.name,phone:p.phone,code:p.code,pin};render();}catch(e){err.style.display="block";err.textContent=e.message||String(e);}}},"Reset PIN"))]);
}
/* PIN sheets are kept in this browser only (so a refresh does not lose them) until the admin clears them or signs out */
function stashLoad(){ if(S._stash) return; S._stash=1; try{const d=JSON.parse(localStorage.getItem("pct-pins")||"null"); if(d){ if(!S.invite&&d.invite) S.invite=d.invite; if(!S.bulkRes&&d.bulk) S.bulkRes=d.bulk; }}catch(e){} }
function stashSave(){ try{ if(S.invite||S.bulkRes) localStorage.setItem("pct-pins",JSON.stringify({invite:S.invite||null,bulk:S.bulkRes||null})); else localStorage.removeItem("pct-pins"); }catch(e){} }
function inviteCard(){
  const iv=S.invite; if(!iv) return null; const t=inviteText(iv.code,iv.pin); const digits=String(iv.phone||"").replace(/\D/g,"").replace(/^00/,"");
  return h("div",{class:"card",style:"border-color:var(--accent)"},h("h2",{},"Give this to "+iv.name,h("span",{class:"hint",text:"shown once – the PIN is not stored anywhere readable"})),
    h("pre",{style:"white-space:pre-wrap;background:var(--soft,#f4f6f6);padding:12px;border-radius:10px;font:13px/1.5 ui-monospace,Consolas,monospace;margin:0 0 12px",text:t}),
    h("div",{class:"row"},h("button",{class:"btn",style:"flex:0 0 auto",onclick:async()=>{try{await navigator.clipboard.writeText(t);toast("Copied. Paste it into WhatsApp or SMS.");}catch(e){toast("Select the text and copy it.",true);}}},"Copy"),
      waBtn("Open in WhatsApp",digits,t,"btn sec","flex:0 0 auto"),
      h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>{S.invite=null;stashSave();render();}},"Done")));
}

/* ---------- per-employee spending limit and assigned expense types (admin) ---------- */
async function saveLimits(){ await idb.put("limits",{id:"limits",data:S.limits||{}}); }
function limitCell(p){
  const L=limitOf(p.id); const n=(L.cats||[]).length;
  return h("div",{style:"min-width:170px"},
    h("div",{style:"font-size:13px;font-weight:600",text:L.cap?money(L.cap)+" / "+(L.per==="day"?"day":"month"):"No limit"}),
    h("div",{class:"muted",style:"font-size:12px",text:n?n+" of "+cats().length+" expense types allowed":"All expense types allowed"}),
    h("button",{class:"btn sec sm",style:"margin-top:6px",onclick:()=>limitsModal(p)},"Allowed expenses & limit"));
}
function limitsModal(p){
  const L={cap:limitOf(p.id).cap||"",per:limitOf(p.id).per||"month",cats:new Set(limitOf(p.id).cats||[])}; let q="";
  const list=h("div",{style:"max-height:300px;overflow:auto;border:1px solid var(--line);border-radius:12px"}); const cnt=h("div",{class:"muted",style:"margin:6px 0"});
  const draw=()=>{const t=q.trim().toLowerCase(); const m=cats().filter(c=>!t||c.name.toLowerCase().includes(t)||String(c.account||"").toLowerCase().includes(t));
    list.replaceChildren(...grouped(m).flatMap(g=>[h("label",{style:"display:flex;gap:10px;align-items:center;margin:0;padding:10px 12px;background:var(--surface2);border-bottom:1px solid var(--line);cursor:pointer;color:var(--ink);font-weight:700;font-size:13px"},h("input",{type:"checkbox",checked:g.items.every(c=>L.cats.has(c.id)),onchange:e=>{g.items.forEach(c=>e.target.checked?L.cats.add(c.id):L.cats.delete(c.id));draw();}}),g.title),...g.items.map(c=>h("label",{style:"display:flex;gap:10px;align-items:center;margin:0;padding:9px 12px;border-bottom:1px solid var(--line);cursor:pointer;color:var(--ink)"},h("input",{type:"checkbox",checked:L.cats.has(c.id),onchange:e=>{e.target.checked?L.cats.add(c.id):L.cats.delete(c.id);draw();}}),h("span",{style:"flex:1"},c.name),h("span",{class:"xpc",text:codeOf(c)})))]));
    cnt.textContent=L.cats.size?L.cats.size+" of "+cats().length+" allowed":"None ticked = all expense types allowed";};
  const bg=modal("Allowed expenses and limit – "+p.name,[
    h("div",{class:"muted",style:"margin-bottom:8px"},"The limit counts every claim that is pending, approved or posted. When a claim would go over it, the employee cannot submit it."),
    h("div",{class:"row"},h("div",{},h("label",{text:"Spending limit ("+(S.cfg.currency||"SAR")+") – leave empty for no limit"}),h("input",{type:"number",step:"0.01",inputmode:"decimal",value:L.cap,oninput:e=>{L.cap=e.target.value;}})),
      h("div",{},h("label",{text:"Per"}),h("select",{onchange:e=>{L.per=e.target.value;}},h("option",{value:"month",text:"Month",selected:L.per!=="day"}),h("option",{value:"day",text:"Day",selected:L.per==="day"})))),
    h("label",{text:"Expense types this person may use"}),h("input",{placeholder:"Search the list…",dir:"auto",oninput:e=>{q=e.target.value;draw();}}),cnt,list,
    h("div",{class:"row",style:"margin-top:10px"},h("button",{class:"btn sec sm",style:"flex:0 0 auto",onclick:()=>{cats().forEach(c=>L.cats.add(c.id));draw();}},"Tick all"),h("button",{class:"btn sec sm",style:"flex:0 0 auto",onclick:()=>{L.cats.clear();draw();}},"Untick all")),
    h("div",{class:"row",style:"margin-top:14px;justify-content:flex-end"},h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>bg.remove()},"Cancel"),
      h("button",{class:"btn",style:"flex:0 0 auto",onclick:async()=>{
        const cap=L.cap===""?0:+L.cap; if(!(cap>=0)) return toast("Enter the limit as a number.",true);
        const all=L.cats.size===cats().length; S.limits=S.limits||{}; S.limits[p.id]={cap:cap||0,per:L.per,cats:all?[]:[...L.cats]};
        try{ await saveLimits(); bg.remove(); toast("Saved for "+p.name+"."); }catch(e){ toast("Could not save ("+(e.message||e)+")",true); }
      }},"Save"))],{wide:true});
  draw();
}
function viewTeamCloud(){
  stashLoad(); setTimeout(stashSave,0);
  const P=Object.values(S.roster).map(p=>({...p,adv:advOf(p.id),claims:claimsOf(p.id),b:calcBal(advOf(p.id),claimsOf(p.id))})).sort((a,b)=>(a.role==="admin"?-1:0)-(b.role==="admin"?-1:0)||a.name.localeCompare(b.name));
  const f=S.addF=S.addF||{name:"",position:"",phone:"",code:nextCode(),pin:randPin(),approver:false};
  const upd=async(p,patch,msg)=>{try{await saveRoster({...S.roster[p.id],...patch});toast(msg||"Saved.");}catch(e){toast("Could not save ("+(e.message||e)+")",true);}};
  const rows=P.map(p=>{const isMe=p.id===S.me.empId,adm=p.role==="admin",used=p.claims.length||p.adv.length;
    return h("tr",{style:p.active?"":"opacity:.55"},
      h("td",{},h("div",{style:"display:flex;align-items:center;gap:10px"},h("div",{class:"avatar",style:"background:var(--accent-soft);color:var(--accent-deep);box-shadow:none;width:32px;height:32px",text:initials(p.name)}),
        h("div",{},h("input",{value:p.name,style:"font-weight:650;min-width:160px;padding:6px 8px;font-size:13.5px",dir:"auto",onchange:e=>{const v=e.target.value.trim();if(v.length<3){e.target.value=p.name;return toast("Enter the full name.",true);}upd(p,{name:v},"Name updated.");}}),
          h("input",{value:p.position||"",placeholder:"Position",style:"margin-top:4px;min-width:160px;padding:6px 8px;font-size:12.5px",dir:"auto",onchange:e=>upd(p,{position:e.target.value.trim()})})))),
      h("td",{},h("div",{style:"font:650 13px ui-monospace,Consolas,monospace",text:p.code}),h("input",{value:p.phone||"",placeholder:"+966…",style:"margin-top:4px;min-width:120px;padding:6px 8px;font-size:12.5px",onchange:e=>upd(p,{phone:e.target.value.trim()},"Phone saved.")})),
      h("td",{},adm?h("span",{class:"chip posted",text:"Admin"}):h("label",{style:"display:flex;gap:8px;align-items:center;margin:0;color:var(--ink);cursor:pointer"},h("input",{type:"checkbox",checked:p.isApprover,onchange:e=>upd(p,{isApprover:e.target.checked},p.name+(e.target.checked?" can now approve claims.":" can no longer approve claims."))}),"Can approve")),
      h("td",{},adm?h("span",{class:"muted",text:"–"}):limitCell(p)),
      h("td",{class:"num",text:p.claims.length}),h("td",{class:"num",style:"font-weight:650;color:"+balCls(p.b),text:p.b.reimburse>0?"−"+money(p.b.reimburse):money(Math.max(0,p.b.avail))}),
      h("td",{style:"text-align:right;white-space:nowrap"},
        !isMe&&!adm?h("button",{class:"btn sm",onclick:()=>resetPinModal(p)},"Reset PIN"):null,
        !isMe&&!adm?h("button",{class:"btn sec sm",style:"margin-left:6px",onclick:()=>upd(p,{active:!p.active},p.name+(p.active?" is switched off and can no longer sign in.":" is switched on again."))},p.active?"Switch off":"Switch on"):null,
        !isMe&&!adm?h("button",{class:"btn sec sm",style:"margin-left:6px",disabled:!!used,title:used?"Has claims or deposits – switch off instead":"Remove",onclick:()=>confirmBox("Remove "+p.name+"?","Their login is deleted. They have no claims or deposits.","Remove",async()=>{try{await idb.del("roster",p.id);delete S.roster[p.id];toast("Removed.");}catch(e){toast(e.message||String(e),true);}},true)},"Remove"):null));});
  const add=async()=>{
    if(S.busy) return; if(f.name.trim().length<3) return toast("Enter the employee's full name.",true);
    S.busy=true;
    try{ const r=await CLOUD.addStaff({code:f.code,name:f.name.trim(),position:f.position.trim(),phone:f.phone.trim(),pin:f.pin,isApprover:f.approver});
      S.invite={name:f.name.trim(),phone:f.phone.trim(),code:f.code.trim().toUpperCase(),pin:f.pin}; S.addF=null; S.msg={t:f.name.trim()+" added."+(r.warn?" Warning: Supabase still asks for email confirmation – turn it off (Authentication > Sign In / Providers > Email) and press Reset PIN for this person.":" Send them the code and PIN below."),bad:!!r.warn}; }
    catch(e){ S.msg={t:e.message||String(e),bad:true}; }
    S.busy=false; render();
  };
  const addBox=h("div",{class:"row",style:"align-items:flex-end;margin-top:14px;flex-wrap:wrap"},
    h("div",{style:"flex:2;min-width:150px"},h("label",{style:"margin-top:0",text:"Full name"}),h("input",{dir:"auto",value:f.name,oninput:e=>f.name=e.target.value})),
    h("div",{style:"flex:1.6;min-width:120px"},h("label",{style:"margin-top:0",text:"Position"}),h("input",{dir:"auto",value:f.position,oninput:e=>f.position=e.target.value})),
    h("div",{style:"flex:1.3;min-width:120px"},h("label",{style:"margin-top:0",text:"Phone (WhatsApp)"}),h("input",{value:f.phone,placeholder:"+966…",oninput:e=>f.phone=e.target.value})),
    h("div",{style:"flex:1;min-width:100px"},h("label",{style:"margin-top:0",text:"Employee code"}),h("input",{value:f.code,oninput:e=>f.code=e.target.value})),
    h("div",{style:"flex:1;min-width:100px"},h("label",{style:"margin-top:0",text:"Starting PIN"}),h("input",{value:f.pin,inputmode:"numeric",oninput:e=>f.pin=e.target.value})),
    h("label",{style:"display:flex;gap:8px;align-items:center;margin:0 6px 10px;color:var(--ink);cursor:pointer"},h("input",{type:"checkbox",checked:f.approver,onchange:e=>f.approver=e.target.checked}),"Can approve"),
    h("button",{class:"btn",style:"flex:0 0 auto",disabled:S.busy,onclick:add},"Add employee"));
  return h("div",{},inviteCard(),bulkResultCard(),
    h("div",{class:"card"},h("h2",{},"Employees",h("span",{class:"hint",text:P.filter(p=>p.active).length+" active"})),
      h("div",{class:"muted",style:"margin-bottom:10px"},"Each employee signs in with their code and PIN on their own phone. Tick “Can approve” for the people who may approve claims – everyone else can only submit and see their own expenses. Only you (admin) can record deposits, close months and change setup."),
      h("div",{class:"tbl-wrap"},h("table",{},h("thead",{},h("tr",{},["Name","Code · phone","Role","Allowed expenses · limit","Claims","Balance",""].map((t,i)=>h("th",{text:t,class:i===4||i===5?"num":""})))),h("tbody",{},rows))),addBox),
    bulkCard());
}

/* ---------- add many people at once ---------- */
function bulkCard(){
  const B=S.bulkF=S.bulkF||{txt:""};
  const ta=h("textarea",{rows:8,dir:"auto",placeholder:"One person per line:\nCODE, Full name, Position, Phone, approver\nRP-001, Ahmed Ali, Manager, +966500000000, yes\nRP-002, Sara Khan, Accountant, , no",oninput:e=>B.txt=e.target.value},B.txt);
  ta.value=B.txt;
  const run=async()=>{
    if(S.busy) return;
    const lines=B.txt.split(/\r?\n/).map(l=>l.trim()).filter(Boolean); if(!lines.length) return toast("Paste at least one line.",true);
    const items=lines.map(l=>{const p=l.split(/\t|,/).map(x=>x.trim());return {code:(p[0]||"").toUpperCase(),name:p[1]||"",position:p[2]||"",phone:p[3]||"",approver:/^(y|yes|1|true|approver)$/i.test(p[4]||"")};});
    const bad=items.find(i=>!CLOUD.okCode(i.code)||i.name.length<3); if(bad) return toast("Check this line: “"+(bad.code+", "+bad.name)+"” (needs a code of 3-20 letters/digits and a full name).",true);
    S.busy=true; const res=[];
    for(let i=0;i<items.length;i++){ const it=items[i]; toast("Creating "+(i+1)+" of "+items.length+": "+it.name+"…");
      const pin=randPin(); try{ await CLOUD.addStaff({...it,pin,isApprover:it.approver}); res.push({...it,pin,ok:true}); }catch(e){ res.push({...it,pin:"",ok:false,err:e.message||String(e)}); } }
    S.busy=false; S.bulkRes=res; S.bulkF=null; S.msg={t:res.filter(r=>r.ok).length+" of "+res.length+" created."+(res.some(r=>!r.ok)?" See the errors below.":" The sheet below has every code and PIN."),bad:res.some(r=>!r.ok)}; render(); window.scrollTo(0,0);
  };
  return h("div",{class:"card"},h("h2",{text:"Add many people at once"}),
    h("div",{class:"muted",style:"margin-bottom:8px"},"Paste one person per line: code, full name, position, phone, approver (yes/no). Each gets a random 6-digit PIN. Phone and position can be left empty."),ta,
    h("div",{class:"row",style:"margin-top:10px"},h("button",{class:"btn",style:"flex:0 0 auto",disabled:S.busy,onclick:run},"Create all"),
      h("button",{class:"btn sec",style:"flex:0 0 auto",disabled:S.busy,title:"Lost the PIN sheet? Give everyone a fresh PIN and get the sheet back",onclick:resetAll},"New PINs for everyone")));
}
async function resetAll(){
  if(S.busy) return; const ppl=Object.values(S.roster).filter(p=>p.role!=="admin"&&p.active!==false&&p.code);
  if(!ppl.length) return toast("No employees yet.",true);
  if(!confirm("Give a NEW PIN to all "+ppl.length+" employees?\n\nTheir old PINs stop working straight away, including anyone who already changed their own PIN. Use this only before you have sent the codes out.")) return;
  S.busy=true; const res=[];
  for(let i=0;i<ppl.length;i++){ const p=ppl[i]; toast("Resetting "+(i+1)+" of "+ppl.length+": "+p.name+"…"); const pin=randPin();
    try{ await CLOUD.resetPin(p.id,p.code,pin); res.push({code:p.code,name:p.name,position:p.position,phone:p.phone,approver:!!p.isApprover,pin,ok:true}); }catch(e){ res.push({code:p.code,name:p.name,phone:p.phone,pin:"",ok:false,err:e.message||String(e)}); } }
  S.busy=false; S.bulkRes=res; S.msg={t:res.filter(r=>r.ok).length+" of "+res.length+" PINs reset. The sheet is at the top.",bad:res.some(r=>!r.ok)}; render(); window.scrollTo(0,0);
}
function bulkResultCard(){
  const r=S.bulkRes; if(!r) return null; const ok=r.filter(x=>x.ok); const msg=x=>inviteText(x.code,x.pin);
  const all=ok.map(x=>x.name+" – code "+x.code+" – PIN "+x.pin).join("\n");
  return h("div",{class:"card",style:"border-color:var(--accent)"},h("h2",{},"Codes and PINs",h("span",{class:"hint",text:"saved on this device only – clear them once sent"})),
    h("div",{class:"tbl-wrap"},h("table",{},h("thead",{},h("tr",{},["Name","Code","PIN","Role",""].map(t=>h("th",{text:t})))),h("tbody",{},r.map(x=>h("tr",{},h("td",{text:x.name}),h("td",{style:"font-family:ui-monospace,Consolas,monospace",text:x.code}),
      h("td",{style:"font-family:ui-monospace,Consolas,monospace",text:x.ok?x.pin:"–"}),h("td",{text:x.ok?(x.approver?"Approver":"Employee"):""}),
      h("td",{style:"white-space:nowrap"},x.ok?[h("button",{class:"btn sm sec",onclick:async()=>{try{await navigator.clipboard.writeText(msg(x));toast("Message for "+x.name+" copied.");}catch(e){toast("Copy failed.",true);}}},"Copy message"),
        x.phone?waBtn("WhatsApp",waDigits(x.phone),msg(x),"btn sm sec","margin-left:6px"):null]:h("span",{style:"color:var(--bad)",text:x.err}))))))),
    h("div",{class:"row",style:"margin-top:12px"},
      h("button",{class:"btn",style:"flex:0 0 auto",onclick:async()=>{try{await navigator.clipboard.writeText(all);toast("List copied.");}catch(e){toast("Copy failed.",true);}}},"Copy list"),
      h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>saveBlob("codes_and_pins_"+today()+".csv",new Blob(["Name,Code,PIN,Role\n"+ok.map(x=>[x.name,x.code,x.pin,x.approver?"Approver":"Employee"].map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(",")).join("\n")],{type:"text/csv"}))},"Download CSV"),
      h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>{S.bulkRes=null;stashSave();render();}},"Clear saved PINs")));
}

/* ---------- setup (admin): cloud-only cards ---------- */
function cloudSetupCards(){
  const link=CLOUD.shareLink();
  return [accountCard(),
    h("div",{class:"card"},h("h2",{text:"App link for employees"}),h("div",{class:"muted",style:"margin-bottom:8px"},"Everyone opens the same link and signs in with their own code and PIN."),
      h("input",{readonly:true,value:link,onfocus:e=>e.target.select()}),
      h("div",{class:"row",style:"margin-top:10px"},h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:async()=>{try{await navigator.clipboard.writeText(link);toast("Link copied.");}catch(e){toast("Select the link and copy it.",true);}}},"Copy link"))),
    h("div",{class:"card"},h("h2",{text:"Data and backup"}),h("div",{class:"muted",text:"Everything lives in your Supabase project (database and receipt files). Back it up from the Supabase dashboard (Database > Backups) and use Records > Excel list / Receipts ZIP for month-end copies."}))];
}


/* ---------- WhatsApp summary after a decision (one tap, nothing is sent automatically) ---------- */
function waDigits(ph){let d=String(ph||"").replace(/\D/g,"").replace(/^00/,""); if(/^05\d{8}$/.test(d)) d="966"+d.slice(1); else if(/^5\d{8}$/.test(d)) d="966"+d; return d;}
function decisionText(c,kind){
  const cur=S.cfg?.currency||"SAR"; const b=balanceOf(c.empId); const co=S.cfg?.company||"Petty cash";
  const head=kind==="approved"?"✅ Expense APPROVED":kind==="returned"?"↩️ Expense RETURNED – please correct and resubmit":"❌ Expense REJECTED";
  const last=(c.history||[]).slice(-1)[0]||{}; const cat=catOf(c.categoryId)?.name, mod=modelOf(c.modelId)?.name;
  return [co+" – petty cash",head,"Employee: "+nm(c.empId),"Ref: "+(c.serial||"–")+" · "+(c.date||""),"Supplier: "+(c.supplier||"–")+(c.invoiceNo?" · Inv "+c.invoiceNo:""),
    "Amount: "+cur+" "+money(c.total)+(c.vat?" (VAT "+money(c.vat)+")":""),
    kind==="approved"&&(cat||mod)?"Category: "+[cat,mod].filter(Boolean).join(" / "):"",
    last.comment?"Comment: "+last.comment:"","By: "+(last.by||S.me?.name||""),
    "Balance now: "+cur+" "+money(b.avail)+(b.pending?" (pending "+money(b.pending)+")":"")].filter(Boolean).join("\n");
}
function notifyModal(c,kind){
  const text=decisionText(c,kind); const emp=S.roster[c.empId]; const adm=Object.values(S.roster).find(p=>p.role==="admin");
  const targets=[]; if(emp) targets.push({label:"Employee – "+emp.name,p:emp});
  if(adm&&adm.id!==S.me.empId&&adm.id!==c.empId) targets.push({label:"Admin – "+adm.name,p:adm});
  const apr=Object.values(S.roster).find(p=>p.id===S.me.empId); if(apr&&S.me.role!=="admin"&&apr.id!==c.empId) targets.push({label:"Me (approver) – keep a copy",p:apr});
  const bg=modal("Saved. Send the summary on WhatsApp?",[h("div",{class:"muted",style:"margin-bottom:10px"},"Tap a name – WhatsApp opens with the message ready. Nothing is sent until you press Send there."),
    h("pre",{style:"white-space:pre-wrap;background:var(--surface2);border:1px solid var(--line);border-radius:10px;padding:10px;font:13px/1.45 var(--font);margin:0 0 12px",text:text}),
    ...targets.map(t=>{const d=waDigits(t.p.phone); return d?waBtn("WhatsApp: "+t.label,d,text,"btn sec","display:flex;margin-bottom:8px")
      :h("div",{class:"muted",style:"margin-bottom:8px",text:t.label+" – no phone number saved (add it in Team)"});}),
    h("div",{class:"row",style:"margin-top:8px;justify-content:flex-end"},
      h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:async()=>{try{await navigator.clipboard.writeText(text);toast("Message copied.");}catch(e){toast("Copy failed.",true);}}},"Copy text"),
      h("button",{class:"btn",style:"flex:0 0 auto",onclick:()=>bg.remove()},"Done"))]);
}
