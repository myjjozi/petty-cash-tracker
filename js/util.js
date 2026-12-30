/* Petty Cash Tracker – helpers (no dependencies). MIT licensed. */
"use strict";

/* ---------- DOM ---------- */
function h(tag, attrs, ...kids){
  const e=document.createElement(tag);
  for(const [k,v] of Object.entries(attrs||{})){
    if(v==null||v===false) continue;
    if(k==="class") e.className=v; else if(k==="text") e.textContent=v;
    else if(k.startsWith("on")) e[k]=v; else if(k==="value") e.value=v;
    else if(k==="checked") e.checked=!!v; else if(k==="disabled") e.disabled=!!v;
    else e.setAttribute(k,v===true?"":v);
  }
  for(const kid of kids.flat()){ if(kid==null||kid===false) continue; e.append(kid.nodeType?kid:document.createTextNode(String(kid))); }
  return e;
}
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function fromSvg(str){const t=document.createElement("template");t.innerHTML=str.trim();return t.content.firstElementChild;}

/* ---------- numbers, dates, text ---------- */
const money=n=>(Number(n)||0).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const k$=n=>{n=+n||0;const a=Math.abs(n);return a>=1e6?(n/1e6).toFixed(1)+"M":a>=1e4?Math.round(n/1e3)+"K":a>=1e3?(n/1e3).toFixed(1)+"K":String(Math.round(n));};
const r2=n=>Math.round((Number(n)||0)*100)/100;
const today=()=>{const d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,10)};
const nowIso=()=>new Date().toISOString();
const uuid=()=>(typeof crypto!=="undefined"&&crypto.randomUUID)?crypto.randomUUID():"xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==="x"?r:(r&3|8)).toString(16)});
/* Arabic-Indic and Persian digits -> 0-9 */
const latin=s=>String(s||"").replace(/[٠-٩]/g,d=>d.charCodeAt(0)-0x660).replace(/[۰-۹]/g,d=>d.charCodeAt(0)-0x6F0);
const norm=s=>latin(s).toUpperCase().replace(/[^A-Z0-9؀-ۿ]/g,"");
const validVat=v=>/^3\d{13}3$/.test(latin(v).replace(/\s/g,""));
const monthOf=d=>String(d||"").slice(0,7);
const mLabel=(m,long)=>{const [y,mo]=m.split("-").map(Number);return new Date(Date.UTC(y,mo-1,1)).toLocaleString("en",{month:long?"long":"short",year:long?"numeric":undefined,timeZone:"UTC"});};
const shiftM=(m,n)=>{const [y,mo]=m.split("-").map(Number);const d=new Date(Date.UTC(y,mo-1+n,1));return d.getUTCFullYear()+"-"+String(d.getUTCMonth()+1).padStart(2,"0");};
const fmtAt=iso=>{if(!iso)return "";const d=new Date(iso);if(isNaN(d))return "";d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,16).replace("T"," ");};
const initials=n=>String(n||"?").trim().split(/\s+/).map(w=>w[0]).slice(0,2).join("").toUpperCase()||"?";
const safeName=s=>String(s||"").normalize("NFKC").replace(/[\\/:*?"<>|\u0000-\u001F]/g," ").replace(/\s+/g,"_").replace(/^_+|_+$/g,"").slice(0,40);

/* ---------- hashing (PIN) ---------- */
async function sha(t){
  try{const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(t));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");}
  catch(e){let a=0x811c9dc5,b=5381;for(const c of t){a=Math.imul(a^c.charCodeAt(0),16777619);b=(b*33)^c.charCodeAt(0);}return "f"+(a>>>0).toString(16)+(b>>>0).toString(16);}
}

/* ---------- ZATCA e-invoice QR (TLV, base64) ---------- */
function parseZatcaQr(b64){
  try{
    const bin=atob(String(b64).trim()); const u=Uint8Array.from(bin,c=>c.charCodeAt(0)); const out={}; let i=0;
    while(i+2<=u.length){
      const tag=u[i], len=u[i+1]; i+=2; if(i+len>u.length) break;
      if(tag>=1&&tag<=5) out[tag]=new TextDecoder("utf-8").decode(u.slice(i,i+len));
      i+=len;
    }
    if(!out[1]&&!out[2]) return null;
    const total=parseFloat(out[4]), vat=parseFloat(out[5]);
    return {supplier:out[1]||"",vatNo:latin(out[2]||"").replace(/\D/g,""),date:(out[3]||"").slice(0,10),total:isFinite(total)?total:null,vat:isFinite(vat)?vat:null};
  }catch(e){return null;}
}

/* ---------- files ---------- */
function blobToDataUrl(blob){return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=()=>rej(r.error);r.readAsDataURL(blob);});}
async function dataUrlToBlob(u){const r=await fetch(u);return await r.blob();}
function sniffExt(u8){
  if(u8[0]===0x25&&u8[1]===0x50&&u8[2]===0x44&&u8[3]===0x46) return "pdf";
  if(u8[0]===0xFF&&u8[1]===0xD8) return "jpg";
  if(u8[0]===0x89&&u8[1]===0x50&&u8[2]===0x4E&&u8[3]===0x47) return "png";
  if(u8[0]===0x52&&u8[1]===0x49&&u8[2]===0x46&&u8[3]===0x46&&u8[8]===0x57&&u8[9]===0x45) return "webp";
  return "jpg";
}
function saveBlob(filename,blob){
  const a=document.createElement("a"); const url=URL.createObjectURL(blob); a.href=url; a.download=filename; document.body.append(a); a.click();
  setTimeout(()=>{a.remove();URL.revokeObjectURL(url);},4000);
}
/* Share through the phone's share sheet (WhatsApp, email...) when possible, otherwise download. */
async function shareFile(filename,blob,title){
  try{
    const f=new File([blob],filename,{type:blob.type||"application/json"});
    if(navigator.canShare&&navigator.canShare({files:[f]})){await navigator.share({files:[f],title:title||filename});return "shared";}
  }catch(e){ if(e&&e.name==="AbortError") return "cancelled"; }
  saveBlob(filename,blob); return "saved";
}

/* ---------- CSV / ZIP / XLSX (store-only zip, no libraries) ---------- */
function csvFor(head,rows){const q=v=>'"'+String(v??"").replace(/"/g,'""')+'"';return "﻿"+[head,...rows].map(r=>r.map(q).join(",")).join("\r\n");}
const CRC_T=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();
function crc32(u8){let c=0xFFFFFFFF;for(let i=0;i<u8.length;i++)c=CRC_T[(c^u8[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0;}
function buildZip(files){ // files:[{name,data:Uint8Array}]
  const enc=new TextEncoder(),parts=[],cd=[];let off=0;
  const d=new Date(),dt=((d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1))&0xFFFF,dd=(((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate())&0xFFFF;
  for(const f of files){
    const nm=enc.encode(f.name),crc=crc32(f.data),sz=f.data.length;
    const lh=new DataView(new ArrayBuffer(30));
    lh.setUint32(0,0x04034b50,true);lh.setUint16(4,20,true);lh.setUint16(6,0x0800,true);lh.setUint16(8,0,true);lh.setUint16(10,dt,true);lh.setUint16(12,dd,true);
    lh.setUint32(14,crc,true);lh.setUint32(18,sz,true);lh.setUint32(22,sz,true);lh.setUint16(26,nm.length,true);lh.setUint16(28,0,true);
    parts.push(new Uint8Array(lh.buffer),nm,f.data);
    const ch=new DataView(new ArrayBuffer(46));
    ch.setUint32(0,0x02014b50,true);ch.setUint16(4,20,true);ch.setUint16(6,20,true);ch.setUint16(8,0x0800,true);ch.setUint16(10,0,true);ch.setUint16(12,dt,true);ch.setUint16(14,dd,true);
    ch.setUint32(16,crc,true);ch.setUint32(20,sz,true);ch.setUint32(24,sz,true);ch.setUint16(28,nm.length,true);ch.setUint32(42,off,true);
    cd.push(new Uint8Array(ch.buffer),nm);
    off+=30+nm.length+sz;
  }
  const cdSize=cd.reduce((s,x)=>s+x.length,0);
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);end.setUint32(12,cdSize,true);end.setUint32(16,off,true);
  return new Blob([...parts,...cd,new Uint8Array(end.buffer)],{type:"application/zip"});
}
const xmlEsc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,"");
const colL=i=>{let s="";i++;while(i>0){const m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26);}return s;};
function buildXlsx(head,rows,numCols,sheetName){
  const enc=new TextEncoder();
  const cell=(v,r,c,st)=>{const ref=colL(c)+r;if(v===""||v==null)return "";
    if(numCols.has(c)&&r>1&&isFinite(+v))return `<c r="${ref}" s="2"><v>${+v}</v></c>`;
    return `<c r="${ref}"${st?` s="${st}"`:""} t="inlineStr"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;};
  let sd=`<row r="1">${head.map((v,c)=>cell(v,1,c,1)).join("")}</row>`;
  rows.forEach((row,i)=>{sd+=`<row r="${i+2}">${row.map((v,c)=>cell(v,i+2,c,0)).join("")}</row>`;});
  const widths=head.map((hd,c)=>Math.min(48,Math.max(10,String(hd).length+2,...rows.slice(0,200).map(r=>String(r[c]??"").length+2))));
  const sheet=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${sd}</sheetData><autoFilter ref="A1:${colL(head.length-1)}${rows.length+1}"/></worksheet>`;
  const styles=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0B7A85"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const sn=xmlEsc(sheetName||"Sheet1");
  const F=[["[Content_Types].xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ["_rels/.rels",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${sn}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml",styles],["xl/worksheets/sheet1.xml",sheet]];
  return buildZip(F.map(([name,x])=>({name,data:enc.encode(x)}))).slice(0,undefined,"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}

/* ---------- icons ---------- */
const IC={
scan:'<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="12" r="3.2"/>',
mine:'<path d="M7 4h10a1 1 0 0 1 1 1v15l-3-2-3 2-3-2-3 2V5a1 1 0 0 1 1-1z"/><path d="M9 9h6M9 13h4"/>',
appr:'<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.3 2.4 2.4 4.6-5"/>',
rec:'<rect x="3.5" y="4.5" width="17" height="4" rx="1"/><path d="M5 8.5V18a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 18V8.5M10 12.5h4"/>',
month:'<rect x="4" y="5.5" width="16" height="14" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
dash:'<rect x="4" y="4" width="7" height="8" rx="1.5"/><rect x="13" y="4" width="7" height="5" rx="1.5"/><rect x="13" y="11" width="7" height="9" rx="1.5"/><rect x="4" y="14" width="7" height="6" rx="1.5"/>',
bal:'<rect x="3.5" y="6.5" width="17" height="12" rx="2"/><path d="M3.5 10.5h17M16 14.5h1.5"/>',
setup:'<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2.2M12 18.3v2.2M20.5 12h-2.2M5.7 12H3.5M18 6l-1.6 1.6M7.6 16.4 6 18M18 18l-1.6-1.6M7.6 7.6 6 6"/>',
trash:'<path d="M4.5 7h15M9.5 7V5h5v2M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4L17.5 7M10 11v6M14 11v6"/>',
act:'<path d="M3.5 12h4l2.5-6.5 4 13 2.5-6.5h4"/>',
team:'<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 5.8a3 3 0 0 1 0 5.4M17.5 14a5 5 0 0 1 3 5"/>',
eled:'<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 5.8a3 3 0 0 1 0 5.4M17.5 14a5 5 0 0 1 3 5"/>',
lock:'<rect x="5.5" y="10.5" width="13" height="9" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
search:'<circle cx="11" cy="11" r="6"/><path d="m20 20-4.2-4.2"/>',
sun:'<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
moon:'<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
x:'<path d="m6 6 12 12M18 6 6 18"/>',
up:'<path d="m7 14 5-5 5 5"/>',down:'<path d="m7 10 5 5 5-5"/>',
file:'<path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/><path d="M14 3.5V8h4"/>',
send:'<path d="M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5 21 3z"/>',
inbox:'<path d="M4 13.5 6.5 5h11L20 13.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-5.5z"/><path d="M4 13.5h4.5l1 2.5h5l1-2.5H20"/>',
fleet:'<path d="M4 16v-3.5l2-5A2 2 0 0 1 7.900 6h8.200A2 2 0 0 1 18 7.500l2 5V16a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="M4.500 12h15M7 17v2M17 17v2M7.500 14.500h.01M16.500 14.500h.01"/>',
att:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
alert:'<path d="M12 4 3 19.5h18L12 4z"/><path d="M12 10v4.5M12 17.2v.1"/>'};
function ic(n,sz){const s=document.createElement("span");s.style.display="inline-flex";s.innerHTML=`<svg width="${sz||18}" height="${sz||18}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${IC[n]||""}</svg>`;return s;}

if(typeof module!=="undefined") module.exports={money,r2,latin,norm,validVat,parseZatcaQr,csvFor,buildZip,crc32,sniffExt};
