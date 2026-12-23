/* Viagens · dados: coleções locais, login, sincronização com o Supabase e arquivos.
   Tudo é gravado primeiro no aparelho (funciona sem internet) e enviado quando houver conexão. */
(function(){
"use strict";
const V = window.V;
const {store,newId} = V;
const CFG = window.VIAGENS_CONFIG || {};
const API = (CFG.supabaseUrl || "").replace(/\/+$/, "");
const KEY = CFG.supabaseKey || "";
const HAS_SYNC = !!(API && KEY);
const BUCKET = "trips";

/* ============ Coleções ============
   Os objetos locais usam os mesmos nomes de coluna do banco. "cols" = o que o aparelho envia.
   Para uma fase nova: acrescente a coleção aqui e a tabela no supabase.sql. */
const BASE = ["id","criado_em","excluido","extra"];
const COLS = {
  viagens:   {table:"trips_viagens", cols:[...BASE,"dono","nome","destino","cidades","paises","data_ida","data_volta","viajantes","pessoas","moeda","moedas","orcamento","fuso","lat","lng","capa","notas","arquivada"]},
  membros:   {table:"trips_membros", cols:["id","criado_em","excluido","viagem_id","email","papel"]},
  atividades:{table:"trips_atividades", cols:[...BASE,"viagem_id","data","ordem","hora_ini","hora_fim","duracao_min","fuso","nome","descricao","categoria","endereco","lat","lng","custo","moeda","notas","links","concluida","reserva_id"]},
  reservas:  {table:"trips_reservas", cols:[...BASE,"viagem_id","tipo","nome","endereco","lat","lng","contato","data_ini","hora_ini","data_fim","hora_fim","fuso","valor","moeda","forma_pagamento","status","codigo","link","notas"]},
  despesas:  {table:"trips_despesas", cols:[...BASE,"viagem_id","data","descricao","categoria","valor","moeda","cotacao","valor_principal","realizada","paga","meio","pagou","divisao","atividade_id","reserva_id","notas"]},
  locais:    {table:"trips_locais", cols:[...BASE,"viagem_id","nome","categoria","endereco","lat","lng","notas","link"]},
  documentos:{table:"trips_documentos", cols:[...BASE,"viagem_id","dono","nome","categoria","pessoa","numero","validade","link","notas","importante","arquivo","arquivo_nome","arquivo_tipo","arquivo_tam","atividade_id","reserva_id","despesa_id"]},
  checklist: {table:"trips_checklist", cols:[...BASE,"viagem_id","nome","lista","qtd","feito","item_id","ordem","notas"]},
  categorias:{table:"trips_categorias", cols:[...BASE,"nome","icone","ordem"]},
  itens:     {table:"trips_itens", cols:[...BASE,"nome","categorias","notas"]}
};
const CATALOGO = ["categorias","itens"]; // itens pré-cadastrados: comuns a quem tem acesso ao app, não pertencem a uma viagem
const CK = Object.keys(COLS);
const FILHAS = CK.filter(c => c!=="viagens" && !CATALOGO.includes(c));
const DATE_COLS = new Set(["data","data_ida","data_volta","data_ini","data_fim","validade"]);
function toRow(c,d){
  const r = {};
  for(const k of COLS[c].cols){
    let v = d[k];
    if(v===undefined) continue;
    if(v==="" && (DATE_COLS.has(k) || k==="lat" || k==="lng" || k==="custo" || k==="valor" || k==="orcamento" || k==="duracao_min" || k==="arquivo_tam" || k.endsWith("_id") && k!=="viagem_id")) v = null;
    r[k] = v;
  }
  if(c!=="membros" && !r.extra) r.extra = {};
  return r;
}

/* ============ Estado ============ */
const S = V.S = {
  data:{}, dirty:{},
  lastPull: store.get("lastPull",{}),
  session: store.get("session",null),
  nome: store.get("nome",""),
  equipe: store.get("equipe",null), membro: store.get("membro",true),
  online: null, syncing: false,
  pendentes: store.get("arquivosPendentes",[]) // arquivos esperando envio: [{path,tipo}]
};
for(const c of CK){ S.data[c] = new Map(store.get(c,[]).map(d=>[d.id,d])); S.dirty[c] = new Set(store.get("dirty:"+c,[])); }
let saveT=null;
function saveLocal(now){
  clearTimeout(saveT);
  const go = () => { for(const c of CK){ store.set(c,[...S.data[c].values()]); store.set("dirty:"+c,[...S.dirty[c]]); } store.set("lastPull",S.lastPull); store.set("arquivosPendentes",S.pendentes); };
  if(now) go(); else saveT = setTimeout(go, 50);
}
window.addEventListener("pagehide", () => saveLocal(true));
const dirtyCount = () => CK.reduce((s,c)=>s+S.dirty[c].size,0) + S.pendentes.length;

/* ---- Eventos simples ---- */
const handlers = {};
V.on = (ev,fn) => { (handlers[ev]=handlers[ev]||[]).push(fn); };
V.emit = (ev,arg) => (handlers[ev]||[]).forEach(fn => { try{ fn(arg); }catch(e){ console.error(e); } });

/* ============ Acesso aos dados ============ */
const eu = () => (S.session && S.session.user && S.session.user.email || "").toLowerCase();
const vivo = d => d && !d.excluido;
const db = V.db = {
  get: (c,id) => { const d=S.data[c].get(id); return vivo(d) ? d : null; },
  all: c => [...S.data[c].values()].filter(vivo),
  doTrip: (c,vid) => [...S.data[c].values()].filter(d => vivo(d) && d.viagem_id===vid),
  put(c, doc, silencioso){
    doc = Object.assign({}, doc);
    if(!doc.id) doc.id = newId();
    const old = S.data[c].get(doc.id);
    if(!old){ if(!doc.criado_em) doc.criado_em = new Date().toISOString(); if(!doc.criado_por) doc.criado_por = eu(); }
    doc._t = Date.now();
    S.data[c].set(doc.id, doc); S.dirty[c].add(doc.id);
    saveLocal();
    if(!silencioso){ V.emit("change",{c,id:doc.id}); agendarSync(); }
    return doc;
  },
  remove(c,id,silencioso){ const d=S.data[c].get(id); if(!d) return; db.put(c, Object.assign({},d,{excluido:true}), silencioso); },
  pending: (c,id) => S.dirty[c].has(id),
  eu, eh: email => (email||"").toLowerCase()===eu()
};

/* ---- Viagem: permissões ---- */
db.papel = v => {
  if(!v) return null;
  if(!HAS_SYNC || !S.session) return "dono";
  if((v.dono||"").toLowerCase()===eu() || !v.dono) return "dono";
  if((S.equipe||[]).some(f => f.email===eu())) return "editar"; // viagens são comuns a quem tem acesso ao app
  const m = db.doTrip("membros",v.id).find(x => (x.email||"").toLowerCase()===eu());
  return m ? m.papel : "editar"; // ainda sem a lista de participantes: o banco é quem decide
};
db.podeEditar = v => { const p=db.papel(v); return p==="dono" || p==="editar"; };

/* ============ Supabase (REST direto, sem biblioteca) ============ */
function setSession(j){
  S.session = {access_token:j.access_token, refresh_token:j.refresh_token, expires_at: j.expires_at || Math.floor(Date.now()/1000)+(j.expires_in||3600), user:{id:j.user&&j.user.id, email:j.user&&j.user.email}};
  store.set("session",S.session);
}
function endSession(msg){ S.session=null; store.del("session"); V.emit("logout",msg); }
async function passwordLogin(email,senha){
  const r = await fetch(API+"/auth/v1/token?grant_type=password",{method:"POST",headers:{apikey:KEY,"Content-Type":"application/json"},body:JSON.stringify({email,password:senha})});
  if(r.ok){ setSession(await r.json()); return {ok:true}; }
  return {ok:false, status:r.status};
}
async function silentLogin(){
  const c = store.get("cred",null); if(!c) return false;
  try{ const r = await passwordLogin(c.e,c.s); if(r.ok) return true; if(r.status===400) store.del("cred"); }catch(e){}
  return false;
}
async function signup(email,senha){
  const rs = await fetch(API+"/auth/v1/signup",{method:"POST",headers:{apikey:KEY,"Content-Type":"application/json"},body:JSON.stringify({email,password:senha})});
  let j={}; try{ j=await rs.json(); }catch(x){}
  return {ok:rs.ok, status:rs.status, j};
}
let refreshing=null;
function refreshToken(){ if(!refreshing) refreshing = doRefresh().finally(()=>{ refreshing=null; }); return refreshing; }
async function doRefresh(){
  const r = await fetch(API+"/auth/v1/token?grant_type=refresh_token",{method:"POST",headers:{apikey:KEY,"Content-Type":"application/json"},body:JSON.stringify({refresh_token:S.session.refresh_token})});
  if(r.ok){ setSession(await r.json()); return true; }
  if(r.status===400 || r.status===401 || r.status===403){
    if(await silentLogin()) return true;
    endSession("Sua sessão expirou. Entre de novo; seus dados continuam guardados neste aparelho.");
    throw {code:"auth"};
  }
  throw {code:"http", status:r.status};
}
async function api(path,opts,retry){
  opts = opts || {}; if(retry===undefined) retry = true;
  if(!S.session) throw {code:"auth"};
  if(Date.now()/1000 > S.session.expires_at-60) await refreshToken();
  const headers = Object.assign({apikey:KEY, Authorization:"Bearer "+S.session.access_token}, opts.raw ? {} : {"Content-Type":"application/json"}, opts.headers||{});
  const r = await fetch(API+path, Object.assign({}, opts, {headers}));
  if(r.status===401 && retry){ await refreshToken(); return api(path,opts,false); }
  if(!r.ok){ let msg=""; try{ msg=await r.text(); }catch(e){} throw {code:"http", status:r.status, msg}; }
  return r;
}
const getJSON = async p => (await api(p)).json();

/* ============ Sincronização ============ */
let syncT=null;
function agendarSync(){ clearTimeout(syncT); syncT = setTimeout(sync, 700); }
const PUSH_ORDEM = ["viagens","membros","atividades","reservas","despesas","locais","documentos","categorias","itens","checklist"];

async function enviar(c, docs){
  const C = COLS[c];
  try{
    const rows = docs.map(d=>toRow(c,d));
    const chaves = [...new Set(rows.flatMap(r=>Object.keys(r)))]; // todas as linhas com as mesmas colunas (as que faltam recebem o padrão do banco)
    await api("/rest/v1/"+C.table+"?on_conflict=id&columns="+chaves.join(","),{method:"POST",headers:{Prefer:"resolution=merge-duplicates,return=minimal,missing=default"},body:JSON.stringify(rows)});
    return [];
  }catch(e){
    if(!(e && e.code==="http" && e.status>=400 && e.status<500 && e.status!==401)) throw e;
    if(docs.length===1) return docs; // recusado (sem permissão ou dado inválido)
    const ruins = [];
    for(const d of docs){ ruins.push(...await enviar(c,[d])); }
    return ruins;
  }
}
async function recarregarRegistro(c,id){
  try{ const rows = await getJSON("/rest/v1/"+COLS[c].table+"?select=*&id=eq."+encodeURIComponent(id));
    if(rows[0]) S.data[c].set(id, rows[0]); else S.data[c].delete(id);
  }catch(e){}
}
async function puxarTudoDe(ids){
  if(!ids.length) return;
  for(let i=0;i<ids.length;i+=40){
    const lista = ids.slice(i,i+40).map(x=>'"'+x.replace(/"/g,"")+'"').join(",");
    for(const c of [...FILHAS,"viagens"]){ // a viagem por último: se a conexão cair no meio, ela continua "nova" e tudo é buscado de novo
      const rows = await getJSON("/rest/v1/"+COLS[c].table+"?select=*&"+(c==="viagens"?"id":"viagem_id")+"=in.("+encodeURIComponent(lista)+")&limit=10000");
      rows.forEach(r => { if(!S.dirty[c].has(r.id)) S.data[c].set(r.id, r); });
    }
  }
}
async function sync(){
  if(!HAS_SYNC || !S.session || S.syncing){ V.emit("sync"); return; }
  S.syncing = true; V.emit("sync");
  let mudou = false, recusados = 0;
  try{
    // 0) quem tem acesso ao app
    const eraMembro = S.membro;
    try{
      S.equipe = await getJSON("/rest/v1/trips_equipe?select=email,admin&order=email");
      S.membro = S.equipe.some(f => f.email===eu());
    }catch(e){ if(e && e.code==="http" && e.status===404) throw e; S.equipe = []; S.membro = false; }
    store.set("equipe",S.equipe); store.set("membro",S.membro);
    // acabou de entrar na equipe: busca desde o início o que é comum a todos e não pertence a uma viagem
    if(S.membro && !eraMembro) for(const c of ["documentos",...CATALOGO]) delete S.lastPull[c];

    // 1) envia o que foi feito neste aparelho
    for(const c of PUSH_ORDEM){
      const ids = [...S.dirty[c]];
      for(let i=0;i<ids.length;i+=200){
        const chunk = ids.slice(i,i+200).map(id => S.data[c].get(id)).filter(Boolean);
        const marks = new Map(chunk.map(d => [d.id, d._t]));
        if(!chunk.length){ ids.slice(i,i+200).forEach(id=>S.dirty[c].delete(id)); continue; }
        const ruins = await enviar(c, chunk);
        const ruinsIds = new Set(ruins.map(d=>d.id));
        for(const d of chunk){ const cur=S.data[c].get(d.id); if(!cur || cur._t===marks.get(d.id)) S.dirty[c].delete(d.id); }
        for(const id of ruinsIds){ recusados++; S.dirty[c].delete(id); await recarregarRegistro(c,id); mudou = true; }
        saveLocal();
      }
    }
    await enviarArquivos();

    // 2) quais viagens este e-mail enxerga (detecta compartilhamentos novos e removidos)
    const visiveis = new Set((await getJSON("/rest/v1/trips_viagens?select=id&limit=10000")).map(r=>r.id));
    const novas = [...visiveis].filter(id => !S.data.viagens.has(id));
    for(const [id] of S.data.viagens){
      if(!visiveis.has(id) && !S.dirty.viagens.has(id)){
        S.data.viagens.delete(id);
        for(const c of FILHAS) for(const [cid,d] of S.data[c]) if(d.viagem_id===id && !S.dirty[c].has(cid)) S.data[c].delete(cid);
        mudou = true;
      }
    }

    // saiu da equipe: os documentos sem viagem das outras pessoas saem deste aparelho
    if(!S.membro) for(const [id,d] of S.data.documentos) if(!d.viagem_id && d.dono && d.dono!=="local" && d.dono.toLowerCase()!==eu() && !S.dirty.documentos.has(id)){ S.data.documentos.delete(id); mudou = true; }

    // 3) viagens que este aparelho ainda não tem: traz tudo delas, mesmo o que é antigo
    if(novas.length){ await puxarTudoDe(novas); mudou = true; }

    // 4) recebe o que os outros aparelhos gravaram (com 5 min de folga)
    for(const c of CK){
      const C = COLS[c];
      const last = S.lastPull[c];
      let desde = last ? new Date(Date.parse(last)-5*60*1000).toISOString() : "1970-01-01T00:00:00Z";
      for(let guard=0; guard<50; guard++){
        const rows = await getJSON("/rest/v1/"+C.table+"?select=*&atualizado_em=gt."+encodeURIComponent(desde)+"&order=atualizado_em.asc&limit=1000");
        for(const row of rows){ if(!S.dirty[c].has(row.id)){ S.data[c].set(row.id, row); mudou = true; } }
        if(rows.length){ desde = rows[rows.length-1].atualizado_em; if(!S.lastPull[c] || Date.parse(desde)>Date.parse(S.lastPull[c])) S.lastPull[c] = desde; }
        if(rows.length<1000) break;
      }
    }
    saveLocal(true);
    S.online = true;
    V.emit("status", "");
    if(recusados) V.toast("Algumas alterações foram recusadas pelo banco (sem permissão) e foram desfeitas.");
    guardarImportantes();
  }catch(e){
    S.online = false;
    if(e && e.code==="http"){
      if(e.status===401 || e.status===403) V.emit("status","O banco recusou o acesso. Confira se as regras do banco foram criadas (arquivo supabase.sql).");
      else if(e.status===404) V.emit("status","Tabelas das Viagens não encontradas no banco. Rode o arquivo supabase.sql no Supabase.");
      else V.emit("status","Erro ao sincronizar ("+e.status+"). Tudo continua guardado neste aparelho.");
    } else if(e && e.code!=="auth") V.emit("status","");
  }finally{
    S.syncing = false; V.emit("sync"); if(mudou) V.emit("change",{remote:true});
  }
}
setInterval(() => { if(!document.hidden) sync(); }, 45000);
window.addEventListener("online", sync);
document.addEventListener("visibilitychange", () => { if(!document.hidden) sync(); });

/* ============ Arquivos (Supabase Storage + cópia no aparelho) ============ */
const FCACHE = "viagens-arquivos";
const chaveArq = path => new Request(location.origin + "/__arquivos__/" + path);
const limparNome = n => (n||"arquivo").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^A-Za-z0-9._-]+/g,"-").replace(/-+/g,"-").slice(-80) || "arquivo";
const files = V.files = {
  caminho(doc, nome){
    const raiz = doc.viagem_id ? doc.viagem_id : "u-" + ((S.session && S.session.user && S.session.user.id) || "local");
    return raiz + "/" + doc.id + "/" + Date.now().toString(36) + "-" + limparNome(nome);
  },
  async guardar(path, blob){
    try{ const c = await caches.open(FCACHE); await c.put(chaveArq(path), new Response(blob,{headers:{"Content-Type":blob.type||"application/octet-stream"}})); return true; }catch(e){ return false; }
  },
  async local(path){ try{ const c=await caches.open(FCACHE); const r=await c.match(chaveArq(path)); return r ? await r.blob() : null; }catch(e){ return null; } },
  async temLocal(path){ try{ const c=await caches.open(FCACHE); return !!(await c.match(chaveArq(path))); }catch(e){ return false; } },
  async salvar(path, file){
    await files.guardar(path, file);
    S.pendentes.push({path, tipo:file.type||"application/octet-stream"}); saveLocal(true);
    agendarSync();
  },
  async abrir(path){
    let b = await files.local(path);
    if(b) return b;
    if(!HAS_SYNC || !S.session) return null;
    const r = await api("/storage/v1/object/authenticated/"+BUCKET+"/"+path.split("/").map(encodeURIComponent).join("/"),{raw:true});
    b = await r.blob(); await files.guardar(path, b); return b;
  },
  async apagar(path){
    try{ const c=await caches.open(FCACHE); await c.delete(chaveArq(path)); }catch(e){}
    S.pendentes = S.pendentes.filter(p=>p.path!==path); saveLocal(true);
    if(HAS_SYNC && S.session){ try{ await api("/storage/v1/object/"+BUCKET,{method:"DELETE",body:JSON.stringify({prefixes:[path]})}); }catch(e){} }
  },
  pendente: path => S.pendentes.some(p=>p.path===path)
};
async function enviarArquivos(){
  for(const p of S.pendentes.slice()){
    const b = await files.local(p.path);
    if(b){
      try{
        await api("/storage/v1/object/"+BUCKET+"/"+p.path.split("/").map(encodeURIComponent).join("/"),{method:"POST",raw:true,headers:{"Content-Type":p.tipo,"x-upsert":"true","cache-control":"3600"},body:b});
      }catch(e){
        if(e && e.code==="http" && e.status>=400 && e.status<500 && e.status!==401){ V.toast("Um arquivo foi recusado pelo servidor ("+e.status+")."); }
        else throw e;
      }
    }
    S.pendentes = S.pendentes.filter(x=>x.path!==p.path); saveLocal(true);
  }
}
let guardando=false;
async function guardarImportantes(){
  if(guardando) return; guardando=true;
  try{ for(const d of db.all("documentos")) if(d.importante && d.arquivo && !(await files.temLocal(d.arquivo))){ try{ await files.abrir(d.arquivo); }catch(e){} } }
  finally{ guardando=false; }
}

/* ============ Cotações de câmbio ============ */
// Frankfurter (dados do Banco Central Europeu, sem chave). Guarda as cotações para usar sem internet.
const fx = V.fx = {
  cache: store.get("cotacoes",{}),
  async taxa(de, para){
    if(!de || !para || de===para) return 1;
    const k = de+">"+para, c = fx.cache[k];
    if(c && Date.now()-c.t < 6*3600*1000) return c.v;
    try{
      const r = await fetch("https://api.frankfurter.dev/v1/latest?base="+encodeURIComponent(de)+"&symbols="+encodeURIComponent(para));
      if(!r.ok) throw 0; const j = await r.json(); const v = j && j.rates && j.rates[para];
      if(!v) throw 0;
      fx.cache[k] = {v, t:Date.now(), data:j.date}; store.set("cotacoes",fx.cache); return v;
    }catch(e){ return c ? c.v : null; }
  },
  ultima(de,para){ if(de===para) return {v:1}; return fx.cache[de+">"+para] || null; }
};

/* ============ Exportar e importar viagem ============ */
db.exportar = vid => {
  const v = S.data.viagens.get(vid); if(!v) return null;
  const out = {formato:"viagens-app", versao:1, exportado_em:new Date().toISOString(), viagem:v};
  for(const c of FILHAS) if(c!=="membros") out[c] = db.doTrip(c,vid);
  return out;
};
db.importar = (j, opts) => {
  if(!j || j.formato!=="viagens-app" || !j.viagem) throw new Error("Arquivo não é uma viagem exportada por este app.");
  opts = opts||{};
  const mapa = {}; const nid = old => old ? (mapa[old] = mapa[old] || newId()) : old;
  const shift = s => (s && opts.dias) ? V.addDays(s, opts.dias) : s;
  const v = Object.assign({}, j.viagem, {id:nid(j.viagem.id), dono:eu()||"local", nome:opts.nome||j.viagem.nome, data_ida:shift(j.viagem.data_ida), data_volta:shift(j.viagem.data_volta), arquivada:false, criado_em:null, criado_por:null});
  delete v.atualizado_em; delete v._t;
  db.put("viagens", v, true);
  const strip = d => { const o=Object.assign({},d); delete o.atualizado_em; delete o._t; delete o.criado_em; delete o.criado_por; delete o.atualizado_por; return o; };
  (j.atividades||[]).forEach(a => db.put("atividades", Object.assign(strip(a),{id:nid(a.id), viagem_id:v.id, data:shift(a.data), concluida:false, reserva_id:a.reserva_id?nid(a.reserva_id):null}), true));
  (j.reservas||[]).forEach(r => db.put("reservas", Object.assign(strip(r),{id:nid(r.id), viagem_id:v.id, data_ini:shift(r.data_ini), data_fim:shift(r.data_fim)}), true));
  (j.locais||[]).forEach(l => db.put("locais", Object.assign(strip(l),{id:nid(l.id), viagem_id:v.id}), true));
  (j.checklist||[]).forEach(i => db.put("checklist", Object.assign(strip(i),{id:nid(i.id), viagem_id:v.id, feito:false}), true));
  if(opts.despesas!==false) (j.despesas||[]).forEach(d => db.put("despesas", Object.assign(strip(d),{id: d.reserva_id ? "r-"+nid(d.reserva_id) : d.atividade_id ? "a-"+nid(d.atividade_id) : nid(d.id), viagem_id:v.id, data:shift(d.data), atividade_id:d.atividade_id?nid(d.atividade_id):null, reserva_id:d.reserva_id?nid(d.reserva_id):null}), true));
  if(opts.documentos) (j.documentos||[]).forEach(d => db.put("documentos", Object.assign(strip(d),{id:nid(d.id), viagem_id:v.id, dono:eu()||"local", arquivo:"", arquivo_nome:"", arquivo_tam:null, reserva_id:d.reserva_id?nid(d.reserva_id):null, atividade_id:d.atividade_id?nid(d.atividade_id):null}), true));
  V.emit("change",{}); agendarSync();
  return v;
};

Object.assign(V, {API,KEY,HAS_SYNC,COLS,api,sync,agendarSync,passwordLogin,silentLogin,signup,endSession,setSession,dirtyCount,saveLocal});
V.limparTudo = () => {
  CK.forEach(c=>{ store.del(c); store.del("dirty:"+c); S.data[c]=new Map(); S.dirty[c]=new Set(); });
  ["lastPull","cred","equipe","membro","arquivosPendentes"].forEach(store.del);
  S.lastPull={}; S.equipe=null; S.membro=true; S.pendentes=[];
  caches.delete(FCACHE).catch(()=>{});
};
})();
