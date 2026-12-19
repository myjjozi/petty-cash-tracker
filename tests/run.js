/* Run: node tests/run.js  – unit tests for the pure logic (no browser needed). */
"use strict";
const assert=require("assert"); let n=0,bad=0;
const t=(name,fn)=>{try{fn();n++;console.log("ok  "+name);}catch(e){bad++;console.log("FAIL "+name+"\n    "+e.message);}};
// Browser-style globals that the scripts expect at load time
global.window=global; global.document={getElementById:()=>null,createElement:()=>({}),addEventListener(){},documentElement:{getAttribute:()=>null}};
global.localStorage={getItem:()=>null,setItem(){}}; global.matchMedia=()=>({matches:false});
const fs=require("fs"),vm=require("vm"),path=require("path");
// The app uses classic <script> files that share globals, so load them the same way.
for(const f of ["util","store","scan"]) vm.runInThisContext(fs.readFileSync(path.join(__dirname,"..","js",f+".js"),"utf8").replace(/if\(typeof module[^\n]*\n?/,""),{filename:f+".js"});
const U={parseZatcaQr,validVat,csvFor,buildZip,latin}; const SC={parseReceipt,normAmount,parseDateText}; const ST={calcBal,advSign};

/* ---- ZATCA QR (TLV, base64) ---- */
const tlv=(tag,s)=>{const b=Buffer.from(s,"utf8");return Buffer.concat([Buffer.from([tag,b.length]),b]);};
const qr=Buffer.concat([tlv(1,"شركة الوقود"),tlv(2,"300000000000003"),tlv(3,"2026-12-01T10:15:00Z"),tlv(4,"115.00"),tlv(5,"15.00")]).toString("base64");
t("parseZatcaQr reads seller, VAT no, date, total, VAT",()=>{const r=U.parseZatcaQr(qr);assert.equal(r.supplier,"شركة الوقود");assert.equal(r.vatNo,"300000000000003");assert.equal(r.date,"2026-12-01");assert.equal(r.total,115);assert.equal(r.vat,15);});
t("parseZatcaQr rejects garbage",()=>assert.equal(U.parseZatcaQr("%%%"),null));

/* ---- VAT number validation ---- */
t("validVat accepts 15 digits starting and ending with 3",()=>{assert(U.validVat("300000000000003"));});
t("validVat rejects bad numbers",()=>{assert(!U.validVat("123"));assert(!U.validVat("200000000000003"));assert(!U.validVat(""));});

/* ---- amounts & dates ---- */
t("normAmount handles Arabic digits and separators",()=>{assert.equal(SC.normAmount(U.latin("١٢٣٫٤٥")),123.45);assert.equal(SC.normAmount("1,234.50"),1234.5);});
t("parseDateText handles dd/mm/yyyy and ISO",()=>{assert.equal(SC.parseDateText("Date: 05/12/2026"),"2026-12-05");assert.equal(SC.parseDateText("2026-11-30 10:00"),"2026-11-30");});

/* ---- receipt text parsing ---- */
t("parseReceipt prefers QR values",()=>{const q=U.parseZatcaQr(qr);const r=SC.parseReceipt("junk",q,{vatRate:0.15});assert.equal(r.total,115);assert.equal(r.vat,15);assert.equal(r.vatNo,"300000000000003");});
t("parseReceipt finds total and invoice no from OCR text",()=>{const r=SC.parseReceipt("ACME FUEL STATION\nVAT No 300000000000003\nInvoice No: 1001\nDate 01/12/2026\nSubtotal 100.00\nVAT 15% 15.00\nTotal 115.00",null,{vatRate:0.15});assert.equal(r.total,115);assert.equal(r.invoiceNo,"1001");assert.equal(r.date,"2026-12-01");});

/* ---- balances ---- */
{
  t("calcBal: deposit minus approved, pending held back",()=>{
    const b=ST.calcBal([{amount:500,kind:"advance"}],[{id:1,total:115,status:"approved"},{id:2,total:50,status:"submitted"},{id:3,total:40,status:"rejected"}]);
    assert.equal(b.funded,500);assert.equal(b.spent,115);assert.equal(b.pending,50);assert.equal(b.avail,385);assert.equal(b.balance,335);assert.equal(b.reimburse,0);});
  t("calcBal: overspend means reimburse",()=>{const b=ST.calcBal([{amount:100,kind:"advance"}],[{id:1,total:130,status:"posted"}]);assert.equal(b.reimburse,30);});
}

/* ---- file builders ---- */
t("csvFor quotes commas and quotes",()=>{const s=U.csvFor(["a","b"],[["x,y",'he said "hi"']]);assert(s.includes('"x,y"'));assert(s.includes('"he said ""hi"""'));});
const zp=U.buildZip([{name:"a.txt",data:new TextEncoder().encode("hello")}]).arrayBuffer().then(ab=>{const u=Buffer.from(ab);t("buildZip produces a ZIP with the file inside",()=>{assert.equal(u.slice(0,2).toString(),"PK");assert(u.includes("a.txt"));assert(u.includes("hello"));});});
zp.then(()=>{console.log(`\n${n} passed, ${bad} failed`); process.exit(bad?1:0);});
