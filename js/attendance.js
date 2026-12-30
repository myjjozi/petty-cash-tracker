/* Petty Cash Tracker – attendance: clock in/out, daily board, monthly sheet, salary earned to date. MIT licensed.
   Needs js/attendance.sql in Supabase. Clock times come from the server. Salaries are readable by the admin only. */
"use strict";

const ATT_TZ="Asia/Riyadh", ATT_OFFSET="+03:00", OPEN_MAX=16*36e5; /* a session still open after 16 hours is a forgotten clock-out */
const attToday=now=>new Date(now||Date.now()).toLocaleDateString("en-CA",{timeZone:ATT_TZ});
const attTime=t=>t?new Date(t).toLocaleTimeString("en-GB",{timeZone:ATT_TZ,hour:"2-digit",minute:"2-digit",hourCycle:"h23"}):"";
const attDefaults=()=>({hours:8,startTime:"08:00",grace:15,weekend:[5],breakMin:0,basis:30,otRate:0,emp:{}});
const attCfg=()=>({...attDefaults(),...(S.att.cfg||{})});
const attEmp=id=>(attCfg().emp||{})[id]||{};
const hm=x=>{const m=Math.round((x||0)*60);return Math.floor(m/60)+"h "+String(m%60).padStart(2,"0")+"m";};
const dimOf=m=>{const [y,mo]=m.split("-").map(Number);return new Date(Date.UTC(y,mo,0)).getUTCDate();};
const dowOf=d=>new Date(d+"T00:00:00Z").getUTCDay();
const KIND={paid_leave:["PL","Paid leave"],sick:["SL","Sick leave (paid)"],holiday:["H","Public holiday"],unpaid_leave:["UL","Unpaid leave"],off:["O","Day off"]};
const CODES={P:"Present",FIX:"Clock-out missing",A:"Absent",R:"Rest day",F:"Fixed salary, no clock",N:"Before attendance started"};
const codeText=c=>CODES[c]||(Object.values(KIND).find(k=>k[0]===c)||["",""])[1];

/* ---------- the calculation (pure: used by the screens, the Excel file and the tests) ----------
   Salary to date = salary x days passed / days in month (today counts by the hours worked so far)
   Deduction      = salary / basis days x missed days (absent = 1, unpaid leave = 1, short hours = the missing part of a day)
   Earned to date = salary to date - deduction + overtime pay (overtime is paid only if a rate is set) */
function attCalc(o){
  const {rows,month,cfg,salary,now}=o, E=o.emp||{}, tdy=attToday(now), dim=dimOf(month), std=+E.hours||+cfg.hours||8, fixed=E.mode==="fixed";
  const from=E.from||cfg.start||tdy, joined=E.joined||"", byDay={}; rows.forEach(r=>(byDay[r.day]=byDay[r.day]||[]).push(r));
  const t={present:0,absent:0,leave:0,late:0,fix:0,hours:0,short:0,ot:0,missed:0,units:0}, days=[];
  for(let i=1;i<=dim;i++){
    const d=month+"-"+String(i).padStart(2,"0"), L=(byDay[d]||[]).slice().sort((a,b)=>String(a.time_in).localeCompare(String(b.time_in)));
    const k=L.find(r=>r.kind!=="work"), ss=L.filter(r=>r.kind==="work"), x={d,code:"",hours:0,first:null,last:null,open:false,late:false,ss,note:(L.find(r=>r.note)||{}).note||""};
    days.push(x); if(d>tdy) continue;
    const isT=d===tdy, rest=(cfg.weekend||[]).includes(dowOf(d));
    let ms=0,miss=false; ss.forEach(s=>{const a=Date.parse(s.time_in); if(s.time_out) ms+=Date.parse(s.time_out)-a; else if(now-a<=OPEN_MAX){ms+=Math.max(0,now-a);x.open=true;} else miss=true;});
    if(ss.length){x.first=ss[0].time_in;x.last=ss[ss.length-1].time_out;}
    x.hours=ms/36e5; if(ss.length===1&&x.hours>5&&+cfg.breakMin) x.hours-=cfg.breakMin/60;
    if(joined&&d<joined) continue;
    let unit=1,missed=0,ot=0;
    if(fixed&&!ss.length&&!k) x.code="F";
    else if(k){ x.code=(KIND[k.kind]||["?"])[0]; if(k.kind==="unpaid_leave") missed=1; if(k.kind!=="off"&&k.kind!=="holiday") t.leave++; }
    else if(ss.length){
      x.code=miss?"FIX":"P"; t.present++; if(miss) t.fix++;
      if(rest){ ot=x.hours; }
      else{
        const [h0,m0]=String(cfg.startTime||"08:00").split(":").map(Number), [h1,m1]=attTime(x.first).split(":").map(Number);
        x.late=!fixed&&h1*60+m1>h0*60+m0+(+cfg.grace||0); if(x.late) t.late++;
        ot=Math.max(0,x.hours-std);
        if(!fixed&&d>=from){ if(isT) unit=miss?1:Math.min(1,x.hours/std); else if(!miss){ const s=Math.max(0,std-x.hours); if(s*60>(+cfg.grace||0)){t.short+=s;missed=s/std;} } }
      }
    }
    else if(d<from) x.code="N"; else if(rest) x.code="R"; else if(isT){ unit=0; } else { x.code="A"; t.absent++; missed=1; }
    t.hours+=x.hours; t.ot+=ot; t.units+=unit; t.missed+=missed;
  }
  if(t.absent&&!t.present&&!t.leave&&!days.some(x=>["H","O","N","F"].includes(x.code))) t.missed=Math.max(t.missed,t.units); /* never came: rest days are not paid either */
  const has=salary!=null&&salary!=="", sal=+salary||0, basis=cfg.basis==="cal"?dim:(+cfg.basis||30), day=sal/basis;
  t.accrued=r2(sal*t.units/dim); t.ded=t.missed>=t.units&&t.units>0?t.accrued:Math.min(t.accrued,r2(day*t.missed)); t.otPay=r2(t.ot*day/std*(+cfg.otRate||0));
  t.earned=r2(t.accrued-t.ded+t.otPay); t.hasSalary=has; t.salary=sal; t.std=std; t.basis=basis;
  return {days,t,today:days.find(x=>x.d===tdy)||null};
}
const attOf=(id,month,now)=>attCalc({rows:S.att.rows.filter(r=>r.emp_id===id),month,cfg:attCfg(),emp:attEmp(id),salary:S.att.pay[id],now:now||Date.now()});
const attTeam=()=>Object.values(S.roster).filter(p=>p.active!==false&&attEmp(p.id).mode!=="off").sort((a,b)=>a.name.localeCompare(b.name));
const attMonth=()=>S.att.month||monthOf(attToday());

/* phone layout: wide tables scroll inside their card instead of stretching the page */
document.head&&document.head.append(h("style",{text:"@media(max-width:900px){.app{grid-template-columns:minmax(0,1fr)}} .modal input[type=time]{padding:10px 8px}"}));

/* ---------- live refresh: hours and pay move while someone is clocked in ---------- */
setInterval(()=>{ if(S.me&&S.cloud&&S.att.state==="ok"&&(S.tab==="att"||S.tab==="dash")&&!document.hidden&&!document.querySelector(".modalbg")) render(true); },30000);

/* ---------- own clock ---------- */
async function attClock(dir){
  if(S.busy) return; S.busy=true; render();
  try{ const {error}=await CLOUD.sb.rpc(dir==="in"?"clock_in":"clock_out"); if(error) throw error; await CLOUD.loadAtt(S.me.role); S.msg={t:dir==="in"?"Clocked in.":"Clocked out."}; }
  catch(e){ S.msg={t:CLOUD.friendly(e),bad:true}; }
  S.busy=false; render();
}
function clockCard(){
  const id=S.me.empId,mode=attEmp(id).mode; if(mode==="off"||mode==="fixed") return null;
  const tdy=attToday(), now=Date.now(), open=S.att.rows.find(r=>r.emp_id===id&&r.kind==="work"&&!r.time_out&&now-Date.parse(r.time_in)<=OPEN_MAX);
  const x=attOf(id,monthOf(tdy),now).today||{hours:0};
  return h("div",{class:"card"},h("h2",{},"My clock",h("span",{class:"hint",text:tdy})),
    h("div",{style:"display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-bottom:12px;flex-wrap:wrap"},h("b",{style:"font-size:26px;font-variant-numeric:tabular-nums",text:hm(x.hours)}),h("span",{class:"muted",text:open?"Clocked in at "+attTime(open.time_in):x.last?"Last out "+attTime(x.last):"Not clocked in"})),
    h("button",{class:"btn"+(open?" red":""),style:"width:100%;padding:18px;font-size:17px",disabled:S.busy,onclick:()=>attClock(open?"out":"in")},ic("att",20),S.busy?"Please wait…":open?"Clock out":"Clock in"));
}

/* ---------- screen ---------- */
function viewAtt(){
  const A=S.att;
  if(A.state==="setup") return isAdmin()?setupCard():h("div",{class:"card muted"},"Attendance is not switched on yet. The admin has one step left.");
  if(A.state!=="ok") return h("div",{class:"card"},h("div",{text:"Could not load attendance."}),h("button",{class:"btn",style:"margin-top:10px",onclick:async()=>{await CLOUD.loadAtt(S.me.role);render();}},"Try again"));
  /* approvers see the whole team, without salaries or corrections; the database enforces the same rule */
  if(isApprover()&&A.ver>=2) return h("div",{},boardCard(),clockCard(),monthCards());
  return isAdmin()?h("div",{},A.ver>=2?null:setupCard(true),boardCard(),clockCard(),monthCards(),attShowCard(),attPayCard(),attSetupCard()):h("div",{style:"max-width:800px"},clockCard(),myMonth());
}
function setupCard(again){
  const A=S.att; if(!A.sql) fetch("js/attendance.sql").then(r=>r.ok?r.text():"").then(t=>{A.sql=t;if(S.tab==="att")render(true);}).catch(()=>{});
  const ref=(/^https:\/\/([a-z0-9]+)\.supabase\.co/.exec(CLOUD.url)||[])[1];
  return h("div",{class:"card",style:"max-width:800px"},h("h2",{text:again?"Let approvers see the full team":"Switch on attendance"}),again?h("div",{class:"muted",style:"margin-bottom:10px",text:"Until you run this update, approvers see only their own attendance. Salaries stay visible to you only."}):null,
    h("ol",{style:"margin:0 0 14px;padding-left:20px;line-height:1.9"},["Copy the database update.","Open Supabase, paste it into the empty query and press Run.","Come back here and press Check again."].map(t=>h("li",{text:t}))),
    h("div",{class:"row"},h("button",{class:"btn",style:"flex:0 0 auto",disabled:!A.sql,onclick:async()=>{try{await navigator.clipboard.writeText(A.sql);S.msg={t:"Copied. Now open Supabase and paste it."};render();}catch(e){toast("Copy failed. Open js/attendance.sql on GitHub and copy it there.",true);}}},A.sql?"1. Copy the update":"Loading…"),
      h("a",{class:"btn sec",style:"flex:0 0 auto;padding:10px 6px",target:"_blank",rel:"noopener",href:"https://supabase.com/dashboard/project/"+(ref||"_")+"/sql/new"},"2. Open Supabase"),
      h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:async()=>{await CLOUD.reload();if(S.att.state==="setup"||S.att.ver<2)toast("The update is not in the database yet.",true);else toast(again?"Done. Approvers now see the full team.":"Attendance is on.");}},"3. Check again")),
    h("div",{class:"muted",style:"margin-top:12px",text:"It only adds things. Your receipts, deposits, team and PINs stay as they are."}));
}
const attState=(x,p)=>{ /* today, in words */
  if(attEmp(p.id).mode==="fixed"&&!x.ss.length) return ["Fixed salary","approved"];
  if(x.open) return [x.late?"In, late":"In now","posted"]; if(x.code==="P") return ["Out","approved"]; if(x.code==="FIX") return ["Clock-out missing","rejected"];
  if(x.code) return [codeText(x.code),"approved"]; return ["Not in yet","submitted"]; };
function boardCard(){
  const m=monthOf(attToday()), now=Date.now(), L=attTeam().map(p=>({p,r:attOf(p.id,m,now)})).map(o=>({...o,x:o.r.today,st:attState(o.r.today,o.p)}));
  const n=f=>L.filter(f).length, earned=r2(L.reduce((t,o)=>t+(o.r.t.earned||0),0));
  return h("div",{},h("div",{class:"kpis",style:"grid-template-columns:repeat(auto-fit,minmax(140px,1fr))"},
      [[n(o=>o.x.open)+" of "+L.length,"In now"],[n(o=>!o.x.code),"Not in yet"],[n(o=>o.x.late),"Late today"],isAdmin()?[money(earned),"Earned this month, "+(S.cfg.currency||"SAR")]:[n(o=>["PL","SL","UL"].includes(o.x.code)),"On leave"]].map(([v,t])=>h("div",{class:"kpi"},h("b",{text:v}),h("span",{text:t})))),
    h("div",{class:"card"},h("h2",{},"Today",h("span",{class:"hint",text:attToday()+" · live"})),h("div",{class:"tbl-wrap"},h("table",{},h("thead",{},h("tr",{},["Employee","Status","In","Out","Hours"].map((t,i)=>h("th",{text:t,class:i>1?"num":""})))),
      h("tbody",{},L.map(o=>h("tr",{style:"cursor:pointer",onclick:()=>dayModal(o.p,o.x)},h("td",{},h("b",{text:o.p.name})),h("td",{style:"white-space:nowrap"},h("span",{class:"chip "+o.st[1],text:o.st[0]})),h("td",{class:"num",text:attTime(o.x.first)||"–"}),h("td",{class:"num",text:o.x.open?"–":attTime(o.x.last)||"–"}),h("td",{class:"num",style:"font-weight:650;white-space:nowrap",text:o.x.hours?hm(o.x.hours):"–"}))))))));
}
function attMonthPick(){
  const c=monthOf(attToday()), ms=[...Array(12)].map((_,i)=>shiftM(c,-i));
  return h("select",{class:"mp",style:"margin-left:auto","aria-label":"Month",onchange:async e=>{S.att.month=e.target.value;await CLOUD.loadAtt(S.me.role);render();}},ms.map(m=>h("option",{value:m,text:mLabel(m,true),selected:m===attMonth()})));
}
const CODE_COL={P:"var(--ok)",FIX:"var(--bad)",A:"var(--bad)",UL:"var(--warn)"};
const stick="position:sticky;inset-inline-start:0;background:var(--surface);z-index:1;";
function monthCards(){
  const m=attMonth(), now=Date.now(), L=attTeam().map(p=>({p,...attOf(p.id,m,now)})), dn=["Su","Mo","Tu","We","Th","Fr","Sa"], dim=dimOf(m);
  const grid=h("table",{style:"font-size:12px"},h("thead",{},h("tr",{},h("th",{style:stick,text:"Employee"}),[...Array(dim)].map((_,i)=>{const d=m+"-"+String(i+1).padStart(2,"0");return h("th",{style:"text-align:center;padding:6px 3px;min-width:34px"},String(i+1),h("div",{style:"font-weight:500;font-size:10px",text:dn[dowOf(d)]}));}))),
    h("tbody",{},L.map(o=>h("tr",{},h("td",{style:stick+"font-weight:650;min-width:110px",text:o.p.name}),o.days.map(x=>h("td",{style:"text-align:center;padding:6px 3px;cursor:pointer;font-weight:650;color:"+(CODE_COL[x.code]||"var(--mut)"),title:x.d+" "+codeText(x.code),onclick:()=>x.d<=attToday()&&dayModal(o.p,x)},x.code==="FIX"?"!":x.code==="N"?"·":x.code||"",x.hours?h("div",{style:"font-weight:500;font-size:10px;color:"+(x.late?"var(--warn)":"var(--mut)"),text:x.hours.toFixed(1)}):null))))));
  const gw=h("div",{class:"tbl-wrap",onscroll:()=>{S.att.gx=[m,gw.scrollLeft];}},grid); /* open on the latest days, then stay where the admin scrolled */
  setTimeout(()=>{gw.scrollLeft=S.att.gx&&S.att.gx[0]===m?S.att.gx[1]:m===monthOf(attToday())?(+attToday().slice(8)-5)*34*(document.documentElement.dir==="rtl"?-1:1):0;},0);
  const T=["present","absent","leave","late"], sum=k=>L.reduce((t,o)=>t+(o.t[k]||0),0), cell=(v,b)=>h("td",{class:"num",style:(b?"font-weight:700;":"")+"white-space:nowrap",text:v});
  const line=(name,t,b)=>h("tr",{},h("td",{style:stick+"font-weight:"+(b?700:650)+";min-width:110px"},name),cell(b||t.hasSalary?money(t.salary):"Not set",b),...T.map(k=>cell(t[k],b)),cell(hm(t.hours),b),cell(hm(t.short),b),cell(hm(t.ot),b),cell(money(t.accrued),b),cell(t.ded?"−"+money(t.ded):"–",b),cell(t.otPay?money(t.otPay):"–",b),cell(money(t.earned),true));
  const tot={}; ["salary","present","absent","leave","late","hours","short","ot","accrued","ded","otPay","earned","fix"].forEach(k=>tot[k]=sum(k));
  const c=attCfg();
  return h("div",{},h("div",{class:"card"},h("h2",{},"Daily attendance",attMonthPick()),gw,
      h("div",{class:"muted",style:"margin-top:10px",text:(isAdmin()?"Tap a day to correct it.":"Tap a day to see its times.")+" P present · A absent · ! clock-out missing · R rest day · PL paid leave · SL sick · UL unpaid leave · H holiday · O day off · F fixed salary · dot before attendance started. Small number = hours."}),
      h("div",{class:"row",style:"margin-top:12px"},isAdmin()?h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:holidayModal},"Holiday for everyone"):null,h("button",{class:"btn",style:"flex:0 0 auto",onclick:()=>attExcel(m,L)},"Download Excel"))),
    !isAdmin()?null:h("div",{class:"card"},h("h2",{},"Salary earned – "+mLabel(m,true),h("span",{class:"hint",text:"admin only"})),
      tot.fix?h("div",{class:"note warn",text:(tot.fix===1?"1 day has":tot.fix+" days have")+" no clock-out. Counted as a full day until you correct it."}):null,
      h("div",{class:"tbl-wrap"},h("table",{},h("thead",{},h("tr",{},["Employee","Monthly salary","Present","Absent","Leave","Late","Hours","Short","Overtime","Salary to date","Deduction","Overtime pay","Earned to date"].map((t,i)=>h("th",{text:t,class:i?"num":"",style:i?"":stick})))),h("tbody",{},L.map(o=>line(o.p.name,o.t)),line("Total",tot,true)))),
      h("div",{class:"muted",style:"margin-top:10px",text:"Earned = salary × days passed ÷ "+dim+" − salary ÷ "+(c.basis==="cal"?dim:c.basis||30)+" for each missed day (short hours count as part of a day)"+(+c.otRate?" + overtime at "+c.otRate+"× the hourly rate.":". Overtime hours are shown but not paid until you set a rate below.")+" Before GOSI and advances."})));
}
function myMonth(){
  const m=attMonth(), o=attOf(S.me.empId,m), L=o.days.filter(x=>x.code||x.hours).reverse();
  return h("div",{class:"card"},h("h2",{},"My month",attMonthPick()),h("div",{class:"kpis",style:"grid-template-columns:repeat(auto-fit,minmax(110px,1fr))"},[[hm(o.t.hours),"Hours"],[o.t.present,"Present"],[o.t.absent,"Absent"],[o.t.leave,"Leave"],[o.t.late,"Late"]].map(([v,t])=>h("div",{class:"kpi"},h("b",{text:v}),h("span",{text:t})))),
    h("div",{class:"tbl-wrap"},h("table",{},h("thead",{},h("tr",{},["Date","Status","In","Out","Hours"].map((t,i)=>h("th",{text:t,class:i>1?"num":""})))),h("tbody",{},L.map(x=>h("tr",{},h("td",{style:"white-space:nowrap",text:x.d}),h("td",{text:codeText(x.code)+(x.late?", late":"")}),h("td",{class:"num",text:attTime(x.first)||"–"}),h("td",{class:"num",text:attTime(x.last)||"–"}),h("td",{class:"num",text:x.hours?hm(x.hours):"–",style:"white-space:nowrap"})))))),
    h("div",{class:"muted",style:"margin-top:10px",text:"Something wrong? Ask the admin to correct the day."}));
}

/* ---------- admin: correct a day ---------- */
const saveDay=async(emp,day,kind,ss,reason)=>{const {error}=await CLOUD.sb.rpc("admin_save_day",{p_emp:emp,p_day:day,p_kind:kind,p_sessions:ss,p_reason:reason});if(error)throw new Error(CLOUD.friendly(error));};
const foot=(...b)=>h("div",{class:"row",style:"margin-top:16px;justify-content:flex-end"},...b);
const errBox=()=>h("div",{class:"note bad",style:"display:none;margin:10px 0 0"});
const showErr=(e,t)=>{e.style.display="block";e.textContent=t;};
function dayModal(p,x){
  if(!isAdmin()){ const bg=modal(p.name+" – "+x.d,[h("div",{class:"sumrow"},h("span",{text:"Status"}),h("b",{text:(x.code?codeText(x.code):"Not in yet")+(x.late?", late":"")})),...x.ss.map(s=>h("div",{class:"sumrow"},h("span",{text:"In – out"}),h("b",{text:attTime(s.time_in)+" – "+(attTime(s.time_out)||"no clock-out")}))),h("div",{class:"sumrow"},h("span",{text:"Hours"}),h("b",{text:x.hours?hm(x.hours):"–"})),x.note?h("div",{class:"sumrow"},h("span",{text:"Note"}),h("b",{text:x.note})):null].filter(Boolean)); return bg; }
  const rec=S.att.rows.filter(r=>r.emp_id===p.id&&r.day===x.d), k=rec.find(r=>r.kind!=="work"); let kind=k?k.kind:"work", reason="";
  const ss=x.ss.map(s=>({a:attTime(s.time_in),b:attTime(s.time_out),i:s.time_in,o:s.time_out||""})); const box=h("div"), err=errBox();
  const draw=()=>box.replaceChildren(...(kind!=="work"?[]:[...ss.map((s,i)=>h("div",{class:"row",style:"align-items:flex-end;flex-wrap:nowrap"},h("div",{style:"min-width:0"},h("label",{text:"In"}),h("input",{type:"time",value:s.a,oninput:e=>s.a=e.target.value})),h("div",{style:"min-width:0"},h("label",{text:"Out"}),h("input",{type:"time",value:s.b,oninput:e=>s.b=e.target.value})),h("button",{class:"iconbtn",style:"flex:0 0 38px;min-width:0",title:"Remove these times","aria-label":"Remove these times",onclick:()=>{ss.splice(i,1);draw();}},ic("x")))),
    h("button",{class:"btn sec sm",style:"margin-top:10px",onclick:()=>{ss.push({a:"",b:""});draw();}},"+ Add times"),ss.length?null:h("div",{class:"muted",style:"margin-top:8px",text:"No times: a working day counts as absent."})].filter(Boolean)));
  draw();
  const stamp=(t,next)=>new Date(Date.parse(x.d+"T"+t+":00"+ATT_OFFSET)+(next?864e5:0)).toISOString();
  const bg=modal(p.name+" – "+x.d,[h("label",{style:"margin-top:0",text:"This day is"}),h("select",{onchange:e=>{kind=e.target.value;draw();}},h("option",{value:"work",text:"Working times",selected:kind==="work"}),Object.entries(KIND).map(([v,t])=>h("option",{value:v,text:t[1],selected:kind===v}))),box,
    h("label",{text:"Reason (required, kept in Activity)"}),h("input",{placeholder:"e.g. forgot to clock out",oninput:e=>reason=e.target.value}),err,
    foot(rec.length?h("button",{class:"btn red",style:"flex:0 0 auto",onclick:async e=>{
        if(!testing()&&reason.trim().length<3) return showErr(err,"Write a short reason."); e.target.disabled=true;
        try{ await saveDay(p.id,x.d,"work",[],reason.trim().length<3?"test entry deleted":reason.trim()); bg.remove(); await CLOUD.reload(); toast("Deleted "+x.d+" for "+p.name+"."); }catch(z){ e.target.disabled=false; showErr(err,z.message||String(z)); }
      }},"Delete entry"):null,h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>bg.remove()},"Cancel"),h("button",{class:"btn",style:"flex:0 0 auto",onclick:async e=>{
      if(reason.trim().length<3) return showErr(err,"Write a short reason.");
      if(kind==="work"&&ss.some(s=>!s.a)) return showErr(err,"Enter the time in, or remove the line.");
      /* unchanged times keep their exact seconds; an out time before the in time means after midnight */
      const list=kind!=="work"?[]:ss.map(s=>({in:s.i&&attTime(s.i)===s.a?s.i:stamp(s.a),out:!s.b?"":s.o&&attTime(s.o)===s.b?s.o:stamp(s.b,s.b<=s.a)}));
      if(list.some(s=>Date.parse(s.in)>Date.now()||(s.out&&Date.parse(s.out)>Date.now()))) return showErr(err,"A time is in the future.");
      e.target.disabled=true;
      try{ await saveDay(p.id,x.d,kind,list,reason.trim()); bg.remove(); await CLOUD.reload(); toast("Saved for "+p.name+", "+x.d+"."); }catch(z){ e.target.disabled=false; showErr(err,z.message||String(z)); }
    }},"Save"))]);
}
function holidayModal(){
  let d=attToday(),why=""; const err=errBox();
  const bg=modal("Holiday for everyone",[h("div",{class:"muted",text:"Marks the day as a paid holiday. People who already have times or leave on that day are left as they are."}),h("label",{text:"Date"}),h("input",{type:"date",value:d,oninput:e=>d=e.target.value}),h("label",{text:"Holiday name"}),h("input",{placeholder:"e.g. National Day",oninput:e=>why=e.target.value}),err,
    foot(h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>bg.remove()},"Cancel"),h("button",{class:"btn",style:"flex:0 0 auto",onclick:async e=>{
      if(!d||why.trim().length<3) return showErr(err,"Enter the date and the holiday name."); e.target.disabled=true; let n=0;
      try{ const {data,error}=await CLOUD.sb.from("attendance").select("emp_id").eq("day",d); if(error) throw error; const has=new Set(data.map(r=>r.emp_id));
        for(const p of attTeam()){ if(has.has(p.id)) continue; await saveDay(p.id,d,"holiday",[],why.trim()); n++; } bg.remove(); await CLOUD.reload(); toast(why.trim()+" saved for "+n+" people."); }
      catch(z){ e.target.disabled=false; showErr(err,(z.message||z)+(n?" ("+n+" people were saved)":"")); }
    }},"Save holiday"))]);
}

/* ---------- admin: salaries (never in the public code: typed or pasted here, stored in the admin-only table) ---------- */
const nameKey=s=>String(s||"").toLowerCase().replace(/[^a-z\u0600-\u06ff ]/g," ").split(/\s+/).filter(Boolean).map(w=>/^m[uo]h?[ao]?mm?[ae]d$/.test(w)?"mhd":w.replace(/(.)\1+/g,"$1"));
/* every word of the shorter name should be in the longer one; "Muhammad" alone never makes a match */
function nameScore(a,b){const A=nameKey(a),B=new Set(nameKey(b)),w=x=>x==="mhd"?0.1:1;let hit=0,all=0,real=0;const S1=[...new Set(A)];S1.forEach(x=>{if(B.has(x)){hit+=w(x);if(x!=="mhd")real++;}});const tA=S1.reduce((t,x)=>t+w(x),0),tB=[...B].reduce((t,x)=>t+w(x),0);all=Math.min(tA,tB);return real&&all?hit/all+real*0.01:0;}
function parsePay(txt){return txt.split(/\r?\n/).map(l=>{const m=/^(.*?)[\s,;:|\t-]+([\d,]+(?:\.\d+)?)\s*(?:SAR)?\s*$/i.exec(l.trim());return m&&m[1].trim()?{name:m[1].trim(),amt:+m[2].replace(/,/g,"")}:null;}).filter(x=>x&&x.amt>0);}
function matchPay(items,team){
  const pairs=[]; items.forEach((it,i)=>team.forEach(p=>{const s=nameScore(it.name,p.name);if(s>=0.6)pairs.push([s,i,p.id]);})); pairs.sort((a,b)=>b[0]-a[0]);
  const I={},P=new Set(); pairs.forEach(([,i,p])=>{if(I[i]==null&&!P.has(p)){I[i]=p;P.add(p);}}); return items.map((it,i)=>({...it,emp:I[i]||""}));
}
async function savePay(list){const {error}=await CLOUD.sb.from("pay").upsert(list.map(x=>({emp_id:x.emp,salary:x.amt,updated_at:nowIso()})));if(error)throw new Error(CLOUD.friendly(error));}
function pastePayModal(){
  let txt=""; const box=h("div"), err=errBox(), team=attTeam();
  const step2=()=>{ const items=matchPay(parsePay(txt),team); if(!items.length) return showErr(err,"No names and amounts found. Write one person per line: Name, amount"); err.style.display="none";
    box.replaceChildren(h("div",{class:"muted",style:"margin-bottom:8px",text:"Check each match. Lines set to “Skip” are not saved."}),...items.map(it=>h("div",{class:"row",style:"align-items:center;padding:8px 0;border-bottom:1px solid var(--line2)"},h("div",{},h("b",{text:it.name}),h("div",{class:"muted",text:money(it.amt)})),h("select",{"aria-label":"Team member for "+it.name,onchange:e=>it.emp=e.target.value},h("option",{value:"",text:"Skip – not in the app"}),team.map(p=>h("option",{value:p.id,text:p.name,selected:p.id===it.emp}))))),
      foot(h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:step1},"Back"),h("button",{class:"btn",style:"flex:0 0 auto",onclick:async()=>{const L=items.filter(x=>x.emp); if(!L.length) return showErr(err,"Choose at least one person."); if(new Set(L.map(x=>x.emp)).size<L.length) return showErr(err,"The same person is chosen twice.");
        try{await savePay(L);bg.remove();await CLOUD.loadAtt(S.me.role);toast(L.length+" salaries saved.");}catch(e){showErr(err,e.message||String(e));}}},"Save salaries"))); };
  const step1=()=>{const ta=h("textarea",{rows:9,dir:"auto",placeholder:"Name, monthly salary\nAhmed Ali, 3000",oninput:e=>txt=e.target.value});ta.value=txt;box.replaceChildren(h("div",{class:"muted",style:"margin-bottom:8px",text:"One person per line. People who are not in your Team are skipped."}),ta,foot(h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>bg.remove()},"Cancel"),h("button",{class:"btn",style:"flex:0 0 auto",onclick:step2},"Match names")));};
  const bg=modal("Paste salaries",[box,err]); step1();
}
async function saveAttCfg(patch,msg){const old=S.att.cfg; S.att.cfg={...attCfg(),...patch}; try{await idb.put("att",S.att.cfg);toast(msg||"Saved.");}catch(e){S.att.cfg=old;toast("Could not save ("+(e.message||e)+")",true);}}
/* admin decides who appears in attendance; a hidden person keeps his saved times and salary */
function attShowCard(){
  const L=Object.values(S.roster).filter(p=>p.active!==false).sort((a,b)=>a.name.localeCompare(b.name)), shown=L.filter(p=>attEmp(p.id).mode!=="off").length;
  const flip=(p,on)=>{const E=attEmp(p.id); return saveAttCfg({emp:{...attCfg().emp,[p.id]:{...E,mode:on?(E.was||"clock"):"off",was:on?"":(E.mode||"clock")}}},p.name+(on?" is now shown in attendance.":" is now hidden from attendance."));};
  return h("div",{class:"card"},h("h2",{},"Who is in attendance",h("span",{class:"hint",text:shown+" of "+L.length+" shown"})),
    h("div",{class:"muted",style:"margin-bottom:8px",text:"Untick a person to hide him from the daily board, monthly sheet, salary total and Excel. His Attendance tab disappears too. Saved times are kept."}),
    L.map(p=>{const on=attEmp(p.id).mode!=="off"; return h("label",{class:"sumrow",style:"align-items:center;margin:0;cursor:pointer;min-height:44px"},h("span",{style:"font-weight:650;color:"+(on?"inherit":"var(--mut)"),text:p.name}),
      h("span",{style:"display:flex;gap:10px;align-items:center"},h("span",{class:"muted",text:on?"Shown":"Hidden"}),h("input",{type:"checkbox",checked:on,style:"width:22px;height:22px;flex:0 0 auto",onchange:e=>flip(p,e.target.checked)})));}));
}
function attPayCard(){
  const L=Object.values(S.roster).filter(p=>p.active!==false).sort((a,b)=>a.name.localeCompare(b.name)), none=L.filter(p=>attEmp(p.id).mode!=="off"&&S.att.pay[p.id]==null).length;
  return h("div",{class:"card"},h("h2",{},"Team salaries",h("span",{class:"hint",text:"only the admin can see these"})),
    none?h("div",{class:"note warn",text:(none===1?"1 person has":none+" people have")+" no salary yet, so no pay is calculated for them."}):null,
    h("button",{class:"btn",style:"margin-bottom:12px",onclick:pastePayModal},"Paste salaries"),
    L.map(p=>h("div",{class:"sumrow",style:"align-items:center"},h("span",{},h("b",{text:p.name}),h("div",{class:"muted",text:{fixed:"Fixed salary, no clock",off:"Not in attendance"}[attEmp(p.id).mode]||"Clocks in, "+(attEmp(p.id).hours||attCfg().hours)+" h a day"})),
      h("span",{style:"display:flex;gap:10px;align-items:center"},h("b",{class:"num",text:S.att.pay[p.id]==null?"–":money(S.att.pay[p.id])}),h("button",{class:"btn sec sm",onclick:()=>empModal(p)},"Edit")))));
}
function empModal(p){
  const E=attEmp(p.id), f={sal:S.att.pay[p.id]??"",mode:E.mode||"clock",hours:E.hours||"",from:E.from||"",joined:E.joined||""}, err=errBox();
  const bg=modal(p.name,[h("label",{style:"margin-top:0",text:"Total monthly salary"}),h("input",{type:"number",inputmode:"decimal",step:"0.01",value:f.sal,oninput:e=>f.sal=e.target.value}),
    h("label",{text:"Attendance"}),h("select",{onchange:e=>f.mode=e.target.value},[["clock","Clocks in and out"],["fixed","Fixed salary, no clock"],["off","Not in attendance"]].map(([v,t])=>h("option",{value:v,text:t,selected:f.mode===v}))),
    h("label",{text:"Hours a day (empty = "+attCfg().hours+")"}),h("input",{type:"number",inputmode:"decimal",step:"0.5",value:f.hours,oninput:e=>f.hours=e.target.value}),
    h("div",{class:"row"},h("div",{},h("label",{text:"Attendance counts from"}),h("input",{type:"date",value:f.from,oninput:e=>f.from=e.target.value})),h("div",{},h("label",{text:"Joined on (salary starts)"}),h("input",{type:"date",value:f.joined,oninput:e=>f.joined=e.target.value}))),err,
    foot(h("button",{class:"btn sec",style:"flex:0 0 auto",onclick:()=>bg.remove()},"Cancel"),h("button",{class:"btn",style:"flex:0 0 auto",onclick:async()=>{
      if(f.sal!==""&&!(+f.sal>=0)) return showErr(err,"Enter the salary as a number."); if(f.hours!==""&&!(+f.hours>0&&+f.hours<=16)) return showErr(err,"Hours a day must be between 1 and 16.");
      try{ if(f.sal===""){ if(S.att.pay[p.id]!=null){const {error}=await CLOUD.sb.from("pay").delete().eq("emp_id",p.id);if(error)throw error;delete S.att.pay[p.id];} } else {await savePay([{emp:p.id,amt:r2(f.sal)}]);S.att.pay[p.id]=r2(f.sal);}
        bg.remove(); await saveAttCfg({emp:{...attCfg().emp,[p.id]:{mode:f.mode,hours:+f.hours||0,from:f.from,joined:f.joined}}},"Saved for "+p.name+"."); }catch(e){showErr(err,e.message||String(e));}
    }},"Save"))]);
}
function attSetupCard(){
  const c=attCfg(), f=S.att.edit=S.att.edit||{...c,weekend:[...c.weekend]}; const num=(t,k,step)=>h("div",{},h("label",{text:t}),h("input",{type:"number",inputmode:"decimal",step:step||"1",value:f[k],oninput:e=>f[k]=e.target.value}));
  return h("div",{class:"card"},h("h2",{text:"Working hours and pay rules"}),
    h("div",{class:"row"},num("Hours a day","hours","0.5"),h("div",{},h("label",{text:"Work starts at"}),h("input",{type:"time",value:f.startTime,oninput:e=>f.startTime=e.target.value})),num("Minutes allowed late or short","grace"),num("Unpaid break, minutes","breakMin")),
    h("div",{class:"row"},h("div",{},h("label",{text:"Attendance counts from"}),h("input",{type:"date",value:f.start||"",oninput:e=>f.start=e.target.value})),h("div",{},h("label",{text:"A missed day deducts"}),h("select",{onchange:e=>f.basis=e.target.value==="cal"?"cal":30},h("option",{value:"30",text:"Salary ÷ 30",selected:f.basis!=="cal"}),h("option",{value:"cal",text:"Salary ÷ days in the month",selected:f.basis==="cal"}))),num("Overtime rate × (0 = not paid)","otRate","0.1")),
    h("label",{text:"Weekly rest days"}),h("div",{class:"pills"},["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"].map((t,i)=>h("button",{class:"pill"+(f.weekend.includes(i)?" on":""),"aria-pressed":String(f.weekend.includes(i)),onclick:()=>{f.weekend=f.weekend.includes(i)?f.weekend.filter(d=>d!==i):[...f.weekend,i];render();}},t))),
    h("button",{class:"btn",style:"margin-top:14px",onclick:async()=>{ const v={hours:+f.hours,startTime:f.startTime,grace:+f.grace,breakMin:+f.breakMin,basis:f.basis,otRate:+f.otRate,start:f.start,weekend:f.weekend};
      if(!(v.hours>0&&v.hours<=16)||!(v.grace>=0)||!(v.breakMin>=0)||!(v.otRate>=0)||!v.startTime||!v.start) return toast("Check the working hours: a value is missing or not valid.",true); S.att.edit=null; await saveAttCfg(v,"Working hours saved."); }},"Save rules"),
    h("div",{class:"muted",style:"margin-top:10px",text:"Rules and salaries apply to every month you open, past months included. Download the Excel at month-end to keep the final figures."}));
}
function attDashCard(){
  if(!S.cloud||!isAdmin()||S.att.state!=="ok") return null; const m=monthOf(attToday()), L=attTeam().map(p=>attOf(p.id,m));
  return h("div",{class:"card s12"},h("h2",{},"Attendance today",h("button",{class:"btn sec sm",style:"margin-left:auto",onclick:()=>goTab("att")},"Open")),
    h("div",{class:"row"},[["In now",L.filter(o=>o.today.open).length+" of "+L.length],["Not in yet",L.filter(o=>!o.today.code).length],["Earned this month",(S.cfg.currency||"SAR")+" "+money(L.reduce((t,o)=>t+o.t.earned,0))]].map(([t,v])=>h("div",{},h("div",{class:"muted",text:t}),h("div",{style:"font-size:18px;font-weight:700",text:v})))));
}

/* ---------- Excel: company format, live formulas ---------- */
async function attExcel(m,L){
  try{
    if(!window.ExcelJS) await loadScript("https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js");
    saveBlob("Attendance_"+m+".xlsx",new Blob([await (await attBook(m,L)).xlsx.writeBuffer()],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
  }catch(e){ toast("Could not make the Excel file ("+(e.message||e)+")",true); }
}
/* the company workbook style, shared by the attendance and fleet files */
function houseBook(m){
  const wb=new ExcelJS.Workbook(), DT="FF03504F",LT="FFEAF1F0",GO="FFB59547",WH="FFFFFFFF",RD="FFC00000",NF='#,##0.00;-#,##0.00;"-"', tag=mLabel(m)+"-"+m.slice(0,4);
  const fill=k=>({type:"pattern",pattern:"solid",fgColor:{argb:k}}), font=(k,b,z)=>({name:"Calibri",size:z||12,bold:!!b,color:{argb:k}}), hair={style:"hair",color:{argb:DT}}, xd=s=>new Date(s+"T00:00:00Z"), CL=n=>{let s="";while(n>0){s=String.fromCharCode(65+(n-1)%26)+s;n=Math.floor((n-1)/26);}return s;};
  function sheet(name,sub,cols,data,boxes){
    const ws=wb.addWorksheet(name,{views:[{showGridLines:false,zoomScale:70,state:"frozen",ySplit:15,xSplit:3}],pageSetup:{paperSize:9,orientation:"landscape",fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:"15:15"}}), n=cols.length, last=15+Math.max(1,data.length);
    cols.forEach((k,i)=>ws.getColumn(i+1).width=k.w||12);
    [[String(S.cfg.company||"").toUpperCase(),WH,DT],[sub,DT,LT],["MONTH OF "+tag.toUpperCase(),WH,GO]].forEach(([t,f,b],i)=>{ws.mergeCells(i+1,1,i+1,n);const x=ws.getCell(i+1,1);x.value=t;x.font=font(f,true,20);x.alignment={horizontal:"center",vertical:"middle"};x.fill=fill(b);ws.getRow(i+1).height=27;if(i===2)for(let j=1;j<=n;j++)ws.getCell(3,j).border={bottom:{style:"double",color:{argb:"FF000000"}}};});
    ws.getRow(4).height=5;
    boxes.forEach(([t,f,v,fmt],i)=>{const a=ws.getCell(5+i,3),b=ws.getCell(5+i,4);ws.mergeCells(5+i,4,5+i,Math.min(n,name.startsWith("Attendance")?8:5));a.value=t;a.font=font(WH,true);a.fill=fill(DT);b.value={formula:f(last),result:v};b.font=font(DT,true);b.fill=fill(LT);b.numFmt=fmt||NF;b.alignment={horizontal:"right"};});
    cols.forEach((k,i)=>{const h1=ws.getCell(15,i+1),t=ws.getCell(14,i+1),l=CL(i+1);h1.value=k.h;h1.font=font(WH,true);h1.fill=fill(DT);h1.alignment={horizontal:"center",vertical:"middle",wrapText:true};h1.border={top:{style:"hair",color:{argb:LT}},left:{style:"hair",color:{argb:LT}},bottom:{style:"hair",color:{argb:LT}},right:{style:"hair",color:{argb:LT}}};
      t.fill=fill(LT);t.font=font(DT,true);t.border={bottom:{style:"double",color:{argb:DT}}};if(k.sum){t.value={formula:`SUBTOTAL(9,${l}16:${l}${last})`,result:r2(data.reduce((z,r)=>z+(+(r[i]&&r[i].formula?r[i].result:r[i])||0),0))};t.numFmt=NF;}else if(i===2)t.value="Total";});
    ws.getRow(15).height=48;
    data.forEach((r,ri)=>{ws.getRow(16+ri).height=15.75;r.forEach((v,i)=>{const x=ws.getCell(16+ri,i+1),k=cols[i];x.value=v;x.font=font(k.red&&v&&(v.result===undefined?v:v.result)?RD:DT,k.key);x.alignment={horizontal:k.mid?"center":"left",vertical:"middle"};x.border={top:hair,bottom:hair};if(k.fmt)x.numFmt=k.fmt;if(k.key)x.fill=fill(LT);if(k.code&&(v==="A"||v==="FIX"))x.font=font(RD,true);});});
    ws.autoFilter={from:{row:15,column:1},to:{row:last,column:n}}; ws.pageSetup.printArea=`A1:${CL(n)}${last}`; return ws;
  }
  return {wb,sheet,CL,xd,NF,tag};
}
async function attBook(m,L){
  const {wb,sheet,CL,xd,NF,tag}=houseBook(m), c=attCfg(), dim=dimOf(m);
  const T=(k)=>r2(L.reduce((t,o)=>t+(o.t[k]||0),0)), days=[...Array(dim)].map((_,i)=>i+1), A=CL(4), Z=CL(3+dim), cnt=(r,ks,res)=>({formula:ks.map(k=>`COUNTIF(${A}${r}:${Z}${r},"${k}")`).join("+"),result:res}), codeN=(o,ks)=>o.days.filter(x=>ks.includes(x.code)).length;
  const sName="Salary "+tag;
  if(isAdmin()) sheet(sName,"SALARY EARNED BY ATTENDANCE",[{h:"No.",w:6},{h:"Code",w:13},{h:"Employee",w:34},{h:"Monthly Salary",w:16,fmt:NF,sum:1},{h:"Hours a Day",w:10,fmt:NF},{h:"Days Paid",w:10,fmt:NF},{h:"Missed Days",w:10,fmt:NF,sum:1},{h:"Hours Worked",w:12,fmt:NF,sum:1},{h:"Overtime Hours",w:12,fmt:NF,sum:1},{h:"Salary to Date",w:16,fmt:NF,sum:1},{h:"Deduction",w:14,fmt:NF,sum:1,red:1},{h:"Overtime Pay",w:14,fmt:NF,sum:1},{h:"Earned to Date",w:17,fmt:NF,sum:1,key:1}],
    L.map((o,i)=>{const r=16+i,t=o.t,u=t.units,ms=t.missed; return [i+1,o.p.code||"",o.p.name,t.hasSalary?t.salary:null,t.std,u,ms,r2(t.hours),t.ot,{formula:`ROUND(D${r}*F${r}/${dim},2)`,result:t.accrued},{formula:`IF(AND(G${r}>=F${r},F${r}>0),J${r},MIN(J${r},ROUND(D${r}/${t.basis}*G${r},2)))`,result:t.ded},{formula:`ROUND(I${r}*D${r}/${t.basis}/E${r}*${+c.otRate||0},2)`,result:t.otPay},{formula:`J${r}-K${r}+L${r}`,result:t.earned}];}),
    [["Salary to Date",l=>`SUM(J16:J${l})`,T("accrued")],["Deductions",l=>`-SUM(K16:K${l})`,-T("ded")],["Overtime Pay",l=>`SUM(L16:L${l})`,T("otPay")],["Earned to Date",l=>`SUM(M16:M${l})`,T("earned")]]);
  sheet("Attendance "+tag,"DAILY ATTENDANCE",[{h:"No.",w:6},{h:"Code",w:13},{h:"Employee",w:34},...days.map(d=>({h:String(d),w:5.5,mid:1,code:1})),{h:"Present",w:10,sum:1,mid:1},{h:"Absent",w:10,sum:1,mid:1,red:1},{h:"Leave",w:10,sum:1,mid:1}],
    L.map((o,i)=>[i+1,o.p.code||"",o.p.name,...o.days.map(x=>x.code||null),cnt(16+i,["P","FIX"],codeN(o,["P","FIX"])),cnt(16+i,["A"],codeN(o,["A"])),cnt(16+i,["PL","SL","UL"],codeN(o,["PL","SL","UL"]))]),
    [["Present",l=>`SUM(${CL(4+dim)}16:${CL(4+dim)}${l})`,T("present"),"0"],["Absent",l=>`SUM(${CL(5+dim)}16:${CL(5+dim)}${l})`,T("absent"),"0"],["Leave",l=>`SUM(${CL(6+dim)}16:${CL(6+dim)}${l})`,T("leave"),"0"]]).getCell(9,3).value="P present, A absent, R rest day, PL paid leave, SL sick, UL unpaid leave, H holiday, O day off, F fixed salary, N before start, FIX clock-out missing";
  const log=[]; L.forEach(o=>o.days.filter(x=>x.ss.length||["PL","SL","UL","A"].includes(x.code)).forEach(x=>log.push([o,x]))); log.sort((a,b)=>a[1].d.localeCompare(b[1].d)||a[0].p.name.localeCompare(b[0].p.name));
  sheet("Daily Log "+tag,"CLOCK IN AND OUT",[{h:"No.",w:6},{h:"Date",w:13,fmt:"d-mmm-yy"},{h:"Employee",w:34},{h:"Status",w:20},{h:"In",w:9,mid:1},{h:"Out",w:9,mid:1},{h:"Hours",w:11,fmt:NF,sum:1,key:1},{h:"Late",w:9,mid:1},{h:"Note",w:40}],
    log.map(([o,x],i)=>[i+1,xd(x.d),o.p.name,codeText(x.code),attTime(x.first),attTime(x.last),r2(x.hours),x.late?"Late":"",x.note]),[["Hours",l=>`SUM(G16:G${l})`,r2(log.reduce((t,[,x])=>t+r2(x.hours),0))]]);
  return wb;
}
