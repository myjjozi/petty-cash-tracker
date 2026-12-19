/* Petty Cash Tracker – receipt reading: image/PDF prep, Saudi e-invoice QR, free in-browser OCR.
   Libraries load from a CDN only when the first receipt is scanned. If they cannot load, the form still
   works by typing. Nothing is uploaded: images are read on this device. MIT licensed. */
"use strict";

const CDN={
  tess:"https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js",
  jsqr:"https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js",
  pdf:"https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs",
  pdfWorker:"https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs"
};
const _loaded={};
function loadScript(src){
  return _loaded[src]||(_loaded[src]=new Promise((res,rej)=>{const s=document.createElement("script");s.src=src;s.onload=res;s.onerror=()=>{delete _loaded[src];rej(new Error("Could not load "+src));};document.head.append(s);}));
}

/* ---------- images ---------- */
async function shrinkImage(file,max){
  max=max||1600; if(!file.type.startsWith("image/")) return file;
  try{
    const b=await createImageBitmap(file,{imageOrientation:"from-image"});
    const sc=Math.min(1,max/Math.max(b.width,b.height)); const c=document.createElement("canvas"); c.width=Math.round(b.width*sc); c.height=Math.round(b.height*sc);
    c.getContext("2d").drawImage(b,0,0,c.width,c.height);
    return await new Promise(r=>c.toBlob(x=>r(x||file),"image/jpeg",0.82));
  }catch(e){return file;}
}
async function pdfFirstPage(blob){
  const lib=await import(CDN.pdf); lib.GlobalWorkerOptions.workerSrc=CDN.pdfWorker;
  const pdf=await lib.getDocument({data:new Uint8Array(await blob.arrayBuffer())}).promise;
  const pg=await pdf.getPage(1); const v0=pg.getViewport({scale:1}); const vp=pg.getViewport({scale:Math.min(3,1800/Math.max(v0.width,v0.height))});
  const cv=document.createElement("canvas"); cv.width=Math.round(vp.width); cv.height=Math.round(vp.height);
  const cx=cv.getContext("2d"); cx.fillStyle="#fff"; cx.fillRect(0,0,cv.width,cv.height);
  await pg.render({canvasContext:cx,viewport:vp}).promise;
  return await new Promise(r=>cv.toBlob(r,"image/jpeg",0.88));
}
/* Digital PDFs (from an ERP or e-invoicing system) carry real text: read it directly, it is exact. */
function itemsToText(items){
  const rows=[]; (items||[]).forEach(it=>{ if(!it.str||!it.str.trim()) return; const y=Math.round(it.transform[5]),x=it.transform[4]; let r=rows.find(r=>Math.abs(r.y-y)<=3); if(!r){r={y,its:[]};rows.push(r);} r.its.push({x,s:it.str}); });
  rows.sort((a,b)=>b.y-a.y); return rows.map(r=>r.its.sort((a,b)=>a.x-b.x).map(i=>i.s).join(" ")).join("\n").normalize("NFKC");
}
async function pdfText(blob){
  try{
    const lib=await import(CDN.pdf); lib.GlobalWorkerOptions.workerSrc=CDN.pdfWorker;
    const pdf=await lib.getDocument({data:new Uint8Array(await blob.arrayBuffer())}).promise; let out="";
    for(let n=1;n<=Math.min(pdf.numPages,2);n++){ const pg=await pdf.getPage(n); out+=itemsToText((await pg.getTextContent()).items)+"\n"; }
    return out;
  }catch(e){return "";}
}
async function blobToCanvas(blob,max){
  const b=await createImageBitmap(blob,{imageOrientation:"from-image"}); const sc=Math.min(1,max/Math.max(b.width,b.height));
  const c=document.createElement("canvas"); c.width=Math.round(b.width*sc); c.height=Math.round(b.height*sc); c.getContext("2d").drawImage(b,0,0,c.width,c.height); return c;
}

/* ---------- QR (ZATCA simplified invoice) ---------- */
async function readQr(blob){
  try{
    await loadScript(CDN.jsqr);
    const tries=[[1800,null],[1100,null],[1800,"bottom"],[1800,"top"]];
    for(const [max,part] of tries){
      const c=await blobToCanvas(blob,max); const w=c.width,hh=c.height; const cx=c.getContext("2d");
      let x=0,y=0,ww=w,h2=hh; if(part==="bottom"){y=Math.floor(hh*.45);h2=hh-y;} if(part==="top"){h2=Math.floor(hh*.55);}
      const d=cx.getImageData(x,y,ww,h2); const r=jsQR(d.data,d.width,d.height,{inversionAttempts:"attemptBoth"});
      if(r&&r.data){const p=parseZatcaQr(r.data); if(p) return p;}
    }
  }catch(e){}
  return null;
}

/* ---------- OCR (Tesseract.js, English + Arabic) ---------- */
async function preprocess(blob){
  const c=await blobToCanvas(blob,2200); const cx=c.getContext("2d"); const d=cx.getImageData(0,0,c.width,c.height); const px=d.data;
  let lo=255,hi=0; const g=new Uint8Array(c.width*c.height);
  for(let i=0,j=0;i<px.length;i+=4,j++){const v=(px[i]*.299+px[i+1]*.587+px[i+2]*.114)|0;g[j]=v;if(v<lo)lo=v;if(v>hi)hi=v;}
  const span=Math.max(40,hi-lo);
  for(let i=0,j=0;i<px.length;i+=4,j++){const v=Math.max(0,Math.min(255,((g[j]-lo)*255/span)|0));px[i]=px[i+1]=px[i+2]=v;}
  cx.putImageData(d,0,0); return c;
}
async function runOcr(blob,onProgress){
  await loadScript(CDN.tess);
  const cv=await preprocess(blob);
  const r=await Tesseract.recognize(cv,"eng+ara",{logger:m=>{if(onProgress&&m&&typeof m.progress==="number")onProgress(m.status,m.progress);}});
  return (r&&r.data&&r.data.text)||"";
}

/* ---------- text -> fields ---------- */
function normAmount(tok){
  let t=String(tok).replace(/[٫]/g,".").replace(/[٬]/g,",");
  if(/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(t)) return parseFloat(t.replace(/,/g,""));
  if(/^\d+,\d{2}$/.test(t)) return parseFloat(t.replace(",","."));
  t=t.replace(/,/g,""); const v=parseFloat(t); return isFinite(v)?v:null;
}
function amountsIn(line){
  let t=latin(line).replace(/\b3\d{13}3\b/g," ").replace(/\d+(?:[.,]\d+)?\s*%/g," ").replace(/%\s*\d+(?:[.,]\d+)?/g," ");
  t=t.replace(/(?<!\d)\d{7,}(?!\d)/g," ");
  const toks=t.match(/\d[\d,٬]*(?:[.٫]\d{1,2})?/g)||[]; const dec=[],int=[];
  for(const tk of toks){const v=normAmount(tk); if(v==null||v<=0||v>1e7) continue; (/[.٫]/.test(tk)||/^\d+,\d{2}$/.test(tk)?dec:int).push(v);}
  return dec.length?dec:int.filter(v=>v<1e6);
}
function parseDateText(line){
  const t=latin(line); const now=new Date().getFullYear()+1; let m;
  const ok=(y,mo,d)=>y>=2015&&y<=now&&mo>=1&&mo<=12&&d>=1&&d<=31;
  const iso=(y,mo,d)=>y+"-"+String(mo).padStart(2,"0")+"-"+String(d).padStart(2,"0");
  if((m=t.match(/(?<!\d)(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/))&&ok(+m[1],+m[2],+m[3])) return iso(+m[1],+m[2],+m[3]);
  if((m=t.match(/(?<!\d)(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})(?!\d)/))&&ok(+m[3],+m[2],+m[1])) return iso(+m[3],+m[2],+m[1]);
  if((m=t.match(/(?<!\d)(\d{1,2})[-/.](\d{1,2})[-/.](\d{2})(?!\d)/))&&ok(2000+ +m[3],+m[2],+m[1])) return iso(2000+ +m[3],+m[2],+m[1]);
  return "";
}
const SUGGEST=[
  ["fuel",/fuel|petrol|diesel|gasoline|gas station|\bpump\b|وقود|بنزين|ديزل|محطة/i],
  ["food",/restaurant|cafe|caf[eé]|coffee|bakery|supermarket|grocer|مطعم|مقهى|بقالة|مخبز|كافيه|سوبر ?ماركت/i],
  ["repairs",/garage|workshop|spare ?parts|auto ?parts|tyres?|tires?|ورشة|قطع غيار|اطارات|إطارات|ميكانيك/i],
  ["tools",/hardware|tools|electrical|plumbing|paint|building material|عدد|أدوات|ادوات|كهرب|سباك|دهان|مواد بناء|مستلزمات/i],
  ["office",/stationery|office|printing|مكتبة|قرطاسية|طباعة/i],
  ["transport",/taxi|uber|careem|transport|shipping|courier|logistic|نقل|شحن|توصيل/i],
  ["fees",/ministry|municipal|traffic|fees|وزارة|بلدية|مرور|رسوم|أبشر|ابشر/i]
];
function suggestCategory(text){
  for(const [id,re] of SUGGEST){ if(re.test(text)){ const c=(typeof cats==="function"?cats():[]).find(x=>x.id===id); if(c) return c.id; } }
  return "";
}
/* A plausible business name: real words, mostly letters, not logo noise like "+ wp we ee em - a". */
const SUP_SKIP=/customer|buyer|client|bill(?:ed)? to|sold to|ship to|deliver(?:y|ed)? to|المشتري|العميل|السيد|invoice|receipt|tax|vat|date|time|cashier|simplified|total|phone|tel\b|fax|www|http|@|p\.?o\.? ?box|address|street|فاتورة|ضريبي|ضريبة|إيصال|ايصال|مبسطة|التاريخ|رقم|الهاتف|جوال|العنوان|ص\.ب|الرياض|جدة|الدمام/i;
const SUP_CO=/\b(company|co\.?|est\.?|establishment|trading|contracting|contractors?|ltd\.?|llc|l\.l\.c|corp(?:oration)?|group|factory|industr(?:y|ies)|enterprises?|services|supplies|stores?|market|pharmacy|station|petrol|fuel|workshop|center|centre)\b|مؤسسة|شركة|مصنع|مجموعة|للتجارة|للمقاولات|مكتب|مطعم|بقالة|صيدلية|محطة|ورشة|مركز|سوق|أسواق|اسواق/i;
function supplierScore(l){
  l=l.trim(); if(l.length<4||l.length>80||SUP_SKIP.test(l)) return 0;
  const compact=l.replace(/\s/g,""); const letters=(compact.match(/[A-Za-z\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/g)||[]).length;
  if(letters<4||letters/compact.length<0.7) return 0;
  const words=l.split(/\s+/).map(w=>w.replace(/[^A-Za-z\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/g,"")).filter(Boolean);
  const real=words.filter(w=>w.length>=3); if(!real.length||!words.some(w=>w.length>=4)) return 0;
  if(real.length/words.length<0.6) return 0;
  return 1+(SUP_CO.test(l)?2:0)+(words.length>=2?0.5:0);
}
function pickSupplier(lines){
  for(let i=0;i<Math.min(lines.length,40);i++){ /* labelled: "Seller: ACME", or the line after "Seller" / البائع */
    const m=lines[i].match(/^(?:seller|supplier|vendor|sold by|merchant|company name|اسم البائع|اسم المورد|اسم المنشأة|البائع|المورد|المنشأة)\s*(?:name)?\s*[:\-]?\s*(.*)$/i);
    if(m){ const c=(m[1]||"").trim()||(lines[i+1]||"").trim(); if(supplierScore(c)>0) return c.slice(0,70); }
  }
  const top=lines.slice(0,14).map(l=>({l,sc:supplierScore(l)})).filter(x=>x.sc>0);
  if(!top.length) return "";
  const best=top.reduce((a,b)=>b.sc>a.sc?b:a); /* company words win; ties go to the earliest line */
  return best.l.slice(0,70);
}
function parseReceipt(raw,qr,opts){
  const rate=(opts&&opts.vatRate)??0.15;
  const text=latin(raw||"").replace(/\r/g,""); const lines=text.split("\n").map(s=>s.replace(/[ \t]+/g," ").trim()).filter(Boolean);
  const out={supplier:"",vatNo:"",invoiceNo:"",date:"",total:null,vat:null,categoryId:"",from:{}};
  if(qr){ out.supplier=qr.supplier||""; out.vatNo=qr.vatNo||""; out.date=qr.date||""; out.total=qr.total; out.vat=qr.vat; for(const k of ["supplier","vatNo","date","total","vat"]) if(out[k]!==""&&out[k]!=null) out.from[k]="qr"; }
  const set=(k,v)=>{ if((out[k]===""||out[k]==null)&&v!==""&&v!=null){out[k]=v;out.from[k]="ocr";} };
  /* VAT no. */
  const vm=text.match(/(?<!\d)3\d{13}3(?!\d)/); if(vm) set("vatNo",vm[0]);
  /* date */
  const dateKw=/date|تاريخ/i; let d="";
  for(const l of lines){ if(dateKw.test(l)){d=parseDateText(l);if(d)break;} }
  if(!d) for(const l of lines){ d=parseDateText(l); if(d) break; }
  set("date",d);
  /* invoice no. */
  let inv="";
  for(const l of lines){
    let m=l.match(/(?:invoice|inv|receipt|bill|voucher|order|ref)\s*(?:no|number|num|#)?\s*\.?\s*[:#.\-]*\s*([A-Z0-9][A-Z0-9\-\/]{2,25})/i);
    if(m&&/\d/.test(m[1])&&!/^20\d{2}$/.test(m[1])&&!/^3\d{13}3$/.test(latin(m[1]))){inv=m[1];break;}
    m=l.match(/رقم\s*(?:الفاتورة|السند|الايصال|الإيصال)\s*[:#.\-]*\s*([A-Za-z0-9][A-Za-z0-9\-\/]*)/);
    if(m&&/\d/.test(m[1])){inv=latin(m[1]);break;}
  }
  set("invoiceNo",inv);
  /* total */
  const NOT_TOT=/sub ?total|before|excl|taxable|net of|قبل|الفرعي|غير شامل|الخاضع/i;
  const STRONG=/grand total|total (?:amount )?(?:due|incl|with|payable)|amount (?:due|payable|paid)|net (?:amount|total|payable)|الإجمالي شامل|الاجمالي شامل|المبلغ المستحق|إجمالي المبلغ|اجمالي المبلغ|الصافي|المطلوب/i;
  const pick=(re,ex)=>{const found=[];lines.forEach((l,i)=>{if(re.test(l)&&!(ex&&ex.test(l))){let a=amountsIn(l);if(!a.length&&lines[i+1])a=amountsIn(lines[i+1]);if(a.length)found.push(a[a.length-1]);}});return found;};
  let tot=pick(STRONG,NOT_TOT);
  if(!tot.length) tot=pick(/\btotal\b|\bamount\b|الإجمالي|الاجمالي|المجموع|المبلغ/i,/sub ?total|before|excl|taxable|vat|tax\b|قبل|الفرعي|الضريبة|الخاضع|items?|qty|quantity/i);
  if(tot.length) set("total",Math.max(...tot));
  /* VAT amount */
  const vatLines=[];
  lines.forEach((l,i)=>{ if(/\bvat\b|value added|ضريبة|الضريبة/i.test(l)&&!/\bno\b|number|\breg|رقم|الرقم|incl|شامل|excl|before|قبل|taxable|الخاضع|sub ?total/i.test(l)){let a=amountsIn(l);if(!a.length&&lines[i+1])a=amountsIn(lines[i+1]);if(a.length)vatLines.push(a[a.length-1]);} });
  if(vatLines.length){ const T=out.total; let v=vatLines[0]; if(T){const exp=T*rate/(1+rate);v=vatLines.filter(x=>x<T).sort((a,b)=>Math.abs(a-exp)-Math.abs(b-exp))[0];} if(v!=null) set("vat",v); }
  if(out.vat==null&&out.total!=null){ out.vat=validVat(out.vatNo)?r2(out.total*rate/(1+rate)):0; out.from.vat="calc"; }
  /* supplier */
  set("supplier",pickSupplier(lines));
  out.categoryId=suggestCategory(text+" "+(out.supplier||""));
  return out;
}

/* Full pipeline: returns {fields, usedQr, usedOcr, text, error, image} */
async function scanReceipt(file,opts){
  opts=opts||{}; const res={fields:null,usedQr:false,usedOcr:false,text:"",error:"",image:null};
  const prog=opts.onProgress||(()=>{});
  let img=file;
  try{
    if(file.type==="application/pdf"){prog("Opening PDF…",0);img=await pdfFirstPage(file);}
    else img=await shrinkImage(file);
  }catch(e){res.error="Could not open the file for reading ("+(e.message||e)+"). Please type the details.";return res;}
  res.image=img;
  prog("Looking for the invoice QR code…",0.05);
  const qr=await readQr(img); res.usedQr=!!qr;
  const complete=qr&&qr.supplier&&qr.vatNo&&qr.date&&qr.total!=null;
  let text="";
  if(file.type==="application/pdf"&&opts.ocr!=="force"){ const pt=await pdfText(file); if(pt.replace(/\s/g,"").length>=80){ text=pt; res.usedText=true; } }
  if(!res.usedText&&(opts.ocr==="force"||(opts.ocr!=="never"&&!complete))){
    try{ prog("Reading text (first time downloads the reader)…",0.1); text=await runOcr(img,(s,p)=>prog(s,0.1+p*0.85)); res.usedOcr=true; }
    catch(e){ res.error=qr?"":"The text reader could not load – check the internet connection, or type the details."; }
  }
  res.text=text; res.fields=parseReceipt(text,qr,{vatRate:S.cfg?.vatRate});
  return res;
}

if(typeof module!=="undefined") module.exports={pickSupplier,itemsToText,parseReceipt,amountsIn,parseDateText,normAmount};
