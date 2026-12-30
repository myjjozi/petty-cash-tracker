/* Petty Cash Tracker – office screens (part 1): dashboard, approvals, records & receipts. MIT licensed. */
"use strict";

/* ---------- charts & tiles ---------- */
const PAL=["var(--c1)","var(--c2)","var(--c3)","var(--c4)","var(--c5)","var(--c6)","var(--c8)","var(--c7)"];
const sumT=a=>a.reduce((s,c)=>s+(+c.total||0),0), sumV=a=>a.reduce((s,c)=>s+(+c.vat||0),0);
const pctD=(cur,prev)=>prev>0?(cur-prev)/prev*100:null;
function deltaEl(p,goodWhenDown){
  if(p==null) return h("span",{class:"delta",text:"new"});
  const up=p>=0; const cls=Math.abs(p)<0.5?"":(goodWhenDown?(up?"bad":"dn"):(up?"up":""));
  return h("span",{class:"delta "+cls},ic(up?"up":"down",12),Math.abs(p).toFixed(0)+"% vs last month");
}
function sparkSvg(vals){
  const W=70,H=30,mx=Math.max(...vals,1),n=vals.length; const pts=vals.map((v,i)=>[i*(W-4)/(n-1)+2,H-3-(v/mx)*(H-8)]);
  const line=pts.map((p,i)=>(i?"L":"M")+p[0].toFixed(1)+" "+p[1].toFixed(1)).join(" ");
  return fromSvg(`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${line} L${W-2} ${H} L2 ${H} Z" style="fill:var(--accent);opacity:.12"/><path d="${line}" fill="none" style="stroke:var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${pts[n-1][0]}" cy="${pts[n-1][1]}" r="3" style="fill:var(--accent)"/></svg>`);
}
function tile(o){
  return h(o.click?"button":"div",{class:"tile"+(o.on?" on":"")+(o.click?"":" static"),onclick:o.click||null},
    h("div",{class:"lbl"},o.label),h("div",{class:"val"},o.value,o.unit?h("small",{text:o.unit}):null),h("div",{class:"foot"},o.delta||h("span"),o.spark||null));
}
function topRound(x,y,w,hh,r){r=Math.min(r,w/2,hh);return `M${x} ${y+hh}V${y+r}Q${x} ${y} ${x+r} ${y}H${x+w-r}Q${x+w} ${y} ${x+w} ${y+r}V${y+hh}Z`;}
function trendChart(ser,sel){
  const W=660,H=240,pl=44,pr=8,pt=18,pb=28,pw=W-pl-pr,ph=H-pt-pb;
  let mx=Math.max(...ser.map(s=>s.total),1); const raw=mx/4,e10=Math.pow(10,Math.floor(Math.log10(raw))); const unit=[1,2,2.5,3,4,5,10].map(f=>f*e10).find(u=>u>=raw)||raw; mx=unit*4;
  const slot=pw/ser.length,bw=Math.min(54,slot*.5); let g="";
  for(let i=0;i<=4;i++){const y=pt+ph-(ph*i/4);g+=`<line x1="${pl}" x2="${W-pr}" y1="${y}" y2="${y}" style="stroke:var(--line2)" stroke-width="1"/><text x="${pl-8}" y="${y+4}" text-anchor="end" font-size="11" style="fill:var(--faint)">${k$(mx*i/4)}</text>`;}
  ser.forEach((s,i)=>{
    const cx=pl+slot*i+slot/2,x=cx-bw/2,on=s.m===sel; const hp=s.posted/mx*ph,ha=s.appr/mx*ph,hw=(s.pend||0)/mx*ph,yb=pt+ph;
    if(on) g+=`<rect x="${pl+slot*i+4}" y="${pt-6}" width="${slot-8}" height="${ph+6}" rx="10" style="fill:var(--accent-soft)" opacity=".55"/>`;
    const box=(y,hh,top)=>top?topRound(x,y,bw,hh,6):`M${x} ${y+hh}V${y}H${x+bw}V${y+hh}Z`;
    if(hw>0) g+=`<path class="b" d="${box(yb-hp-ha-hw,hw,true)}" style="fill:var(--c3)"/>`;
    if(s.appr>0) g+=`<path class="b" d="${box(yb-hp-ha,ha,!(hw>0))}" style="fill:var(--c1)" opacity=".38"/>`;
    if(s.posted>0) g+=`<path class="b" d="${box(yb-hp,hp,!(s.appr>0||hw>0))}" style="fill:var(--c1)"/>`;
    if(s.total<=0) g+=`<rect x="${x}" y="${yb-2}" width="${bw}" height="2" rx="1" style="fill:var(--line)"/>`;
    else g+=`<text x="${cx}" y="${yb-hp-ha-hw-6}" text-anchor="middle" font-size="11" font-weight="650" style="fill:var(--${on?"ink":"mut"})">${k$(s.total)}</text>`;
    g+=`<text x="${cx}" y="${H-8}" text-anchor="middle" font-size="12" font-weight="${on?700:500}" style="fill:var(--${on?"ink":"mut"})">${mLabel(s.m)}</text>`;
    g+=`<rect class="bar-c" data-m="${s.m}" x="${pl+slot*i}" y="0" width="${slot}" height="${H}" fill="transparent" data-tip="${esc(mLabel(s.m,true)+" · "+money(s.total)+"\nPosted "+money(s.posted)+" · Approved "+money(s.appr)+(s.pend?" · Pending "+money(s.pend):"")+" · "+s.n+" claims")}" style="cursor:pointer"/>`;
  });
  const el=fromSvg(`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Spend by month">${g}</svg>`);
  el.querySelectorAll("[data-m]").forEach(n=>n.onclick=()=>{S.month=n.dataset.m;S.dash.allm=false;render();}); return el;
}
function donut(items,total,active,onPick,label){
  let off=0,g="";
  items.forEach(it=>{const p=total>0?it.v/total*100:0,len=Math.max(0,p-(items.length>1?.8:0));
    g+=`<circle class="seg${active===it.k?" on":""}" data-k="${esc(it.k)}" cx="21" cy="21" r="15.9155" fill="none" stroke-width="5.4" style="stroke:${it.col}" stroke-dasharray="${len.toFixed(2)} ${(100-len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 21 21)" data-tip="${esc(it.k+" · "+money(it.v)+" · "+p.toFixed(0)+"%")}"/>`;off+=p;});
  if(!items.length) g=`<circle cx="21" cy="21" r="15.9155" fill="none" stroke-width="5.4" style="stroke:var(--line2)"/>`;
  const el=fromSvg(`<svg class="donut${active?" has":""}" viewBox="0 0 42 42" role="img" aria-label="Spend by category">${g}<text x="21" y="21.2" text-anchor="middle" font-size="6.2" font-weight="700" style="fill:var(--ink)">${k$(total)}</text><text x="21" y="26.2" text-anchor="middle" font-size="2.7" style="fill:var(--faint)">${esc(S.cfg?.currency||"SAR")} ${esc(label||"APPROVED")}</text></svg>`);
  el.querySelectorAll(".seg").forEach(n=>n.onclick=()=>onPick(n.getAttribute("data-k"))); return el;
}
function ranked(map,sel,onPick,col){
  const e=Object.entries(map).sort((a,b)=>b[1].v-a[1].v); const mx=Math.max(1,...e.map(x=>x[1].v)), tot=e.reduce((t,x)=>t+x[1].v,0);
  if(!e.length) return h("div",{class:"muted",text:"No expenses in this view."});
  return h("div",{},e.map(([k,o])=>h("div",{class:"lrow"+(sel===k?" on":""),onclick:()=>onPick(k)},h("div",{class:"nm"},h("span",{text:o.label+" · "+o.n})),h("div",{class:"num",style:"font-weight:650",text:money(o.v)}),h("div",{class:"meter"},h("i",{style:`width:${o.v/mx*100}%;background:${col}`})))),
    h("div",{class:"sumrow",style:"margin-top:6px;font-weight:700"},h("span",{text:"Total"}),h("span",{class:"num",text:money(tot)})));
}
/* open on "All months" when the current month has no expenses yet but other months do */
function dashPeriod(){const D=S.dash;if(D.allm==null&&S.claims.length)D.allm=!S.claims.some(c=>monthOf(c.date)===S.month&&c.status!=="rejected");}
/* claims whose category or project no longer exists in Setup */
function notSetCard(){
  if(!isAdmin()) return null; const L=S.claims.filter(c=>c.status!=="rejected"&&(!catOf(c.categoryId)||!modelOf(c.modelId))); if(!L.length) return null;
  const save=async(c,patch)=>{try{await saveClaim({...c,...patch});toast("Saved.");}catch(e){toast("Could not save ("+(e.message||e)+")",true);}};
  const sel=(c,list,key,ok)=>ok?null:h("select",{style:"border-color:var(--bad)",onchange:e=>save(c,{[key]:e.target.value})},h("option",{value:"",text:key==="modelId"?"Choose project":"Choose category"}),list.map(x=>h("option",{value:x.id,text:x.name})));
  return h("div",{class:"card s12"},h("h2",{},L.length+" expense"+(L.length===1?"":"s")+" without a category or project"),L.slice(0,20).map(c=>h("div",{class:"row",style:"align-items:center;margin-bottom:8px"},h("div",{},h("b",{text:c.supplier||"Unknown"}),h("div",{class:"muted",text:c.date+" · "+money(c.total)+" · "+nm(c.empId)})),sel(c,cats(),"categoryId",catOf(c.categoryId)),sel(c,models(),"modelId",modelOf(c.modelId)))));
}
const goTab=k=>{const ok=tabsDef().some(t=>t.k===k); S.tab=ok?k:isOffice()?"rec":k==="bal"?"eled":"mine"; render(); window.scrollTo&&window.scrollTo(0,0);};
const toTx=()=>setTimeout(()=>{const e=document.getElementById("dash-tx"); if(e) e.scrollIntoView({behavior:"smooth",block:"start"});},40);
const balCls=b=>b.reimburse>0?"var(--bad)":"var(--ok)";

/* ---------- dashboard ---------- */
function cashCards(){
  const P=people().filter(p=>p.adv.length||p.claims.length);
  const tot=P.reduce((t,p)=>({dep:t.dep+p.b.funded,spent:t.spent+p.b.spent,avail:t.avail+Math.max(0,p.b.avail),rei:t.rei+p.b.reimburse}),{dep:0,spent:0,avail:0,rei:0});
  const tiles=h("div",{class:"kpis"},
    tile({label:"Deposited to date",value:money(tot.dep),unit:S.cfg.currency,click:()=>goTab("bal")}),
    tile({label:"Spent (approved + posted)",value:money(tot.spent),unit:S.cfg.currency,click:()=>goTab("rec")}),
    tile({label:"Available with employees",value:money(tot.avail),unit:S.cfg.currency,click:()=>goTab("eled")}),
    tile({label:"To reimburse",value:money(tot.rei),unit:S.cfg.currency,click:()=>goTab("eled"),delta:h("span",{class:"delta "+(tot.rei?"bad":"dn"),text:tot.rei?"Employees paid from own pocket":"Nothing owed"})}));
  const rows=P.map(p=>h("tr",{style:"cursor:pointer",onclick:()=>{S.led.key=p.id;S.tab="eled";render();}},h("td",{},h("b",{text:p.name})),h("td",{class:"num",text:money(p.b.funded)}),h("td",{class:"num",text:money(p.b.spent)}),
    h("td",{class:"num",style:"font-weight:700;color:"+balCls(p.b),text:p.b.reimburse>0?"Reimburse "+money(p.b.reimburse):money(Math.max(0,p.b.avail))})));
  const tbl=h("div",{class:"card s12"},h("h2",{},"Petty cash by employee",h("span",{class:"hint",text:"to date, all months"})),
    P.length?h("div",{class:"tbl-wrap"},h("table",{},h("thead",{},h("tr",{},["Employee","Deposited","Spent","Available / Reimburse"].map((t,i)=>h("th",{text:t,class:i?"num":""})))),h("tbody",{},rows))):h("div",{class:"muted",text:"No deposits or claims yet. Add employees in Team, then record deposits."}));
  return [h("div",{class:"s12"},tiles),tbl];
}
function viewDash(){
  dashPeriod(); const D=S.dash,m=S.month,all=S.claims,cur=S.cfg.currency,onlyA=D.basis==="appr";
  /* a returned claim is back with the employee: it stays listed, but its money is not counted until it is resubmitted */
  const back=c=>c.status==="returned", live=all.filter(c=>c.status!=="rejected"), mc=D.allm?live:live.filter(c=>monthOf(c.date)===m);
  const isA=c=>["approved","posted"].includes(c.status), inB=c=>!onlyA||isA(c), money_=c=>inB(c)&&!back(c);
  const valid=mc.filter(isA), pend=mc.filter(c=>!isA(c)&&!back(c)), ret=mc.filter(back), shown=mc.filter(money_); /* shown = what every total and breakdown below adds up to */
  const prevV=live.filter(c=>monthOf(c.date)===shiftM(m,-1)&&money_(c));
  const ser=[-5,-4,-3,-2,-1,0].map(i=>{const x=shiftM(m,i);const v=live.filter(c=>monthOf(c.date)===x&&money_(c));
    return {m:x,posted:sumT(v.filter(c=>c.status==="posted")),appr:sumT(v.filter(c=>c.status==="approved")),pend:sumT(v.filter(c=>!isA(c))),vat:sumV(v),n:v.length,total:sumT(v)};});
  const fl=new Map(mc.map(c=>[c.id,flagsFor(c)]));
  const flagged=mc.filter(inB).filter(c=>c.status!=="posted"&&fl.get(c.id).length); const serious=flagged.filter(c=>fl.get(c.id).some(x=>x.hard)).length;
  const awaiting=S.claims.filter(c=>c.status==="submitted").length; const setF=(k,v)=>{D[k]=D[k]===v?null:v;render();if(D[k]) toTx();};
  const dl=f=>D.allm?h("span",{class:"delta",text:"all months"}):deltaEl(pctD(f(shown),f(prevV))), clear=()=>{D.cat=D.model=D.line=D.emp=D.flag=null;};
  const outside=D.allm?0:live.length-mc.length;
  const basis=h("div",{class:"s12",style:"display:flex;gap:8px;flex-wrap:wrap;align-items:center"},h("div",{class:"pills"},[["all","All submitted"],["appr","Approved only"]].map(([k,t])=>h("button",{class:"pill"+(D.basis===k?" on":""),"aria-pressed":String(D.basis===k),onclick:()=>{D.basis=k;render();}},t))),
    h("span",{class:"muted",text:onlyA?"Pending claims are left out":"Includes claims still waiting for approval"}),
    ret.length?h("span",{class:"muted",text:"· "+ret.length+" returned ("+cur+" "+money(sumT(ret))+") not counted"}):null,
    outside?h("button",{class:"btn sec sm",onclick:()=>{D.allm=true;render();}},outside+" more in other months – show all"):null);
  const kp=h("div",{class:"kpis",style:"grid-template-columns:repeat(auto-fit,minmax(180px,1fr));margin:0"},
    tile({label:onlyA?"Approved spend":"Total spend",value:money(sumT(shown)),unit:cur,delta:dl(sumT),spark:sparkSvg(ser.map(s=>s.total)),click:()=>{clear();render();toTx();}}),
    tile({label:"Input VAT",value:money(sumV(shown)),unit:cur,delta:dl(sumV),spark:sparkSvg(ser.map(s=>s.vat)),click:()=>goTab("rec")}),
    tile({label:"Claims",value:String(shown.length),unit:valid.length+" approved",delta:h("span",{class:"delta",text:"avg "+money(shown.length?sumT(shown)/shown.length:0)}),spark:sparkSvg(ser.map(s=>s.n)),click:()=>goTab("rec")}),
    tile({label:"Awaiting approval",value:String(awaiting),unit:cur+" "+k$(sumT(S.claims.filter(c=>c.status==="submitted"))),delta:h("span",{class:"delta "+(awaiting?"up":"dn"),text:awaiting?"Review now":"All clear"}),click:()=>goTab("appr")}),
    tile({label:"Needs attention",value:String(flagged.length),unit:serious?serious+" serious":"",on:D.flag==="any",delta:h("span",{class:"delta "+(flagged.length?"bad":"dn"),text:flagged.length?"Filter list":"No flags"}),click:()=>setF("flag","any")}));
  const pP=sumT(pend),pA=sumT(valid.filter(c=>c.status==="approved")),pO=sumT(valid.filter(c=>c.status==="posted")),pT=pP+pA+pO;
  const seg=(v,col,t)=>pT>0&&v>0?`<div data-tip="${esc(t+" · "+money(v))}" style="flex:${v};background:${col};min-width:6px"></div>`:"";
  const pipe=h("div",{class:"card s12"},h("h2",{},D.allm?"Pipeline, all months":"Month pipeline",h("span",{class:"hint",text:"Click a stage to open it"})),
    fromSvg(`<div style="display:flex;height:12px;border-radius:7px;overflow:hidden;gap:2px;background:var(--line2)">${seg(pP,"var(--c3)","Pending approval")}${seg(pA,"var(--c2)","Approved, not yet posted")}${seg(pO,"var(--ok)","Posted to accounts")}</div>`),
    h("div",{class:"row",style:"margin-top:12px"},[["var(--c3)","Pending approval",pP,pend.length,"appr"],["var(--c2)","Approved – ready to post",pA,valid.filter(c=>c.status==="approved").length,"month"],["var(--ok)","Posted to accounts",pO,valid.filter(c=>c.status==="posted").length,"rec"]].map(([col,t,v,n,go])=>
      h("div",{style:"cursor:pointer",title:"Open",onclick:()=>goTab(go)},h("div",{class:"muted",style:"display:flex;align-items:center;gap:7px"},h("span",{style:`width:9px;height:9px;border-radius:3px;background:${col};display:inline-block`}),t),h("div",{style:"font-size:18px;font-weight:700;font-variant-numeric:tabular-nums"},cur+" "+money(v),h("span",{class:"faint",style:"font-size:12.5px;font-weight:500",text:"  · "+n}))))));
  const trend=h("div",{class:"card s7"},h("h2",{},"Spend trend",h("span",{class:"hint",text:"Click a month to open it"})),
    h("div",{class:"seg-legend"},h("span",{},fromSvg('<i style="background:var(--c1)"></i>'),"Posted"),h("span",{},fromSvg('<i style="background:var(--c1);opacity:.38"></i>'),"Approved, not yet posted"),onlyA?null:h("span",{},fromSvg('<i style="background:var(--c3)"></i>'),"Pending")),h("div",{class:"chartwrap"},trendChart(ser,m)));
  const NS="Not set", catN=c=>catOf(c.categoryId)?.name||NS, modN=c=>modelOf(c.modelId)?.name||NS, lineN=c=>lineOf(c.modelId)||NS;
  const by=(key,label)=>{const o={};shown.forEach(c=>{const k=key(c);const x=o[k]=o[k]||{v:0,n:0,label:label?label(c):k};x.v=r2(x.v+(+c.total||0));x.n++;});return o;};
  const byCat=by(catN),byMod=by(modN),byLine=by(lineN),byEmp=by(c=>c.empId,c=>nm(c.empId));
  const catArr=Object.entries(byCat).sort((a,b)=>b[1].v-a[1].v); const topC=catArr.slice(0,7).map(([k,o],i)=>({k,v:o.v,col:PAL[i]}));
  const restV=catArr.slice(7).reduce((s,[,o])=>s+o.v,0); if(restV>0) topC.push({k:"Other",v:restV,col:PAL[7]});
  const totC=sumT(shown); const pickCat=k=>{if(k!=="Other")setF("cat",k);};
  const cat=h("div",{class:"card s5"},h("h2",{},"By category",h("span",{class:"hint",text:"Click to filter"})),
    h("div",{class:"donutwrap"},donut(topC,totC,D.cat,pickCat,onlyA?"APPROVED":"SUBMITTED"),h("div",{class:"legend"},topC.length?topC.map(it=>h("div",{class:"lrow"+(D.cat===it.k?" on":""),onclick:()=>pickCat(it.k)},h("div",{class:"nm"},h("span",{class:"sw",style:`background:${it.col}`}),h("span",{text:it.k})),h("div",{class:"num",style:"font-weight:650",text:money(it.v)+" · "+(totC?Math.round(it.v/totC*100):0)+"%"}))):h("div",{class:"muted",text:"No expenses in this view."}))));
  /* every expense type under one heading; tap to open the groups and the accounts */
  const types=isOffice()?cats():catsFor(S.me.empId), tv=c=>(byCat[c.name]||{v:0}).v, loose=Object.keys(byCat).filter(k=>!types.some(c=>c.name===k));
  const allT=h("div",{class:"card s12 xp",style:"padding:0;overflow:hidden"},h("button",{type:"button",class:"xph",style:"border:0;border-radius:0","aria-expanded":String(!!D.xp),onclick:()=>{D.xp=!D.xp;render();}},h("span",{class:"xpn",style:"font-weight:700",text:"All types of expense"}),h("span",{class:"xpc",text:types.length}),h("b",{class:"num",text:cur+" "+money(totC)}),h("span",{class:"xpa",text:D.xp?"▴":"▾"})),
    ...(D.xp?grouped(types).flatMap(g=>{const on=D.xpGrp===g.key;return [h("button",{type:"button",class:"xpg"+(on?" on":""),"aria-expanded":String(on),onclick:()=>{D.xpGrp=on?null:g.key;render();}},h("span",{text:g.title}),h("span",{class:"xpc",text:g.items.length}),h("b",{class:"num",text:money(g.items.reduce((t,c)=>t+tv(c),0))}),h("span",{class:"xpa",text:on?"▴":"▾"})),
      ...(on?g.items.map(c=>h("button",{type:"button",class:"xpopt"+(D.cat===c.name?" on":""),onclick:()=>setF("cat",c.name)},h("span",{class:"xpn"},catLabel(c)),h("span",{class:"xpc",text:codeOf(c)}),h("span",{class:"num"+(tv(c)?"":" faint"),text:tv(c)?money(tv(c)):"–"}))):[])];})
      .concat(loose.map(k=>h("button",{type:"button",class:"xpopt",onclick:()=>setF("cat",k)},h("span",{class:"xpn",text:k}),h("span",{class:"num",text:money(byCat[k].v)})))):[]));
  const cnt=code=>mc.filter(inB).filter(c=>fl.get(c.id).some(f=>f.code===code)).length;
  const ctl=h("div",{class:"card s6"},h("h2",{},"Controls",h("span",{class:"hint",text:"Click to list"})),
    [["dupInv","Duplicate invoices"],["dupPay","Possible duplicate payments"],["vat","VAT problems"],["noRcpt","Missing receipts"],["bal","Over balance / no deposit"]].map(([k,t])=>{const n=cnt(k);
      return h("button",{class:"ctl"+(D.flag===k?" on":""),onclick:()=>setF("flag",k)},h("span",{class:"dot "+(n?"bad":"ok")}),h("span",{text:t}),h("b",{style:"color:var(--"+(n?"bad":"ok")+")",text:n}));}));
  const line=h("div",{class:"card s6"},h("h2",{text:"By business line"}),ranked(byLine,D.line,k=>setF("line",k),"var(--c5)"));
  const mod=h("div",{class:"card s6"},h("h2",{text:"By project"}),ranked(byMod,D.model,k=>setF("model",k),"var(--c2)"));
  const emp=h("div",{class:"card s6"},h("h2",{text:"By employee"}),ranked(byEmp,D.emp,k=>setF("emp",k),"var(--c6)"));
  const rows=mc.filter(c=>inB(c)&&(!D.cat||catN(c)===D.cat)&&(!D.model||modN(c)===D.model)&&(!D.line||lineN(c)===D.line)&&(!D.emp||c.empId===D.emp)
    &&(!D.flag||(D.flag==="any"?(c.status!=="posted"&&fl.get(c.id).length>0):fl.get(c.id).some(f=>f.code===D.flag)))).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  const chips=[[D.cat,"cat","Category"],[D.model,"model","Project"],[D.line,"line","Business line"],[D.emp&&nm(D.emp),"emp","Employee"],[D.flag&&({any:"Needs attention",dupInv:"Duplicate invoices",dupPay:"Duplicate payments",vat:"VAT problems",noRcpt:"Missing receipts",bal:"Balance"}[D.flag]),"flag","Flag"]].filter(x=>x[0]);
  const tx=h("div",{class:"card s12",id:"dash-tx"},h("h2",{},"Transactions",h("span",{class:"hint",text:rows.length+" shown · "+cur+" "+money(sumT(rows.filter(money_)))+(rows.some(back)?" · returned not counted":"")})),
    chips.length?h("div",{class:"pills",style:"margin-bottom:12px"},chips.map(([v,k,l])=>h("button",{class:"fchip",onclick:()=>{D[k]=null;render();}},l+": "+v,ic("x",13))),h("button",{class:"pill",onclick:()=>{clear();render();}},"Clear all")):null,
    rows.length?h("div",{class:"tbl-wrap"},h("table",{},h("thead",{},h("tr",{},["Date","Supplier","Employee","Category","Project","Amount","Status","Flags"].map((t,i)=>h("th",{text:t,class:i===5?"num":""})))),
      h("tbody",{},rows.slice(0,40).map(c=>{const f=fl.get(c.id)||[];const hard=f.some(x=>x.hard);
        return h("tr",{},h("td",{style:"white-space:nowrap",text:c.date}),
          h("td",{},c.receipt?h("a",{href:"#",onclick:e=>{e.preventDefault();viewReceipt(c.receipt);},style:"color:inherit;font-weight:600;text-decoration:none",text:c.supplier||"Unknown"}):h("span",{style:"font-weight:600",text:c.supplier||"Unknown"}),h("div",{class:"muted",text:c.invoiceNo?"Inv "+c.invoiceNo:"No invoice no."})),
          h("td",{text:nm(c.empId)}),h("td",{text:catOf(c.categoryId)?.name||"–"}),h("td",{text:modelOf(c.modelId)?.name||"–"}),h("td",{class:"num",style:back(c)?"color:var(--mut);text-decoration:line-through":"font-weight:650",text:money(c.total)}),h("td",{},h("span",{class:"chip "+c.status,text:STAT[c.status]||c.status})),
          h("td",{},f.length&&c.status!=="posted"?h("span",{class:"flag"+(hard?" hard":""),"data-tip":f.map(x=>x.t).join("\n"),text:f.length+(f.length===1?" flag":" flags")}):h("span",{class:"faint",text:"–"})));}))),
      rows.length>40?h("div",{class:"muted",style:"margin-top:10px"},"Showing 40 of "+rows.length+". ",h("a",{href:"#",onclick:e=>{e.preventDefault();S.tab="rec";render();}},"Open Records for the full list")):null)
      :h("div",{class:"empty"},ic("search",34),h("div",{text:"Nothing matches these filters."})));
  const stale=!S.cloud&&S.claims.length&&(!S.me.lastBackupAt||(Date.now()-new Date(S.me.lastBackupAt))>7*864e5);
  return h("div",{class:"grid"},stale?h("div",{class:"s12"},h("div",{class:"note warn",style:"margin:0"},"All data lives on this device. Make a backup now: ",h("a",{href:"#",onclick:e=>{e.preventDefault();S.tab="setup";render();}},"Setup → Backup"),".")):null,
    S.cloud&&isAdmin()&&testing()?h("div",{class:"note warn s12",style:"margin:0"},"Testing until "+goLive()+". You can delete any entry. Before you go live: ",h("a",{href:"#",onclick:e=>{e.preventDefault();S.tab="setup";render();setTimeout(()=>document.getElementById("clearCard")?.scrollIntoView(),50);}},"clear all test data"),"."):null,basis,h("div",{class:"s12"},kp),notSetCard(),allT,cat,trend,mod,line,emp,ctl,typeof attDashCard==="function"?attDashCard():null,pipe,...cashCards(),tx);
}

/* ---------- approvals ---------- */
const needsUpdate=id=>{if(S.cloud)return false;const r=S.roster[id];if(!r)return false;const sa=r.statementAt||"";const cl=claimsOf(id),ad=advOf(id);if(!cl.length&&!ad.length)return false;
  return cl.some(c=>String(c.updatedAt||"")>sa)||ad.some(a=>String(a.at||"")>sa||String(a.editedAt||"")>sa);};
async function sendStatement(id){
  try{const b=buildStatement(id); const r=await shareFile(bundleName("update",S.roster[id].name),jsonBlob(b),"Petty cash update – "+S.roster[id].name);
    if(r==="cancelled") return; S.roster[id].statementAt=nowIso(); await saveRoster(S.roster[id]);
    toast(r==="shared"?"Update shared with "+S.roster[id].name+".":"File saved – send it to "+S.roster[id].name+" by WhatsApp or email.");
  }catch(e){toast("Could not prepare the file: "+(e.message||e),true);}
}
async function importFiles(fs){
  const sum=[]; let bad=0;
  for(const f of fs){
    try{const b=await readBundle(f); if(b.type!=="claims") throw new Error("Not a claims file");
      const r=await importClaims(b); sum.push(r.name+": "+r.added+" new"+(r.updated?", "+r.updated+" corrected":"")+(r.skipped?", "+r.skipped+" already had":""));
    }catch(e){bad++;sum.push((f.name||"file")+": "+(e.message||e));}
  }
  toast("Received – "+sum.join(" · "),bad>0&&sum.length===bad);
}
function statementCard(){
  if(S.cloud) return null;
  const list=people().filter(p=>needsUpdate(p.id)&&p.id!==S.me.empId);
  if(!list.length) return null;
  return h("div",{class:"card"},h("h2",{text:"Employees waiting for an update"}),h("div",{class:"muted",style:"margin-bottom:8px"},"Decisions, serial numbers and balances reach each employee through one small file."),
    list.map(p=>h("div",{class:"sumrow",style:"align-items:center"},h("span",{},h("b",{text:p.name}),h("span",{class:"muted",text:"  balance "+money(p.b.avail)})),h("button",{class:"btn sm",style:"flex:0 0 auto",onclick:()=>sendStatement(p.id)},ic("send",14),"Send update"))));
}
function viewAppr(){
  const imp=S.cloud?null:filePick("application/json,.json",true,importFiles);
  const drop=S.cloud?null:h("div",{class:"drop",ondragover:e=>{e.preventDefault();drop.classList.add("over");},ondragleave:()=>drop.classList.remove("over"),ondrop:async e=>{e.preventDefault();drop.classList.remove("over");await importFiles([...e.dataTransfer.files]);}},
    h("div",{style:"font-weight:650;color:var(--ink);margin-bottom:6px",text:"Receive claims from employees"}),
    h("button",{class:"btn",onclick:()=>imp.click()},ic("inbox",16),"Open claims file(s)"),
    h("div",{class:"muted",style:"margin-top:8px",text:"Employees send a claims file by WhatsApp or email. Open it here, or drop it on this box."}));
  const list=S.claims.filter(c=>c.status==="submitted").sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt)));
  const cards=list.map(c=>{
    const f=flagsFor(c); let cm=""; let catSel=c.categoryId,modSel=c.modelId; const self=c.empId===S.me.empId;
    const act=async kind=>{
      if(kind!=="approved"&&!cm.trim()) return toast("Please write a short comment for the employee.",true);
      if(kind==="approved"&&f.some(x=>x.hard&&x.code!=="noProj")&&!cm.trim()) return toast("This claim has a serious flag. Write a comment explaining why you are approving it.",true);
      if(kind==="approved"&&self&&!cm.trim()) return toast("This is your own expense. Write a comment before approving it – it is recorded as self-approved.",true);
      if(kind==="approved"&&isClosed(monthOf(c.date))) return toast("That period is closed.",true);
      if(kind==="approved"&&(!catSel||(!modSel&&models().length))) return toast("Choose category and project first.",true);
      try{
        const hist=(c.history||[]).concat([{at:nowIso(),by:S.me.name,action:kind,...(cm.trim()?{comment:cm.trim()}:{}),...(self&&kind==="approved"?{self:true}:{})}]);
        const n={...c,status:kind,history:hist,...(kind==="approved"?{categoryId:catSel,modelId:modSel,approvedBy:S.me.name,approvedAt:nowIso(),flags:f.map(x=>x.code)}:{})};
        await saveClaim(n); await logAct(kind,n,(self&&kind==="approved"?"SELF-APPROVED · ":"")+cm.trim());
        toast(kind==="approved"?"Approved and locked.":kind==="returned"?"Returned to the employee.":"Rejected."); if(S.cloud&&typeof notifyModal==="function") setTimeout(()=>notifyModal(S.claims.find(x=>x.id===n.id)||n,kind),50);
      }catch(e){toast("Could not save ("+(e.message||"error")+")",true);}
    };
    return h("div",{class:"card"},h("div",{class:"item"},c.receipt?thumbFor(c.receipt):h("div",{class:"thumb muted",style:"display:grid;place-items:center;font-size:11px"},"no receipt"),
      h("div",{class:"grow"},h("div",{style:"display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"},h("b",{style:"font-size:15.5px",text:c.supplier||"?"}),h("b",{class:"num",style:"font-size:17px",text:S.cfg.currency+" "+money(c.total)})),
        h("div",{class:"muted"},`${c.serial||""} · ${nm(c.empId)} · ${c.date} · Inv ${c.invoiceNo||"–"} · VAT ${money(c.vat)} · VAT no ${c.vatNo||"–"}`),
        h("div",{class:"muted"},c.notes||""),h("div",{style:"margin-top:4px"},flagEls(f)))),
      f.some(x=>x.hard&&x.code!=="noProj")?h("div",{class:"note bad",style:"margin:12px 0 4px"},h("b",{text:"⚠ Alert for the approver"}),f.filter(x=>x.hard&&x.code!=="noProj").map(x=>h("div",{style:"margin-top:4px",text:x.t}))):null,
      c.receipt?receiptPanel(c.receipt):h("div",{class:"note warn",style:"margin:12px 0 4px",text:"No invoice or receipt was attached to this claim. Consider returning it so the employee can add one."}),
      h("div",{class:"row"},
        h("div",{},h("label",{text:"Category"}),h("select",{onchange:e=>{catSel=e.target.value;}},h("option",{value:"",text:"–"}),cats().map(x=>h("option",{value:x.id,text:x.name,selected:x.id===catSel})))),
        h("div",{},h("label",{text:"Project"}),h("select",{onchange:e=>{modSel=e.target.value;}},h("option",{value:"",text:"–"}),models().map(x=>h("option",{value:x.id,text:x.name,selected:x.id===modSel}))))),
      h("label",{text:"Comment (required to return or reject, to override a serious flag, or to approve your own expense)"}),h("input",{dir:"auto",oninput:e=>{cm=e.target.value;}}),
      h("div",{class:"row",style:"margin-top:14px;justify-content:flex-end"},h("button",{class:"btn red",style:"flex:0 0 auto",onclick:()=>act("rejected")},"Reject"),h("button",{class:"btn amb",style:"flex:0 0 auto",onclick:()=>act("returned")},"Return"),h("button",{class:"btn",style:"flex:0 0 auto",onclick:()=>act("approved")},"Approve")));
  });
  const weekAgo=new Date(Date.now()-7*864e5).toISOString(); const dupAtt=S.cloud?S.activity.filter(a=>a.action==="duplicate blocked"&&String(a.at)>=weekAgo).sort((a,b)=>String(b.at).localeCompare(String(a.at))):[];
  const dupBanner=dupAtt.length?h("div",{class:"note bad"},h("b",{text:"⚠ "+dupAtt.length+" duplicate invoice attempt"+(dupAtt.length>1?"s":"")+" blocked in the last 7 days"}),
    dupAtt.slice(0,8).map(a=>h("div",{style:"margin-top:4px;font-weight:500",text:fmtAt(a.at)+" · "+(a.by||"?")+" tried to claim "+(a.supplier||"an invoice")+(a.total?" ("+money(a.total)+")":"")+" – "+(a.note||"")}))):null;
  return h("div",{},dupBanner,drop?h("div",{class:"card"},drop):null,statementCard(),cards.length?cards:emptyState("appr","All caught up",S.cloud?"Nothing is waiting for approval. New claims appear here by themselves.":"Nothing is waiting for approval."));
}

/* ---------- records & receipts ---------- */
const RC_HEAD=["Serial","Entered on","Expense date","Supplier","Supplier VAT no","Invoice no","Net","VAT","Total","Currency","Category","Project","Business line","Account","Employee","Status","Notes","Receipt file","Claim id"];
const rcSheet=(rows,files)=>rows.map(c=>[c.serial||"",fmtAt(c.createdAt),c.date,c.supplier,c.vatNo,c.invoiceNo,c.net,c.vat,c.total,S.cfg.currency,catOf(c.categoryId)?.name||"",modelOf(c.modelId)?.name||"",lineOf(c.modelId),acctOf(c),nm(c.empId),STAT[c.status]||c.status,c.notes||"",c.receipt?(files&&files.get(c.id)||rcName(c,"")):"NO RECEIPT",c.id]);
async function exportList(rows,kind){
  if(!rows.length) return toast("Nothing to export.",true); const data=rcSheet(rows); const tag=(S.rec.month==="all"?"all":S.rec.month)+"_"+today();
  if(kind==="csv") saveBlob("receipts-list_"+tag+".csv",new Blob([csvFor(RC_HEAD,data)],{type:"text/csv"})); else saveBlob("receipts-list_"+tag+".xlsx",buildXlsx(RC_HEAD,data,new Set([6,7,8]),"Receipts"));
}
async function downloadZip(rows){
  const R=S.rec; if(R.busy) return; const withR=rows.filter(c=>c.receipt); if(!withR.length) return toast("None of these claims has a receipt file.",true);
  R.busy="start"; render(); const prog=t=>{const e=document.getElementById("rcProg");if(e)e.textContent=t;};
  const files=[],names=new Map(),failed=[]; const enc=new TextEncoder(); let i=0; const used=new Set();
  for(const c of withR){ i++; prog("Collecting receipts… "+i+" / "+withR.length);
    try{const b=await getBlob(c.receipt); if(!b) throw new Error("missing"); const u8=new Uint8Array(await b.arrayBuffer()); const ext=sniffExt(u8); let n=rcName(c,ext),k=2; while(used.has(n)) n=rcName(c,ext).replace(/(\.\w+)$/,"_"+(k++)+"$1"); used.add(n); files.push({name:n,data:u8}); names.set(c.id,n);}catch(e){failed.push(c);} }
  prog("Building the ZIP…"); const data=rcSheet(rows,names);
  files.push({name:"_INDEX_receipts.xlsx",data:new Uint8Array(await buildXlsx(RC_HEAD,data,new Set([6,7,8]),"Receipts").arrayBuffer())}); files.push({name:"_INDEX_receipts.csv",data:enc.encode(csvFor(RC_HEAD,data))});
  const miss=rows.filter(c=>!c.receipt).concat(failed);
  if(miss.length) files.push({name:"_MISSING_receipts.txt",data:enc.encode("These claims have no readable receipt file – chase them:\r\n\r\n"+miss.map(c=>(c.serial||"no serial")+" | "+c.date+" | "+(c.supplier||"?")+" | "+money(c.total)+" | "+nm(c.empId)).join("\r\n"))});
  saveBlob("receipts_"+(R.month==="all"?"all-months":R.month)+"_"+today()+".zip",buildZip(files));
  R.busy=""; S.msg={t:"ZIP saved – "+(withR.length-failed.length)+" receipts"+(miss.length?", "+miss.length+" claim(s) without a readable receipt are listed in _MISSING_receipts.txt":"")+"."}; render();
}
function delBlock(c){
  if(testing()&&isAdmin()) return "";
  if(c.status==="posted") return "Posted – reverse it in your accounting system first";
  if(c.status==="approved"&&isClosed(monthOf(c.date))) return "Period "+monthOf(c.date)+" is closed – re-open it first";
  return "";
}
async function doDelete(list,reason){
  S.busy=true; let ok=0,fail=0;
  for(const c of list){
    if(delBlock(c)){fail++;continue;}
    try{ const a={id:uuid(),claimId:c.id,src:"claim",serial:c.serial||"",supplier:c.supplier||"",invoiceNo:c.invoiceNo||"",date:c.date||"",total:+c.total||0,vat:+c.vat||0,empId:c.empId||"",status:c.status,receipt:c.receipt||"",reason,deletedBy:S.me.name,deletedAt:nowIso()};
      S.audit.push(a); await idb.put("audit",a); await delClaim(c.id); if(c.receipt&&!S.claims.some(x=>x.receipt===c.receipt)) await idb.del("blobs",c.receipt);
      ok++; await logAct("deleted",c,reason); S.rec.sel.delete(c.id);
    }catch(e){fail++;}
  }
  S.busy=false; toast(ok?`Deleted ${ok} record${ok===1?"":"s"}.`+(fail?` ${fail} could not be deleted.`:""):"Nothing was deleted.",!ok);
}
function openDelete(list){
  if(!list.length) return; const total=sumT(list);
  askReason(list.length===1?"Delete this expense?":"Delete "+list.length+" expenses?",(testing()&&list.some(c=>c.status==="posted")?"Posted entries are included. If you entered them in your accounting system, delete them there too. ":"")+"This removes the record and its receipt for everyone. It cannot be undone, but the deletion is kept in the log.","Delete permanently",r=>doDelete(list,r),{danger:true,placeholder:"e.g. duplicate scan, wrong receipt, test entry"});
}
function openReject(c){
  askReason("Reject this approved expense?","It will stop counting against the employee's balance and will not be exported for posting. The record and your reason stay in the log.","Reject expense",async r=>{
    await saveClaim({...c,status:"rejected",history:(c.history||[]).concat([{at:nowIso(),by:S.me.name,action:"rejected",comment:r}])}); await logAct("rejected",c,r); toast("Rejected. It no longer counts in balances or Month-end.");},{danger:true,placeholder:"e.g. Not a company expense"});
}
function recRows(){
  const R=S.rec,q=norm(R.q);
  return S.claims.filter(c=>(R.month==="all"||monthOf(c.date)===R.month)&&(R.emp==="all"||c.empId===R.emp)&&(R.status==="all"||(R.status==="pending"?["submitted","returned"].includes(c.status):R.status==="norcpt"?!c.receipt:c.status===R.status))
    &&(!q||norm([c.serial,c.supplier,c.invoiceNo,c.vatNo,nm(c.empId),catOf(c.categoryId)?.name,c.notes,c.total,c.date].join(" ")).includes(q)))
    .sort((a,b)=>(serialNum(b)-serialNum(a))||String(b.date).localeCompare(String(a.date)));
}
function viewRec(){
  const R=S.rec; const ms=[...new Set(S.claims.map(c=>monthOf(c.date)).filter(Boolean))].sort().reverse(); const emps=[...new Set(S.claims.map(c=>c.empId))];
  const bar=h("div",{class:"card"},
    h("div",{class:"row",style:"align-items:flex-end"},
      h("div",{style:"flex:2;min-width:200px"},h("label",{style:"margin-top:0",text:"Search"}),h("input",{placeholder:"Serial, supplier, invoice no., employee, amount…",value:R.q,oninput:e=>{R.q=e.target.value;R.lim=60;draw();}})),
      h("div",{style:"flex:0 0 170px"},h("label",{style:"margin-top:0",text:"Month"}),h("select",{onchange:e=>{R.month=e.target.value;R.sel.clear();R.lim=60;draw();}},h("option",{value:"all",text:"All months"}),ms.map(m=>h("option",{value:m,text:mLabel(m,true),selected:R.month===m})))),
      h("div",{style:"flex:0 0 170px"},h("label",{style:"margin-top:0",text:"Employee"}),h("select",{onchange:e=>{R.emp=e.target.value;R.sel.clear();R.lim=60;draw();}},h("option",{value:"all",text:"Everyone"}),emps.map(u=>h("option",{value:u,text:nm(u),selected:R.emp===u}))))),
    h("div",{class:"pills",id:"recPills",style:"margin-top:14px"}),
    h("div",{id:"rcActs",style:"display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px"}),h("div",{id:"rcProg",class:"muted",style:"margin-top:6px"}));
  const body=h("div",{class:"card",id:"rcBody"});
  function draw(){
    const base=recRows(); const all=S.claims.filter(c=>(R.month==="all"||monthOf(c.date)===R.month)&&(R.emp==="all"||c.empId===R.emp));
    const cnt=s=>s==="all"?all.length:s==="pending"?all.filter(c=>["submitted","returned"].includes(c.status)).length:s==="norcpt"?all.filter(c=>!c.receipt).length:all.filter(c=>c.status===s).length;
    document.getElementById("recPills").replaceChildren(...[["all","All"],["approved","Approved"],["posted","Posted"],["rejected","Rejected"],["pending","Pending"],["norcpt","No receipt"]].map(([k,t])=>h("button",{class:"pill"+(R.status===k?" on":""),onclick:()=>{R.status=k;R.sel.clear();R.lim=60;draw();}},t,h("i",{text:cnt(k)}))));
    const rows=base; const sel=rows.filter(c=>R.sel.has(c.id)); const target=sel.length?sel:rows; const noR=rows.filter(c=>!c.receipt).length;
    document.getElementById("rcActs").replaceChildren(...[
      h("button",{class:"btn",disabled:!!R.busy||!target.some(c=>c.receipt),onclick:()=>downloadZip(target)},ic("file",16),"Receipts ZIP ("+target.filter(c=>c.receipt).length+")"),
      h("button",{class:"btn sec",disabled:!!R.busy,onclick:()=>exportList(target,"xlsx")},"Excel list"),h("button",{class:"btn sec",disabled:!!R.busy,onclick:()=>exportList(target,"csv")},"CSV list"),
      (sel.length&&isAdmin())?h("button",{class:"btn red sm",onclick:()=>openDelete(sel)},ic("trash",15),"Delete selected ("+sel.length+")"):null,
      h("span",{class:"muted",text:rows.length+" record"+(rows.length===1?"":"s")+" · "+S.cfg.currency+" "+money(sumT(rows))+(noR?" · "+noR+" without receipt":"")+(sel.length?" · "+sel.length+" selected":"")})].filter(Boolean));
    const head=h("tr",{},h("th",{style:"width:34px"},h("input",{type:"checkbox",checked:rows.length&&sel.length===rows.length,onchange:e=>{R.sel=e.target.checked?new Set(rows.map(c=>c.id)):new Set();draw();}})),
      ["Receipt","Serial","Date","Supplier","Employee","Category","Amount","Status",""].map((t,i)=>h("th",{text:t,class:i===6?"num":""})));
    const trs=rows.slice(0,R.lim).map(c=>{const blk=delBlock(c);
      return h("tr",{},h("td",{},h("input",{type:"checkbox",checked:R.sel.has(c.id),onchange:e=>{e.target.checked?R.sel.add(c.id):R.sel.delete(c.id);draw();}})),
        h("td",{},c.receipt?thumbFor(c.receipt):h("span",{class:"chip rejected",text:"Missing"})),h("td",{style:"white-space:nowrap;font-weight:650",text:c.serial||"–"}),h("td",{style:"white-space:nowrap",text:c.date}),
        h("td",{},h("div",{style:"font-weight:600",text:c.supplier||"Unknown"}),h("div",{class:"muted",text:c.invoiceNo?("Inv "+c.invoiceNo):"No invoice no."})),
        h("td",{text:nm(c.empId)}),h("td",{text:catOf(c.categoryId)?.name||"–"}),h("td",{class:"num",style:"font-weight:650",text:money(c.total)}),h("td",{},h("span",{class:"chip "+c.status,text:STAT[c.status]||c.status})),
        h("td",{style:"white-space:nowrap;text-align:right"},h("div",{style:"display:flex;gap:6px;justify-content:flex-end;align-items:center"},
          c.receipt?h("button",{class:"btn sec sm",onclick:()=>downloadReceipt(c)},"Download"):null,
          c.status==="approved"?h("button",{class:"btn sec sm",style:"color:var(--bad)",title:"Reject this approved expense before it is posted",onclick:()=>openReject(c)},"Reject"):null,
          !isAdmin()?null:!blk?h("button",{class:"iconbtn",style:"width:32px;height:32px;color:var(--bad)",title:"Delete",onclick:()=>openDelete([c])},ic("trash",16)):h("span",{class:"iconbtn",style:"width:32px;height:32px;opacity:.55",title:blk},ic("lock",15)))));});
    body.replaceChildren(...[rows.length?h("div",{class:"tbl-wrap"},h("table",{},h("thead",{},head),h("tbody",{},trs))):h("div",{class:"empty"},ic("rec",36),h("div",{text:"No records match."})),
      rows.length>R.lim?h("button",{class:"btn sec",style:"margin-top:10px",onclick:()=>{R.lim+=100;draw();}},"Show more ("+(rows.length-R.lim)+" left)"):null].filter(Boolean));
  }
  const log=S.audit.slice().sort((a,b)=>String(b.deletedAt).localeCompare(String(a.deletedAt)));
  const logCard=h("div",{class:"card"},h("h2",{},"Deletion log",h("span",{class:"hint",text:log.length+" entr"+(log.length===1?"y":"ies")})),
    log.length?[h("button",{class:"btn sec sm",onclick:()=>{R.showLog=!R.showLog;render();}},R.showLog?"Hide":"Show"),R.showLog?h("div",{class:"tbl-wrap",style:"margin-top:12px"},h("table",{},h("thead",{},h("tr",{},["Deleted","By","Serial","Supplier","Date","Amount","Was","Reason"].map((t,i)=>h("th",{text:t,class:i===5?"num":""})))),
      h("tbody",{},log.slice(0,100).map(a=>h("tr",{},h("td",{style:"white-space:nowrap",text:fmtAt(a.deletedAt)}),h("td",{text:a.deletedBy}),h("td",{text:a.serial||""}),h("td",{text:a.supplier||"–"}),h("td",{text:a.date||""}),h("td",{class:"num",text:money(a.total)}),h("td",{text:STAT[a.status]||a.status}),h("td",{class:"muted",text:a.reason||""})))))):null]
    :h("div",{class:"muted",text:"Nothing has been deleted yet. Every deletion is recorded here with the reason."}));
  setTimeout(draw,0); return h("div",{},bar,body,logCard);
}
