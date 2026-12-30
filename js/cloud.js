/* Petty Cash Tracker – shared database mode (Supabase). MIT licensed.
   Employees sign in with their employee code + PIN. The admin decides who can approve.
   Security comes from Supabase Auth + row level security (supabase/schema.sql), not from this file. */
"use strict";

const CLOUD={
  LIB:"https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js",
  DOMAIN:"pct.example.com",
  url:"",key:"",sb:null,uid:null,timer:null,sig:"",_bc:{},
  /* ---- configuration: baked in config.js, or saved on this device, or opened from a share link ---- */
  readConfig(){
    try{ if(/[?&]local=1/.test(location.search)) return null; }catch(e){}
    try{ const m=/[#&]cfg=([^&]+)/.exec(location.hash||""); if(m){ const j=JSON.parse(atob(m[1].replace(/-/g,"+").replace(/_/g,"/")));
        if(j&&j.url&&j.key){ localStorage.setItem("pct-cloud",JSON.stringify({url:j.url,key:j.key})); history.replaceState(null,"",location.pathname+location.search); } } }catch(e){}
    const base=window.PCT_CONFIG; if(base&&base.url&&base.key) return {url:base.url,key:base.key,baked:true};
    try{ const c=JSON.parse(localStorage.getItem("pct-cloud")||"null"); if(c&&c.url&&c.key) return c; }catch(e){}
    return null;
  },
  shareLink(){ const base=location.origin+location.pathname; if(window.PCT_CONFIG&&window.PCT_CONFIG.url) return base;
    return base+"#cfg="+btoa(JSON.stringify({url:this.url,key:this.key})).replace(/\+/g,"-").replace(/\//g,"_"); },
  emailFor:code=>String(code||"").trim().toLowerCase()+"@"+CLOUD.DOMAIN,
  pw:(code,pin)=>"pct:"+String(code||"").trim().toUpperCase()+":"+pin,
  okCode:c=>/^[A-Za-z0-9][A-Za-z0-9._-]{2,19}$/.test(String(c||"").trim()),
  okPin:p=>/^\d{6,12}$/.test(String(p||"")),
  friendly(e){
    const m=String(e&&(e.message||e.error_description)||e||"");
    if(/invalid login/i.test(m)) return "Wrong employee code or PIN.";
    if(/already registered|already been registered/i.test(m)) return "This code is already activated. Sign in with your PIN instead.";
    if(/database error saving|unknown or already activated/i.test(m)) return "This code cannot be activated: it is not on the list, or it was already activated. Ask the admin.";
    if(/rate limit|too many/i.test(m)) return "Too many attempts. Wait a few minutes and try again.";
    if(/email not confirmed/i.test(m)) return "Setup problem: in Supabase turn OFF Authentication > Sign In / Providers > Email > Confirm email, then ask the admin to reset your PIN.";
    if(/DUPLICATE_INVOICE/.test(m)) return m.replace(/^.*DUPLICATE_INVOICE:\s*/,"");
    if(/duplicate key|staff_code_uq/i.test(m)) return "That employee code is already used. Choose another.";
    if(/failed to fetch|networkerror|load failed/i.test(m)) return "No connection to the server. Check your internet and try again.";
    return m||"Something went wrong.";
  },
  /* ---- start ---- */
  async boot(cfg){
    this.url=cfg.url.replace(/\/+$/,""); this.key=cfg.key; S.cloud=true;
    await this.connect();
    const {data}=await this.sb.auth.getSession();
    if(data&&data.session){ try{ await this.afterLogin(data.session.user); }catch(e){ S.cloudErr=this.friendly(e); await this.sb.auth.signOut().catch(()=>{}); S.me=null; } }
    S.ready=true;
  },
  async connect(){
    if(this.sb) return;
    await loadScript(this.LIB);
    this.sb=supabase.createClient(this.url,this.key,{auth:{persistSession:true,autoRefreshToken:true,storageKey:"pct-auth"}});
  },
  async afterLogin(user){
    this.uid=user.id; await this.reload(true);
    if(!S.me) throw new Error("This account is not active. Ask the admin.");
    clearInterval(this.timer); this.timer=setInterval(()=>this.refresh(),20000);
    document.addEventListener("visibilitychange",()=>{if(!document.hidden&&S.me)this.refresh();});
  },
  async login(code,pin){
    try{ await this.connect(); }catch(e){ throw new Error("Could not load the app files from the internet. Check your connection and try again."); }
    const {data,error}=await this.sb.auth.signInWithPassword({email:this.emailFor(code),password:this.pw(code,pin)});
    if(error) throw new Error(this.friendly(error));
    try{ await this.afterLogin(data.user); }catch(e){ await this.sb.auth.signOut().catch(()=>{}); throw new Error(this.friendly(e)); }
  },
  async activate(code,pin){
    try{ await this.connect(); }catch(e){ throw new Error("Could not load the app files from the internet. Check your connection and try again."); }
    const {data,error}=await this.sb.auth.signUp({email:this.emailFor(code),password:this.pw(code,pin)});
    if(error) throw new Error(this.friendly(error));
    if(!data.session) throw new Error("Setup problem: in Supabase turn OFF Authentication > Sign In / Providers > Email > Confirm email, then try again or ask the admin to reset your PIN.");
    await this.afterLogin(data.user);
  },
  async logout(){
    clearInterval(this.timer); await this.sb.auth.signOut().catch(()=>{});
    try{localStorage.removeItem("pct-pins");}catch(e){} S.invite=null;S.bulkRes=null;S._stash=0;S.me=null;S.claims=[];S.advances=[];S.roster={};S.activity=[];S.audit=[];S.periods={};S.limits={};S.att={rows:[],pay:{},cfg:null,state:"load",month:"",sql:""};if(S.fleet)S.fleet={rows:[],state:"load",people:[],view:"day",d:"",from:"",rev:"",sql:"",cfg:{}};S.dash={cat:null,model:null,line:null,emp:null,flag:null,basis:"all",allm:null};S.tab="";S.draft=null;this.sig="";this._bc={};render();
  },
  async changePin(code,oldPin,newPin){
    const {error:e1}=await this.sb.auth.signInWithPassword({email:this.emailFor(code),password:this.pw(code,oldPin)});
    if(e1) throw new Error("Your current PIN is not correct.");
    const {error}=await this.sb.auth.updateUser({password:this.pw(code,newPin)}); if(error) throw new Error(this.friendly(error));
  },
  /* ---- reading ---- */
  async fetchAll(table,cols,order){
    const out=[]; for(let from=0;;from+=1000){
      let q=this.sb.from(table).select(cols||"*").range(from,from+999); if(order) q=q.order(order,{ascending:false});
      const {data,error}=await q; if(error) throw error; out.push(...data); if(data.length<1000) break; }
    return out;
  },
  staffOf(r){return {id:r.id,code:r.code,name:r.name,position:r.position||"",phone:r.phone||"",role:r.role,isApprover:!!r.is_approver,active:r.active!==false,userId:r.user_id,createdAt:r.created_at};},
  async reload(first){
    const [st,se,cl,ad,ac,au]=await Promise.all([this.fetchAll("staff"),this.fetchAll("settings"),this.fetchAll("claims","id,data"),this.fetchAll("advances","id,data"),
      this.fetchAll("activity","id,data","at").then(a=>a.slice(0,1500)),this.fetchAll("audit","id,data","at").then(a=>a.slice(0,1500))]);
    const roster={}; st.forEach(r=>roster[r.id]=this.staffOf(r));
    const mine=st.find(r=>r.user_id===this.uid&&r.active!==false);
    let cfg=null,periods={},limits={},attCfg=null,attVer=1,fleetCfg={}; se.forEach(r=>{ if(r.id==="cfg") cfg=r.data; else if(r.id==="limits") limits=r.data||{}; else if(r.id==="att") attCfg=r.data; else if(r.id==="fleet") fleetCfg=r.data||{}; else if(r.id==="att_ver") attVer=+(r.data&&r.data.v)||1; else if(r.id.startsWith("period:")){const m=r.id.slice(7);periods[m]={...r.data,id:m};} });
    S.roster=roster; S.claims=cl.map(r=>r.data); S.advances=ad.map(r=>r.data); S.activity=ac.map(r=>r.data).reverse(); S.audit=au.map(r=>r.data).reverse(); S.periods=periods; S.limits=limits; S.att.cfg=attCfg; S.att.ver=attVer; if(S.fleet) S.fleet.cfg=fleetCfg;
    S.cfg=cfg||S.cfg||defaultCfg();
    if(mine){
      const role=mine.role==="admin"?"admin":mine.is_approver?"approver":"employee";
      S.me={id:"me",cloud:true,mode:role==="employee"?"employee":"office",role,empId:mine.id,name:mine.name,code:mine.code};
      if(role==="admin"&&!cfg) await this.put("meta",S.cfg).catch(()=>{});
      await this.loadAtt(role); if(typeof loadFleet==="function") await loadFleet(!!first);
    }else S.me=null;
    return mine;
  },
  /* attendance rows (own rows for employees, everyone for the admin – enforced by the database) and salaries (admin only) */
  async loadAtt(role){
    const A=S.att, first=shiftM(monthOf(typeof attToday==="function"?attToday():today()),-1), from=(A.month&&A.month<first?A.month:first)+"-01";
    try{
      const out=[]; for(let i=0;;i+=1000){ const {data,error}=await this.sb.from("attendance").select("*").gte("day",from).order("day").order("id").range(i,i+999); if(error) throw error; out.push(...data); if(data.length<1000) break; }
      let pay={}; if(role==="admin"){ const {data,error}=await this.sb.from("pay").select("emp_id,salary"); if(error) throw error; data.forEach(r=>pay[r.emp_id]=+r.salary); }
      A.rows=out; A.pay=pay; A.state="ok"; A.from=from;
      if(role==="admin"&&!A.cfg&&typeof attDefaults==="function"){ A.cfg={...attDefaults(),start:attToday()}; await this.put("att",A.cfg); }
    }catch(e){ if(/PGRST205|42P01/.test(e.code||"")||/could not find the table|does not exist/i.test(e.message||"")) A.state="setup"; else { console.warn("attendance",e); if(A.state!=="ok") A.state="error"; } }
  },
  signature(){
    const t=[S.claims.map(c=>c.id+"|"+c.status+"|"+(c.updatedAt||"")).join(),S.advances.map(a=>a.id+"|"+a.amount+"|"+(a.editedAt||"")).join(),
      Object.values(S.roster).map(r=>[r.id,r.name,r.isApprover,r.active,r.phone,r.position].join("|")).join(),JSON.stringify(S.cfg),JSON.stringify(S.limits||{}),Object.keys(S.periods).map(m=>m+S.periods[m].closed).join(),S.activity.length,S.audit.length,S.att.state,JSON.stringify([S.att.rows,S.att.pay,S.att.cfg,S.att.ver]),S.fleet?S.fleet.state+S.fleet.rev+JSON.stringify(S.fleet.cfg):""].join("#");
    let x=0; for(let i=0;i<t.length;i++) x=(x*31+t.charCodeAt(i))|0; return x+":"+t.length;
  },
  async refresh(){
    if(!S.me||S.busy||this._rf) return; this._rf=true;
    try{ const before=this.signature(); const wasRole=S.me.role; await this.reload(false);
      if(!S.me){ clearInterval(this.timer); S.cloudErr="This account was switched off by the admin."; render(); return; }
      if(S.me.role!==wasRole) S.tab="";
      const after=this.signature(); if(after!==before) render(true); }
    catch(e){ console.warn("refresh",e); } finally{ this._rf=false; }
  },
  /* ---- writing (used by the store through the idb adapter) ---- */
  async docPut(table,o){
    let r=await this.sb.from(table).update({data:o}).eq("id",o.id).select("id,data"); if(r.error) throw r.error;
    if(!r.data.length){ r=await this.sb.from(table).insert({id:o.id,data:o}).select("id,data"); if(r.error) throw r.error; }
    if(r.data[0]) Object.assign(o,r.data[0].data); return o;
  },
  async put(s,o){
    const sb=this.sb;
    if(s==="claims"||s==="advances") return this.docPut(s,o);
    if(s==="activity"||s==="audit"){ const {error}=await sb.from(s).insert({id:o.id,data:o}); if(error) throw error; return o; }
    if(s==="meta"){ if(o.id!=="cfg") return o; const {error}=await sb.from("settings").upsert({id:"cfg",data:o}); if(error) throw error; return o; }
    if(s==="periods"){ const {error}=await sb.from("settings").upsert({id:"period:"+o.id,data:o}); if(error) throw error; return o; }
    if(s==="limits"){ const {error}=await sb.from("settings").upsert({id:"limits",data:o.data}); if(error) throw error; return o; }
    if(s==="att"){ const {error}=await sb.from("settings").upsert({id:"att",data:o}); if(error) throw error; return o; }
    if(s==="roster"){ const {error}=await sb.from("staff").update({name:o.name,position:o.position||"",phone:o.phone||"",is_approver:!!o.isApprover,active:o.active!==false}).eq("id",o.id); if(error) throw error; return o; }
    throw new Error("Not available in shared mode");
  },
  async del(s,id){
    const sb=this.sb;
    if(s==="claims"||s==="advances"){ const {error}=await sb.from(s).delete().eq("id",id); if(error) throw error; return; }
    if(s==="periods"){ const {error}=await sb.from("settings").delete().eq("id","period:"+id); if(error) throw error; return; }
    if(s==="activity"||s==="audit"){ const {error}=await sb.from(s).delete().eq("id",id); if(error) throw error; return; }
    if(s==="blobs"){ await sb.storage.from("receipts").remove([id]); delete this._bc[id]; return; }
    if(s==="roster"){ const {error}=await sb.rpc("admin_delete_staff",{p_staff:id}); if(error) throw error; return; }
    throw new Error("Not available in shared mode");
  },
  /* ---- is this invoice number already claimed by anyone? (needs supabase/update7.sql; quietly skipped if not installed) ---- */
  async invoiceCheck({invoiceNo,vatNo,supplier,excludeId}){
    try{ const {data,error}=await this.sb.rpc("invoice_check",{p_invoice:invoiceNo||"",p_vat:vatNo||"",p_supplier:supplier||"",p_exclude:excludeId||""}); if(error) return null; return Array.isArray(data)?data:[]; }
    catch(e){ return null; }
  },
  /* ---- receipt files ---- */
  async putBlob(blob){
    const path=this.uid+"/"+uuid();
    const {error}=await this.sb.storage.from("receipts").upload(path,blob,{contentType:blob.type||"image/jpeg",upsert:false}); if(error) throw error;
    this._bc[path]=blob; return path;
  },
  async getBlob(path){
    if(this._bc[path]) return this._bc[path];
    const {data,error}=await this.sb.storage.from("receipts").download(path); if(error||!data) return null;
    return this._bc[path]=data;
  },
  /* ---- admin: people ---- */
  async addStaff({code,name,position,phone,pin,isApprover}){
    code=String(code||"").trim().toUpperCase();
    if(!this.okCode(code)) throw new Error("The employee code needs 3-20 letters or digits (no spaces).");
    if(!this.okPin(pin)) throw new Error("The PIN must be 6 to 12 digits.");
    const ins=await this.sb.from("staff").insert({code,name,position:position||"",phone:phone||"",is_approver:!!isApprover}).select().single();
    if(ins.error) throw new Error(this.friendly(ins.error));
    const tmp=supabase.createClient(this.url,this.key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:"pct-tmp"}});
    const r=await tmp.auth.signUp({email:this.emailFor(code),password:this.pw(code,pin)});
    if(r.error){ await this.sb.from("staff").delete().eq("id",ins.data.id); throw new Error(this.friendly(r.error)); }
    const warn=!r.data.session;
    await tmp.auth.signOut().catch(()=>{});
    const row=await this.sb.from("staff").select("*").eq("id",ins.data.id).single();
    if(row.data){ if(!row.data.user_id){ await this.sb.from("staff").delete().eq("id",ins.data.id); throw new Error("The login could not be created. Try again."); } S.roster[row.data.id]=this.staffOf(row.data); }
    return {id:ins.data.id,warn};
  },
  async resetPin(staffId,code,pin){
    if(!this.okPin(pin)) throw new Error("The PIN must be 6 to 12 digits.");
    const {error}=await this.sb.rpc("admin_reset_pin",{p_staff:staffId,p_password:this.pw(code,pin)}); if(error) throw new Error(this.friendly(error));
  },
};
const isAdmin=()=>S.me?.role==="admin"||(!S.cloud&&S.me?.mode==="office");
const isApprover=()=>S.me?.role==="approver";
/* office screens enter expenses for other people only for the admin */
const onBehalf=()=>S.me?.mode==="office"&&isAdmin();
