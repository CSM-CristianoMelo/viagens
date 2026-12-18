/* Viagens · utilidades comuns (datas, moedas, fusos, DOM). Sem dependências. */
(function(){
"use strict";
const V = window.V = window.V || {};

const $ = id => document.getElementById(id);
const $$ = (sel,root) => [...(root||document).querySelectorAll(sel)];
const pad = n => String(n).padStart(2,"0");
const ymd = d => d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const today = () => ymd(new Date());
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2,9);
const esc = s => String(s==null?"":s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function el(tag,cls,txt){ const e=document.createElement(tag); if(cls) e.className=cls; if(txt!=null) e.textContent=txt; return e; }
function h(html){ const t=document.createElement("template"); t.innerHTML=html.trim(); return t.content.childElementCount===1 ? t.content.firstElementChild : t.content; }
const store = {
  get(k,d){ try{ const v = localStorage.getItem("trips:"+k); return v ? JSON.parse(v) : d; }catch(e){ return d; } },
  set(k,v){ try{ localStorage.setItem("trips:"+k, JSON.stringify(v)); }catch(e){ V.toast && V.toast("Memória do aparelho cheia"); } },
  del(k){ try{ localStorage.removeItem("trips:"+k); }catch(e){} }
};

/* ---- Datas ---- */
const parseD = s => { const [y,m,d]=s.split("-").map(Number); return new Date(y,m-1,d); };
const addDays = (s,k) => ymd(new Date(parseD(s).getFullYear(), parseD(s).getMonth(), parseD(s).getDate()+k));
const diffDays = (a,b) => { const [y1,m1,d1]=a.split("-").map(Number), [y2,m2,d2]=b.split("-").map(Number); return Math.round((Date.UTC(y2,m2-1,d2)-Date.UTC(y1,m1-1,d1))/86400000); };
const dataBR = s => { if(!s) return ""; const [y,m,d]=s.split("-"); return d+"/"+m+"/"+y; };
function dataCurta(s,opts){ if(!s) return ""; return parseD(s).toLocaleDateString("pt-BR",Object.assign({day:"2-digit",month:"short"},opts||{})).replace(/\./g,""); }
function diaSemana(s,longo){ const t=parseD(s).toLocaleDateString("pt-BR",{weekday:longo?"long":"short"}).replace(".","").replace("-feira",""); return t.charAt(0).toUpperCase()+t.slice(1); }
function dataLonga(s){ const t=parseD(s).toLocaleDateString("pt-BR",{weekday:"long",day:"2-digit",month:"long"}); return t.charAt(0).toUpperCase()+t.slice(1); }
function periodo(a,b){
  if(!a) return "Datas a definir";
  if(!b || a===b) return dataCurta(a,{year:"numeric"});
  const ya=a.slice(0,4), yb=b.slice(0,4);
  return dataCurta(a, ya===yb?{}:{year:"numeric"})+" – "+dataCurta(b,{year:"numeric"});
}
const diasEntre = (a,b) => { const out=[]; if(!a||!b||b<a) return out; let d=a; for(let i=0;i<400 && d<=b;i++){ out.push(d); d=addDays(d,1); } return out; };
const hm2min = t => { if(!t || !/^\d{1,2}:\d{2}$/.test(t)) return null; const [hh,mm]=t.split(":").map(Number); return hh*60+mm; };
const min2hm = m => pad(Math.floor(((m%1440)+1440)%1440/60))+":"+pad(((m%60)+60)%60);
function durTxt(min){ if(min==null || isNaN(min)) return ""; min=Math.round(min); if(min<60) return min+" min"; const hh=Math.floor(min/60), mm=min%60; return hh+" h"+(mm?" "+pad(mm):""); }

/* ---- Fusos horários ---- */
const TZ_LOCAL = (()=>{ try{ return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; }catch(e){ return "UTC"; } })();
let TZ_LIST = null;
function fusos(){ if(TZ_LIST) return TZ_LIST; try{ TZ_LIST = Intl.supportedValuesOf("timeZone"); }catch(e){ TZ_LIST = ["America/Sao_Paulo","America/New_York","Europe/Lisbon","Europe/London","Europe/Paris","Europe/Madrid","Europe/Rome","Asia/Tokyo","UTC"]; } return TZ_LIST; }
function tzOk(tz){ if(!tz) return false; try{ new Intl.DateTimeFormat("en-US",{timeZone:tz}); return true; }catch(e){ return false; } }
// Diferença (min) entre o horário de tz e UTC no instante "ms".
function tzOffset(tz, ms){
  if(!tzOk(tz)) tz = TZ_LOCAL;
  const f = new Intl.DateTimeFormat("en-US",{timeZone:tz,hourCycle:"h23",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"});
  const p = {}; f.formatToParts(new Date(ms)).forEach(x => p[x.type]=x.value);
  const asUTC = Date.UTC(+p.year, +p.month-1, +p.day, +p.hour%24, +p.minute, +p.second);
  return Math.round((asUTC - Math.floor(ms/1000)*1000)/60000);
}
// Data "AAAA-MM-DD" + hora "HH:MM" no fuso tz → instante (ms UTC)
function zonedMs(date, time, tz){
  if(!date) return null;
  const [y,m,d] = date.split("-").map(Number); const mins = hm2min(time||"00:00") || 0;
  const guess = Date.UTC(y,m-1,d,0,mins);
  let off = tzOffset(tz, guess); let ms = guess - off*60000;
  const off2 = tzOffset(tz, ms); if(off2!==off) ms = guess - off2*60000;
  return ms;
}
function agoraEm(tz){ const ms=Date.now(); const o=tzOffset(tz,ms); const d=new Date(ms+o*60000); return {data:d.toISOString().slice(0,10), hora:d.toISOString().slice(11,16), offset:o}; }
function offTxt(min){ const s=min<0?"−":"+"; min=Math.abs(min); return "UTC"+s+Math.floor(min/60)+(min%60?":"+pad(min%60):""); }
function tzNome(tz){ if(!tz) return ""; const c=tz.split("/").pop().replace(/_/g," "); return c; }

/* ---- Dinheiro ---- */
const MOEDAS = [["BRL","Real","R$"],["USD","Dólar americano","US$"],["EUR","Euro","€"],["GBP","Libra","£"],["ARS","Peso argentino","$"],["CLP","Peso chileno","$"],["UYU","Peso uruguaio","$"],["MXN","Peso mexicano","$"],["COP","Peso colombiano","$"],["PEN","Sol peruano","S/"],["CAD","Dólar canadense","C$"],["AUD","Dólar australiano","A$"],["NZD","Dólar neozelandês","NZ$"],["CHF","Franco suíço","CHF"],["JPY","Iene","¥"],["CNY","Yuan","¥"],["KRW","Won","₩"],["THB","Baht","฿"],["SGD","Dólar de Singapura","S$"],["HKD","Dólar de Hong Kong","HK$"],["INR","Rúpia indiana","₹"],["ZAR","Rand","R"],["TRY","Lira turca","₺"],["AED","Dirham","AED"],["SEK","Coroa sueca","kr"],["NOK","Coroa norueguesa","kr"],["DKK","Coroa dinamarquesa","kr"],["CZK","Coroa tcheca","Kč"],["HUF","Florim","Ft"],["PLN","Zloty","zł"],["ILS","Shekel","₪"],["EGP","Libra egípcia","E£"],["MAD","Dirham marroquino","MAD"]];
const MOEDA_MAP = Object.fromEntries(MOEDAS.map(m=>[m[0],m]));
function money(v, moeda, opts){
  opts = opts||{};
  if(v==null || v==="" || isNaN(v)) v = 0;
  const code = moeda || "BRL";
  try{ return new Intl.NumberFormat("pt-BR",{style:"currency",currency:code,maximumFractionDigits: opts.dec===0?0:(code==="JPY"||code==="KRW"||code==="CLP"?0:2), minimumFractionDigits: opts.dec===0?0:undefined}).format(v); }
  catch(e){ return code+" "+Number(v).toFixed(2); }
}
const numBR = (v,dec) => Number(v||0).toLocaleString("pt-BR",{minimumFractionDigits:dec||0,maximumFractionDigits:dec==null?2:dec});
function parseNum(s){ if(typeof s==="number") return s; if(s==null) return null; s=String(s).trim().replace(/\s/g,""); if(!s) return null;
  if(s.includes(",")) s = s.replace(/\./g,"").replace(",","."); const n=Number(s); return isNaN(n)?null:n; }
const r2 = v => Math.round((Number(v)||0)*100)/100;

/* ---- Geografia ---- */
function distKm(a,b){ if(!a||!b||a.lat==null||b.lat==null) return null; const R=6371, rad=x=>x*Math.PI/180; const dLat=rad(b.lat-a.lat), dLng=rad(b.lng-a.lng);
  const s=Math.sin(dLat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLng/2)**2; return 2*R*Math.asin(Math.sqrt(s)); }
function deslocamento(a,b){ const d=distKm(a,b); if(d==null) return null; const via=d*1.3; return {km:via, pe:via/4.8*60, carro: via<2 ? via/18*60+3 : via/35*60+5}; }
const kmTxt = km => km<1 ? Math.round(km*1000/10)*10+" m" : numBR(km, km<10?1:0)+" km";
const temCoord = o => o && o.lat!=null && o.lng!=null && !isNaN(o.lat) && !isNaN(o.lng);
// Tenta achar coordenadas num texto (link do Google Maps, "lat, lng"…)
function coordDeTexto(s){ if(!s) return null; s=String(s);
  let m = s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || s.match(/[?&](?:q|ll|query)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/) || s.match(/^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/);
  if(!m) return null; const lat=+m[1], lng=+m[2]; if(Math.abs(lat)>90||Math.abs(lng)>180) return null; return {lat,lng}; }
function linksNavegacao(o){
  const q = temCoord(o) ? o.lat+","+o.lng : encodeURIComponent(o.endereco||o.nome||"");
  return {
    google: "https://www.google.com/maps/dir/?api=1&destination="+q,
    waze: temCoord(o) ? "https://waze.com/ul?ll="+o.lat+","+o.lng+"&navigate=yes" : "https://waze.com/ul?q="+q,
    apple: "https://maps.apple.com/?daddr="+q
  };
}

/* ---- Outros ---- */
function debounce(fn,ms){ let t; return function(){ const a=arguments; clearTimeout(t); t=setTimeout(()=>fn.apply(this,a),ms); }; }
const plural = (n,s,p) => n+" "+(n===1?s:(p||s+"s"));
const normTxt = s => String(s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
function baixar(nome, conteudo, tipo){ const b = conteudo instanceof Blob ? conteudo : new Blob([conteudo],{type:tipo||"application/octet-stream"}); const a=document.createElement("a"); a.href=URL.createObjectURL(b); a.download=nome; document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },1500); }
const tamTxt = b => b==null ? "" : b<1024 ? b+" B" : b<1048576 ? Math.round(b/1024)+" KB" : numBR(b/1048576,1)+" MB";
const urlOk = s => /^https?:\/\/\S+$/i.test(String(s||"").trim());

Object.assign(V, {$,$$,el,h,esc,pad,ymd,today,newId,store,parseD,addDays,diffDays,dataBR,dataCurta,diaSemana,dataLonga,periodo,diasEntre,hm2min,min2hm,durTxt,
  TZ_LOCAL,fusos,tzOk,tzOffset,zonedMs,agoraEm,offTxt,tzNome,MOEDAS,MOEDA_MAP,money,numBR,parseNum,r2,distKm,deslocamento,kmTxt,temCoord,coordDeTexto,linksNavegacao,
  debounce,plural,normTxt,baixar,tamTxt,urlOk});
})();
