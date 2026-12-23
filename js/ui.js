/* Viagens · interface comum: navegação entre módulos, janelas, formulários, login, tema e atualização. */
(function(){
"use strict";
const V = window.V;
const {$,$$,el,h,esc,store,S,db} = V;

/* ============ Avisos ============ */
let toastT;
V.toast = msg => { const t=$("toast"); t.textContent=msg; t.hidden=false; clearTimeout(toastT); toastT=setTimeout(()=>t.hidden=true,2800); };
V.banner = msg => { const b=$("banner"); b.textContent=msg||""; b.hidden=!msg; };
V.on("status", V.banner);
// Botão que pede um segundo toque para confirmar (exclusões)
V.armar = (b,label,armedLabel,fn) => {
  let armed=false,t;
  b.onclick = e => {
    e && e.stopPropagation();
    if(!armed){ armed=true; b.classList.add("armed"); b.textContent=armedLabel; t=setTimeout(()=>{armed=false;b.classList.remove("armed");b.textContent=label;},3500); return; }
    clearTimeout(t); armed=false; b.classList.remove("armed"); b.textContent=label; fn();
  };
  return b;
};
V.btn = (txt,cls,fn) => { const b=el("button","btn "+(cls||""),txt); b.type="button"; if(fn) b.onclick=fn; return b; };

/* ============ Janelas (pilha) ============ */
const pilha = [];
V.sheet = (titulo, corpo, opts) => {
  opts = opts||{};
  const w = el("div","sheet"); w.setAttribute("role","dialog"); w.setAttribute("aria-modal","true"); w.setAttribute("aria-label",titulo);
  const p = el("div","panel"+(opts.largo?" largo":""));
  const hd = el("div","head"); const ht = el("h2",null,titulo); const x = el("button","x","✕"); x.type="button"; x.setAttribute("aria-label","Fechar");
  hd.append(ht,x); p.append(hd);
  const body = el("div","sbody"); if(corpo) body.append(corpo); p.append(body); w.append(p);
  document.body.append(w); document.body.classList.add("modal");
  const api = {
    el:w, body, titulo:ht,
    close(){ if(!w.isConnected) return; w.remove(); const i=pilha.indexOf(api); if(i>=0) pilha.splice(i,1); if(!pilha.length){ document.body.classList.remove("modal"); if(pendente){ pendente=false; setTimeout(render,0); } } opts.onClose && opts.onClose(); }
  };
  x.onclick = () => api.close();
  w.addEventListener("click", e => { if(e.target===w) api.close(); });
  pilha.push(api);
  setTimeout(()=>{ const f = p.querySelector("[autofocus]"); if(f && matchMedia("(min-width:700px)").matches) f.focus(); },50);
  return api;
};
document.addEventListener("keydown", e => { if(e.key==="Escape" && pilha.length) pilha[pilha.length-1].close(); });
V.fecharJanelas = () => { while(pilha.length) pilha[pilha.length-1].close(); };
V.escolher = (titulo, opcoes) => new Promise(res => { // lista simples de opções
  const box = el("div","escolhas");
  let s; opcoes.forEach(o => { const b=el("button","escolha"); b.type="button"; b.innerHTML=o.html||esc(o.label); b.onclick=()=>{ res(o.value); s.close(); }; /* responde antes de fechar: fechar sem escolha responde "nada" */ box.append(b); });
  s = V.sheet(titulo, box, {onClose:()=>res(undefined)});
});

/* ============ Formulários ============ */
// Campos: {k,label,type,opts,ph,help,half,show:(vals)=>bool,attrs}. Tipos: text, textarea, number, money, int, date, time, select, chips, multichips, check, tags, links, place, tz, moeda, custom
V.form = (campos, valores, onChange) => {
  const f = el("form","form"); f.noValidate = true; f.autocomplete = "off";
  const vals = Object.assign({}, valores||{});
  const reg = {}; const linhas = [];
  const disparar = k => { linhas.forEach(l => { if(l.show) l.wrap.hidden = !l.show(api.read(true)); }); onChange && onChange(k, api); };
  function campo(c){
    const wrap = el("div","field"+(c.cls?" "+c.cls:"")); const id = "f"+Math.random().toString(36).slice(2,8);
    if(c.label && c.type!=="check"){ const l=el("label",null,c.label); l.htmlFor=id; if(["chips","multichips","tags","links","place"].includes(c.type)) l.className="lbl"; wrap.append(l); }
    let get, set;
    const input = (type) => { const i=el("input"); i.id=id; i.type=type; if(c.ph) i.placeholder=c.ph; Object.assign(i, c.attrs||{}); i.addEventListener("input",()=>disparar(c.k)); i.addEventListener("change",()=>disparar(c.k)); return i; };
    switch(c.type){
      case "textarea": { const t=el("textarea"); t.id=id; if(c.ph) t.placeholder=c.ph; t.addEventListener("input",()=>disparar(c.k)); wrap.append(t); get=()=>t.value.trim(); set=v=>t.value=v||""; break; }
      case "number": case "int": case "money": {
        const i = input("text"); i.inputMode = c.type==="int" ? "numeric" : "decimal"; wrap.append(i);
        get = () => { const n=V.parseNum(i.value); return n==null ? null : (c.type==="int" ? Math.round(n) : n); };
        set = v => i.value = (v==null||v==="") ? "" : (c.type==="money" ? V.numBR(v,2) : String(v).replace(".",",")); break; }
      case "date": { const i=input("date"); wrap.append(i); get=()=>i.value||null; set=v=>i.value=v||""; break; }
      case "time": { const i=input("time"); wrap.append(i); get=()=>i.value||""; set=v=>i.value=v||""; break; }
      case "select": case "tz": case "moeda": {
        const s=el("select"); s.id=id; s.addEventListener("change",()=>disparar(c.k));
        const opts = c.type==="tz" ? [["","(fuso deste aparelho)"]].concat(V.fusos().map(z=>[z, z.replace(/_/g," ")])) : c.type==="moeda" ? V.MOEDAS.map(m=>[m[0], m[0]+" · "+m[1]]) : (typeof c.opts==="function"?c.opts():c.opts);
        opts.forEach(([v,t]) => s.append(new Option(t,v)));
        wrap.append(s); get=()=>s.value; set=v=>{ if(v && ![...s.options].some(o=>o.value===v)) s.append(new Option(v,v)); s.value=v||(opts[0]?opts[0][0]:""); }; break; }
      case "chips": case "multichips": {
        const box=el("div","chips"); box.id=id; wrap.append(box); let cur = c.type==="multichips" ? [] : null;
        const opts = () => (typeof c.opts==="function"?c.opts():c.opts);
        const draw = () => { box.innerHTML=""; opts().forEach(([v,t]) => { const b=el("button","chip"); b.type="button"; b.innerHTML=t; const on = c.type==="multichips" ? cur.includes(v) : cur===v; b.setAttribute("aria-pressed",String(on));
          b.onclick=()=>{ if(c.type==="multichips"){ cur = cur.includes(v) ? cur.filter(x=>x!==v) : cur.concat(v); } else { cur = (c.none && cur===v) ? null : v; } draw(); disparar(c.k); }; box.append(b); }); };
        get=()=> c.type==="multichips" ? cur.slice() : cur; set=v=>{ cur = c.type==="multichips" ? (Array.isArray(v)?v.slice():[]) : (v==null||v===""?(c.def!=null?c.def:null):v); draw(); };
        wrap.redraw = draw; break; }
      case "check": {
        const l=el("label","check"); const i=el("input"); i.type="checkbox"; i.id=id; i.addEventListener("change",()=>disparar(c.k)); l.append(i, el("span",null,c.label)); wrap.append(l);
        get=()=>i.checked; set=v=>i.checked=!!v; break; }
      case "tags": {
        const box=el("div","listedit"); const row=el("div","addrow"); const i=el("input"); i.placeholder=c.ph||"Adicionar"; i.id=id; const b=V.btn("Adicionar","sm");
        let cur=[]; const draw=()=>{ box.innerHTML=""; cur.forEach((t,ix)=>{ const ch=el("span","chip"); ch.append(el("span",null,t)); const x=el("button",null,"×"); x.type="button"; x.setAttribute("aria-label","Remover "+t); x.onclick=()=>{ cur.splice(ix,1); draw(); disparar(c.k); }; ch.append(x); box.append(ch); }); };
        const add=()=>{ i.value.split(/[;,]/).map(s=>s.trim()).filter(Boolean).forEach(v=>{ if(!cur.some(x=>x.toLowerCase()===v.toLowerCase())) cur.push(c.upper?v.toUpperCase():v); }); i.value=""; draw(); disparar(c.k); };
        b.onclick=add; i.addEventListener("keydown",e=>{ if(e.key==="Enter"){ e.preventDefault(); add(); } }); i.addEventListener("blur",()=>{ if(i.value.trim()) add(); });
        if(c.datalist){ const dl=el("datalist"); dl.id=id+"dl"; c.datalist().forEach(v=>dl.append(new Option(v))); i.setAttribute("list",dl.id); wrap.append(dl); }
        row.append(i,b); wrap.append(box,row); get=()=>cur.slice(); set=v=>{ cur=Array.isArray(v)?v.slice():[]; draw(); }; break; }
      case "links": {
        const box=el("div","links-ed"); let cur=[];
        const draw=()=>{ box.innerHTML=""; cur.forEach((lk,ix)=>{ const r=el("div","linkrow"); const t=el("input"); t.placeholder="Título (ex.: Ingressos)"; t.value=lk.titulo||""; const u=el("input"); u.placeholder="https://…"; u.type="url"; u.value=lk.url||""; u.inputMode="url";
          t.oninput=()=>{ lk.titulo=t.value; }; u.oninput=()=>{ lk.url=u.value.trim(); }; const x=el("button","x sm","✕"); x.type="button"; x.setAttribute("aria-label","Remover link"); x.onclick=()=>{ cur.splice(ix,1); draw(); };
          r.append(t,u,x); box.append(r); }); };
        const add=V.btn("+ Link","sm",()=>{ cur.push({titulo:"",url:""}); draw(); const ins=box.querySelectorAll("input"); if(ins.length) ins[ins.length-2].focus(); });
        wrap.append(box,add); get=()=>cur.filter(l=>l.url).map(l=>({titulo:(l.titulo||"").trim(),url:l.url.trim()})); set=v=>{ cur=(Array.isArray(v)?v:[]).map(x=>Object.assign({},x)); draw(); }; break; }
      case "place": {
        // Endereço + coordenadas (busca no OpenStreetMap, link do Google Maps, ou minha localização)
        const row=el("div","addrow"); const i=el("input"); i.id=id; i.placeholder=c.ph||"Endereço ou nome do lugar"; const b=V.btn("Buscar","sm");
        const info=el("div","hint placeinfo"); const res=el("div","escolhas mini"); let lat=null,lng=null;
        const mostra=()=>{ info.innerHTML=""; if(lat!=null){ info.append(document.createTextNode("📍 No mapa ("+lat.toFixed(5)+", "+lng.toFixed(5)+") ")); const x=el("button","linkbtn","remover"); x.type="button"; x.onclick=()=>{ lat=lng=null; mostra(); disparar(c.k); }; info.append(x); } else info.textContent="Sem localização no mapa. Toque em Buscar, cole um link do Google Maps ou use sua localização."; };
        const buscar = async () => {
          const q=i.value.trim(); res.innerHTML="";
          const cc = V.coordDeTexto(q); if(cc){ lat=cc.lat; lng=cc.lng; mostra(); disparar(c.k); return; }
          if(!q){ return; }
          res.append(el("div","hint","Buscando…"));
          try{
            const viag = c.perto ? c.perto() : null;
            const extra = viag && V.temCoord(viag) ? "&viewbox="+(viag.lng-1)+","+(viag.lat+1)+","+(viag.lng+1)+","+(viag.lat-1) : "";
            const r = await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=pt-BR&q="+encodeURIComponent(q)+extra);
            const js = await r.json(); res.innerHTML="";
            if(!js.length){ res.append(el("div","hint","Nada encontrado. Tente com cidade ou país.")); return; }
            js.forEach(p => { const o=el("button","escolha"); o.type="button"; o.innerHTML="<b>"+esc(p.name||p.display_name.split(",")[0])+"</b><small>"+esc(p.display_name)+"</small>";
              o.onclick=()=>{ lat=+p.lat; lng=+p.lon; if(!i.value.trim() || i.value.trim()===q) i.value = c.curto ? (p.name||p.display_name.split(",")[0]) : p.display_name.split(",").slice(0,4).join(","); res.innerHTML=""; mostra(); c.onPick && c.onPick(p, api); disparar(c.k); }; res.append(o); });
          }catch(e){ res.innerHTML=""; res.append(el("div","hint","Sem internet para buscar. Você pode colar coordenadas ou um link do Google Maps.")); }
        };
        b.onclick=buscar; i.addEventListener("keydown",e=>{ if(e.key==="Enter"){ e.preventDefault(); buscar(); } });
        i.addEventListener("paste",()=>setTimeout(()=>{ const cc=V.coordDeTexto(i.value); if(cc){ lat=cc.lat; lng=cc.lng; mostra(); disparar(c.k); } },0));
        const geo=el("button","linkbtn","Usar minha localização atual"); geo.type="button";
        geo.onclick=()=>{ if(!navigator.geolocation){ V.toast("Localização indisponível"); return; } navigator.geolocation.getCurrentPosition(p=>{ lat=p.coords.latitude; lng=p.coords.longitude; mostra(); disparar(c.k); }, ()=>V.toast("Não foi possível obter a localização"), {enableHighAccuracy:true,timeout:10000}); };
        row.append(i,b); wrap.append(row,res,info,geo);
        get=()=>{ const t=i.value.trim(); return {endereco: (V.coordDeTexto(t) || /^https?:\/\//i.test(t)) ? "" : t, lat, lng}; }; set=v=>{ v=v||{}; i.value=v.endereco||""; lat=v.lat!=null?+v.lat:null; lng=v.lng!=null?+v.lng:null; mostra(); };
        break; }
      case "custom": { const n=c.build(api); wrap.append(n.el); get=n.get; set=n.set; break; }
      default: { const i=input(c.type==="email"?"email":c.type==="url"?"url":"text"); if(c.type==="url") i.inputMode="url"; if(c.autofocus) i.setAttribute("autofocus",""); if(c.big) { i.className="big-in"; } wrap.append(i); get=()=>i.value.trim(); set=v=>i.value=v==null?"":v; }
    }
    if(c.help){ wrap.append(el("div","hint",c.help)); }
    reg[c.k] = {get,set,wrap,c};
    if(c.show) linhas.push({show:c.show, wrap});
    return wrap;
  }
  campos.forEach(c => {
    if(!c) return;
    if(c.sec){ const s=el("div","fsec",c.sec); f.append(s); if(c.show) linhas.push({show:c.show,wrap:s}); return; }
    if(c.row){ const r=el("div","row2"); c.row.forEach(x=>{ if(x) r.append(campo(x)); }); f.append(r); return; }
    if(c.node){ f.append(c.node); return; }
    f.append(campo(c));
  });
  const api = {
    el:f,
    read(semValidar){ const o={}; for(const k in reg){ const v=reg[k].get(); if(reg[k].c.type==="place"){ o[reg[k].c.textKey||"endereco"]=v.endereco; o.lat=v.lat; o.lng=v.lng; } else o[k]=v; } return o; },
    set(k,v){ if(reg[k]) reg[k].set(v); },
    get(k){ return reg[k] ? reg[k].get() : undefined; },
    field(k){ return reg[k] && reg[k].wrap; },
    fill(o){ for(const k in reg){ if(reg[k].c.type==="place") reg[k].set({endereco:o[reg[k].c.textKey||"endereco"],lat:o.lat,lng:o.lng}); else reg[k].set(o[k]); } disparar(null); },
    redraw(k){ if(reg[k] && reg[k].wrap.redraw) reg[k].wrap.redraw(); }
  };
  api.fill(vals);
  return api;
};
// Janela de edição padrão: formulário + Salvar / Excluir
V.editor = (titulo, campos, valores, opts) => {
  const F = V.form(campos, valores, opts.onChange);
  const box = el("div");
  box.append(F.el);
  if(opts.extra) box.append(opts.extra(F));
  const err = el("div","err"); err.hidden=true; box.append(err);
  const acts = el("div","actions sticky");
  const ro = opts.somenteLeitura;
  if(!ro){ const sv = V.btn(opts.salvar||"Salvar","primary"); sv.type="submit"; sv.onclick=async()=>{ err.hidden=true; const v=F.read(); const msg = opts.validar && opts.validar(v); if(msg){ err.textContent=msg; err.hidden=false; return; } sv.disabled=true; try{ const ok = await opts.onSave(v, F); if(ok!==false) s.close(); } finally{ sv.disabled=false; } }; acts.append(sv); }
  (opts.botoes||[]).forEach(b => acts.append(b));
  if(opts.onDelete && !ro){ acts.append(V.armar(V.btn("Excluir","danger"),"Excluir","Confirmar exclusão",()=>{ opts.onDelete(); s.close(); })); }
  box.append(acts);
  F.el.addEventListener("submit", e => { e.preventDefault(); const sv=acts.querySelector(".primary"); sv && sv.click(); });
  if(ro) F.el.querySelectorAll("input,select,textarea,button").forEach(x=>x.disabled=true);
  const s = V.sheet(titulo, box, {largo:opts.largo});
  return {sheet:s, form:F};
};

/* ============ Módulos e navegação ============
   Cada módulo chama V.modulo({id,titulo,icone,menu,render}). Para a fase 2/3 basta criar um arquivo novo e incluir no index.html. */
const MODS = V.MODS = [];
V.modulo = m => { MODS.push(m); MODS.sort((a,b)=>(a.ordem||50)-(b.ordem||50)); };
const ICONES = {
  inicio:'<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v10h14V10"/>',
  roteiro:'<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4M16 3v4M4 10h16M8 14h4M8 17h7"/>',
  mapa:'<path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>',
  gastos:'<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>',
  reservas:'<path d="M4 7h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4z"/><path d="M14 7v12" stroke-dasharray="2 2"/>',
  docs:'<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
  viagens:'<path d="M10 15 3 13l1-2 6 1 4-6h2l-2 7 5 1 1-2h2l-1 4 1 4h-2l-1-2-5 1 2 7h-2l-4-6z" transform="scale(.9) translate(1.5 -1)"/>',
  ajustes:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  checklist:'<path d="m4 6 1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17M12 6.5h8M12 12.5h8M12 18.5h8"/>',
  itens:'<path d="M4 8h16v12H4zM9 8V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3M4 13h16"/>',
  cambio:'<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  mais:'<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  busca:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'
};
V.icone = (n,cls) => '<svg class="'+(cls||"ic")+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(ICONES[n]||ICONES.mais)+'</svg>';

let atual = null, rotaParams = "";
V.rota = () => ({id: atual, params: rotaParams});
V.ir = (id, params) => { const nh = "#/"+id+(params?"/"+params:""); if(location.hash===nh) render(); else location.hash = nh; };
function lerHash(){ const m = location.hash.replace(/^#\/?/,"").split("/"); return {id:m[0]||"inicio", params:m.slice(1).join("/")}; }
function montarMenus(){
  const nav = $("tabsIn"), side = $("sideNav");
  nav.innerHTML = ""; side.innerHTML = "";
  const principais = MODS.filter(m => m.menu==="principal");
  principais.concat([{id:"mais", titulo:"Mais", icone:"mais"}]).forEach(m => {
    const b = el("button"); b.type="button"; b.dataset.mod = m.id; b.innerHTML = V.icone(m.icone||m.id) + "<span>"+esc(m.curto||m.titulo)+"</span>";
    b.onclick = () => V.ir(m.id); nav.append(b);
  });
  MODS.filter(m => m.menu).forEach(m => {
    const b = el("button","sidebtn"); b.type="button"; b.dataset.mod = m.id; b.innerHTML = V.icone(m.icone||m.id) + "<span>"+esc(m.titulo)+"</span>";
    b.onclick = () => V.ir(m.id); side.append(b);
  });
}
V.modulo({id:"mais", titulo:"Mais", ordem:99, render(box){
  const g = el("div","tiles");
  MODS.filter(m => m.menu && m.menu!=="principal").forEach(m => { const b=el("button","tile"); b.type="button"; b.innerHTML=V.icone(m.icone||m.id)+"<b>"+esc(m.titulo)+"</b>"+(m.desc?"<small>"+esc(m.desc)+"</small>":""); b.onclick=()=>V.ir(m.id); g.append(b); });
  box.append(g);
}});
function render(){
  const r = lerHash(); atual = r.id; rotaParams = r.params;
  let m = MODS.find(x => x.id===atual); if(!m){ m = MODS.find(x=>x.id==="inicio"); atual="inicio"; }
  $$("#tabsIn button, #sideNav button").forEach(b => { const on = b.dataset.mod===atual || (b.dataset.mod==="mais" && m.menu && m.menu!=="principal") ; b.setAttribute("aria-current", on ? "page" : "false"); });
  renderTopo();
  const box = $("view"); const foco = box.contains(document.activeElement) ? document.activeElement.id : "";
  const y = box.dataset.mod===atual ? window.scrollY : 0;
  if(box._mod && box._mod!==m && box._mod.destroy) box._mod.destroy();
  box.innerHTML = ""; box.dataset.mod = atual; box._mod = m;
  const precisaViagem = m.precisaViagem && !V.trip.atual();
  if(precisaViagem){ box.append(semViagem()); }
  else { try{ m.render(box, rotaParams); }catch(e){ console.error(e); box.append(el("div","empty","Erro ao mostrar esta tela: "+e.message)); } }
  if(foco && $(foco)) $(foco).focus({preventScroll:true}); // continua digitando depois de redesenhar
  if(y) window.scrollTo(0,y);
  document.title = (m.titulo && atual!=="inicio" ? m.titulo+" · " : "") + "Viagens";
}
V.render = render;
V.renderSe = ids => { if(!pilha.length || ids===true) render(); else pendente = true; };
let pendente=false;
function semViagem(){
  const d = el("div","empty big");
  d.innerHTML = "<div class='emoji'>🧳</div><p>Nenhuma viagem ainda.</p>";
  if(V.podeCriarViagem()) d.append(V.btn("Criar minha primeira viagem","primary",()=>V.novaViagem()));
  else d.append(el("p","hint","Peça para o administrador liberar seu e-mail ou compartilhar uma viagem com você."));
  return d;
}
V.podeCriarViagem = () => !V.HAS_SYNC || !S.session || S.membro!==false;
window.addEventListener("hashchange", () => { V.fecharJanelas(); render(); window.scrollTo(0,0); });
// Mudança vinda de outro aparelho espera a pessoa terminar de digitar
const digitando = () => { const a=document.activeElement; return !!a && $("view").contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName); };
V.on("change", ev => { if(pilha.length || (ev && ev.remote && digitando())) pendente = true; else render(); });
V.on("trip", () => render());
setInterval(() => { if(pendente && !pilha.length && !digitando()){ pendente=false; render(); } }, 800);

/* ---- Topo: viagem atual ---- */
function renderTopo(){
  const v = V.trip.atual(); const b = $("tripBtn");
  b.innerHTML = v ? "<span class='tdot' style='background:"+esc(v.capa||"var(--accent)")+"'></span><span class='tname'>"+esc(v.nome||"Viagem")+"</span><span class='caret'>▾</span>" : "<span class='tname'>Viagens</span>";
}
$("tripBtn").onclick = async () => {
  const lista = V.trip.lista(false);
  const ops = lista.map(v => ({value:v.id, html:"<b>"+esc(v.nome||"Viagem")+"</b><small>"+esc((v.destino?v.destino+" · ":"")+V.periodo(v.data_ida,v.data_volta))+"</small>"}));
  if(V.podeCriarViagem()) ops.push({value:"__nova", html:"<b>+ Nova viagem</b>"});
  ops.push({value:"__todas", html:"<b>Todas as viagens e histórico</b>"});
  const r = await V.escolher("Escolher viagem", ops);
  if(r==="__nova") V.novaViagem(); else if(r==="__todas") V.ir("viagens"); else if(r){ V.trip.set(r); if(atual==="viagens" && rotaParams) V.ir("viagens", r); } // no resumo de uma viagem, mostra o da escolhida
};
$("buscaBtn").onclick = () => V.ir("busca");

/* ---- Indicador de sincronização ---- */
function renderSync(){
  const p=$("sync"), t=$("syncTxt"); p.className="pill";
  const n = V.dirtyCount();
  if(!V.HAS_SYNC){ p.classList.add("wait"); t.textContent="Só neste aparelho"; return; }
  if(S.syncing){ t.textContent = "Sincronizando…"; return; }
  if(n){ p.classList.add("wait"); t.textContent = n+" a enviar"; return; }
  if(S.online){ p.classList.add("ok"); t.textContent="Sincronizado"; return; }
  t.textContent = S.online===false ? "Sem internet" : "Iniciando…";
}
V.on("sync", renderSync);
$("sync").onclick = () => V.sync();

/* ============ Tema ============ */
V.tema = {
  get: () => store.get("tema","auto"),
  set(t){ store.set("tema",t); V.tema.aplicar(); },
  aplicar(){ const t = V.tema.get(); if(t==="auto") document.documentElement.removeAttribute("data-theme"); else document.documentElement.setAttribute("data-theme",t);
    const escuro = t==="dark" || (t==="auto" && matchMedia("(prefers-color-scheme: dark)").matches);
    const m = document.querySelector('meta[name="theme-color"]'); if(m) m.content = escuro ? "#12111a" : "#5b4bdb"; }
};
V.tema.aplicar();
matchMedia("(prefers-color-scheme: dark)").addEventListener && matchMedia("(prefers-color-scheme: dark)").addEventListener("change", V.tema.aplicar);

/* ============ Login (mesmo login dos outros apps) ============ */
let signupMode=false;
function setMode(m){
  signupMode=m;
  $("lTitle").textContent = m ? "Primeiro acesso" : "Viagens";
  $("lSub").textContent = m ? "Use o e-mail que foi liberado e crie sua senha (mínimo 6 caracteres)." : "Entre com seu e-mail e senha. É o mesmo login do Caixa da Família e das Tarefas.";
  $("lSenha2Box").hidden = !m; $("lBtn").textContent = m ? "Criar senha e entrar" : "Entrar";
  $("lMode").textContent = m ? "Já tenho senha. Entrar" : "Primeiro acesso? Criar minha senha";
  $("lSenha").autocomplete = m ? "new-password" : "current-password"; $("lErr").hidden=true;
}
$("lMode").onclick = () => setMode(!signupMode);
V.showLogin = msg => { setMode(signupMode); const le=store.get("lastEmail",""); if(le && !$("lEmail").value) $("lEmail").value=le; $("login").hidden=false; const e=$("lErr"); e.textContent=msg||""; e.hidden=!msg; };
V.on("logout", msg => V.showLogin(msg));
$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  const email=$("lEmail").value.trim(), senha=$("lSenha").value, err=$("lErr"), btn=$("lBtn");
  err.hidden=true;
  if(!email || !senha){ err.textContent="Preencha e-mail e senha."; err.hidden=false; return; }
  if(signupMode && senha!==$("lSenha2").value){ err.textContent="As duas senhas não são iguais."; err.hidden=false; return; }
  if(signupMode && senha.length<6){ err.textContent="A senha precisa ter pelo menos 6 caracteres."; err.hidden=false; return; }
  const label = btn.textContent; btn.disabled=true; btn.textContent = signupMode ? "Criando…" : "Entrando…";
  try{
    if(signupMode){
      const rs = await V.signup(email,senha); const j = rs.j;
      const m = String(j.msg||j.message||j.error_description||j.error_code||"").toLowerCase();
      if(!rs.ok){
        err.textContent = m.includes("already") ? "Esse e-mail já tem senha (do Caixa da Família ou de outro app). Toque em “Já tenho senha. Entrar”."
          : (m.includes("signup") && m.includes("disabled")) || m.includes("not allowed") ? "O cadastro está desligado no Supabase. Peça para o administrador ligar “Allow new users to sign up”."
          : m.includes("password") ? "Senha fraca. Use pelo menos 6 caracteres."
          : "Não foi possível criar a senha ("+rs.status+").";
        err.hidden=false; return;
      }
      if(!j.access_token){ err.textContent="Conta criada, mas o Supabase pediu confirmação por e-mail. Abra o e-mail de confirmação e depois entre aqui."; err.hidden=false; setMode(false); return; }
    }
    const r = await V.passwordLogin(email,senha);
    if(!r.ok){ err.textContent = r.status===400 ? "E-mail ou senha incorretos." : "Não foi possível entrar ("+r.status+")."; err.hidden=false; return; }
    if($("lKeep").checked) store.set("cred",{e:email,s:senha}); else store.del("cred");
    store.set("lastEmail",email);
    $("login").hidden=true; $("lSenha").value="";
    // O que foi criado antes do login passa a ser desta conta
    for(const v of S.data.viagens.values()) if(!v.dono || v.dono==="local"){ db.put("viagens", Object.assign({},v,{dono:db.eu()}), true); }
    for(const d of S.data.documentos.values()) if(!d.dono || d.dono==="local"){ db.put("documentos", Object.assign({},d,{dono:db.eu()}), true); }
    V.sync(); render();
  }catch(ex){ err.textContent="Sem internet. Conecte-se para entrar pela primeira vez."; err.hidden=false; }
  finally{ btn.disabled=false; btn.textContent=label; if($("login").hidden){ setMode(false); $("lSenha2").value=""; } }
});

/* ============ Atualização do app ============ */
let swReg=null, recarregando=false;
async function versaoPublicada(){
  try{ const r=await fetch("version.json?t="+Date.now(),{cache:"no-store"}); if(!r.ok) return null; const j=await r.json(); return Number(j.v)||null; }catch(e){ return null; }
}
function aplicarAtualizacao(){ if(recarregando) return; recarregando=true; if(swReg && swReg.waiting) swReg.waiting.postMessage("pular-espera"); location.reload(); }
function avisarAtualizacao(){
  if(!pilha.length && document.activeElement===document.body){ aplicarAtualizacao(); return; }
  const b=$("updBanner"); b.innerHTML=""; b.hidden=false;
  b.append(document.createTextNode("Há uma versão nova do app. "));
  b.append(V.btn("Atualizar agora","sm",aplicarAtualizacao));
}
V.verificarAtualizacao = async manual => {
  try{ if(swReg) await swReg.update(); }catch(e){}
  const v=await versaoPublicada();
  if(v==null) return manual ? "Sem internet. Tente de novo com conexão." : null;
  if(v>V.APP_VERSION){ if(manual){ try{ const ks=await caches.keys(); await Promise.all(ks.filter(k=>k.startsWith("viagens-v")).map(k=>caches.delete(k))); }catch(e){} aplicarAtualizacao(); return "Atualizando…"; } avisarAtualizacao(); return null; }
  return manual ? "Você já está na versão mais nova ("+V.APP_VERSION+")." : null;
};
V.iniciarSW = () => {
  if(!("serviceWorker" in navigator) || location.protocol==="file:") return;
  navigator.serviceWorker.register("sw.js",{updateViaCache:"none"}).then(r => { swReg=r; V.verificarAtualizacao(false); }).catch(()=>{});
  let tinhaControle = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if(tinhaControle) avisarAtualizacao(); tinhaControle=true; });
  document.addEventListener("visibilitychange", () => { if(!document.hidden) V.verificarAtualizacao(false); });
  setInterval(() => { if(!document.hidden) V.verificarAtualizacao(false); }, 30*60*1000);
};

V.iniciarUI = () => { montarMenus(); renderSync(); render(); };

/* ============ Peças visuais comuns ============ */
V.barra = (pct, cls) => { const w=el("div","meter"+(cls?" "+cls:"")); const f=el("div","fill"); f.style.width=Math.max(0,Math.min(100,pct||0))+"%"; w.append(f); return w; };
V.kpi = (rot, val, cls, sub) => { const k=el("div","kpi"); k.append(el("b",null,rot)); const s=el("span",cls||null,val); k.append(s); if(sub) k.append(el("small",null,sub)); return k; };
V.tag = (txt, cls) => el("span","tag"+(cls?" "+cls:""), txt);
V.vazio = (txt, botao) => { const d=el("div","empty"); d.append(el("p",null,txt)); if(botao) d.append(botao); return d; };
V.cabecalho = (titulo, acoes) => { const d=el("div","vhead"); d.append(el("h1",null,titulo)); const a=el("div","vacts"); (acoes||[]).forEach(x=>x && a.append(x)); d.append(a); return d; };
V.segmentos = (opcoes, atualV, onPick) => { const d=el("div","seg"); opcoes.forEach(([v,t]) => { const b=el("button",null,t); b.type="button"; b.setAttribute("aria-pressed",String(v===atualV)); b.onclick=()=>onPick(v); d.append(b); }); return d; };
// Barras horizontais simples (relatórios)
V.barras = (rows, fmt) => {
  const host = el("div","bars"); if(!rows.length){ host.append(el("div","hint","Sem dados ainda.")); return host; }
  const max = Math.max(...rows.map(r=>Math.max(r.total, r.prev||0)))||1;
  rows.forEach(r => {
    const b=el("div","bar"); const n=el("span","n"); if(r.cor){ const d=el("i","dot-i"); d.style.background=r.cor; n.append(d); } n.append(document.createTextNode(r.nome));
    const t=el("span","t num",r.label || fmt(r.total));
    const tr=el("div","track"); const f=el("div","fill"); f.style.width=Math.max(r.total?1.5:0,r.total/max*100)+"%"; f.style.background=r.cor||"var(--accent)"; tr.append(f);
    if(r.prev!=null){ const pm=el("div","prevmark"); pm.style.left=Math.min(100,r.prev/max*100)+"%"; pm.title="Previsto: "+fmt(r.prev); tr.append(pm); }
    if(r.onclick){ b.classList.add("click"); b.onclick=r.onclick; }
    b.append(n,t,tr); host.append(b);
  });
  return host;
};
// Abre um arquivo guardado (imagem/PDF dentro do app, o resto baixa)
V.abrirArquivo = async doc => {
  if(!doc.arquivo){ if(doc.link) window.open(doc.link,"_blank","noopener"); return; }
  const carregando = V.sheet(doc.nome||doc.arquivo_nome||"Arquivo", el("div","hint","Abrindo…"), {largo:true});
  try{
    const b = await V.files.abrir(doc.arquivo);
    if(!b){ carregando.body.innerHTML=""; carregando.body.append(el("div","empty","Arquivo indisponível sem internet neste aparelho.")); return; }
    const url = URL.createObjectURL(b); const tipo = b.type || doc.arquivo_tipo || "";
    carregando.body.innerHTML="";
    if(tipo.startsWith("image/")){ const i=el("img","preview"); i.src=url; i.alt=doc.nome||""; carregando.body.append(i); }
    else if(tipo==="application/pdf"){ const o=el("iframe","previewpdf"); o.src=url; o.title=doc.nome||"PDF"; carregando.body.append(o); }
    else carregando.body.append(el("p","hint","Este tipo de arquivo não tem visualização no app."));
    const acts=el("div","actions");
    const a=el("a","btn sm","Abrir em nova aba"); a.href=url; a.target="_blank"; a.rel="noopener";
    acts.append(a, V.btn("Baixar","sm",()=>V.baixar(doc.arquivo_nome||"arquivo", b)));
    carregando.body.append(acts);
  }catch(e){ carregando.body.innerHTML=""; carregando.body.append(el("div","empty","Não foi possível abrir o arquivo ("+(e.status||e.message||"erro")+").")); }
};
})();
