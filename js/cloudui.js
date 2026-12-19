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
function inviteText(code,pin){return (S.cfg?.company||"Petty cash")+" – petty cash app\nOpen: "+CLOUD.shareLink()+"\nEmployee code: "+code+"\nPIN: "+pin+"\nPlease change your PIN after you sign in (My expenses > Change my PIN).";}
function resetPinModal(p){
  let pin=randPin(); const err=h("div",{class:"note bad",style:"display:none;margin-top:10px"}); const inp=h("input",{value:pin,inputmode:"numeric",oninput:e=>pin=e.target.value});
  const bg=modal("Reset PIN – "+p.name,[h("div",{class:"muted",text:"Choose a new PIN (6 to 12 digits) and tell "+p.name+". They can change it after signing in."}),h("label",{text:"New PIN"}),inp,err,
    h("div",{class:"row",style:"margin-top:16px;justify-content:flex-end"},h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>bg.remove()},"Cancel"),
      h("button",{class:"btn",style:"flex:0 0 auto",onclick:async()=>{try{await CLOUD.resetPin(p.id,p.code,pin);bg.remove();S.invite={name:p.name,phone:p.phone,code:p.code,pin};render();}catch(e){err.style.display="block";err.textContent=e.message||String(e);}}},"Reset PIN"))]);
}
function inviteCard(){
  const iv=S.invite; if(!iv) return null; const t=inviteText(iv.code,iv.pin); const digits=String(iv.phone||"").replace(/\D/g,"").replace(/^00/,"");
  return h("div",{class:"card",style:"border-color:var(--accent)"},h("h2",{},"Give this to "+iv.name,h("span",{class:"hint",text:"shown once – the PIN is not stored anywhere readable"})),
    h("pre",{style:"white-space:pre-wrap;background:var(--soft,#f4f6f6);padding:12px;border-radius:10px;font:13px/1.5 ui-monospace,Consolas,monospace;margin:0 0 12px",text:t}),
    h("div",{class:"row"},h("button",{class:"btn",style:"flex:0 0 auto",onclick:async()=>{try{await navigator.clipboard.writeText(t);toast("Copied. Paste it into WhatsApp or SMS.");}catch(e){toast("Select the text and copy it.",true);}}},"Copy"),
      h("a",{class:"btn sec",style:"flex:0 0 auto;text-decoration:none",target:"_blank",rel:"noopener",href:"https://wa.me/"+digits+"?text="+encodeURIComponent(t)},"Open in WhatsApp"),
      h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>{S.invite=null;render();}},"Done")));
}
function viewTeamCloud(){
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
  return h("div",{},inviteCard(),
    h("div",{class:"card"},h("h2",{},"Employees",h("span",{class:"hint",text:P.filter(p=>p.active).length+" active"})),
      h("div",{class:"muted",style:"margin-bottom:10px"},"Each employee signs in with their code and PIN on their own phone. Tick “Can approve” for the people who may approve claims – everyone else can only submit and see their own expenses. Only you (admin) can record deposits, close months and change setup."),
      h("div",{class:"tbl-wrap"},h("table",{},h("thead",{},h("tr",{},["Name","Code · phone","Role","Claims","Balance",""].map((t,i)=>h("th",{text:t,class:i===3||i===4?"num":""})))),h("tbody",{},rows))),addBox));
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
