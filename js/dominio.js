/* Viagens · regras do negócio: categorias, viagem atual, contas do orçamento e vínculos entre registros. */
(function(){
"use strict";
const V = window.V;
const {db,S,store,today,diffDays,diasEntre,zonedMs,hm2min,r2} = V;

/* ---- Categorias ---- */
V.CAT_ATIV = {
  passeio:{nome:"Passeio",ic:"📍",cor:"#2f6fd0"}, alimentacao:{nome:"Alimentação",ic:"🍽️",cor:"#c25a12"},
  transporte:{nome:"Transporte",ic:"🚌",cor:"#0f8a9c"}, compras:{nome:"Compras",ic:"🛍️",cor:"#b8326a"},
  descanso:{nome:"Descanso",ic:"☕",cor:"#4f8a10"}, hospedagem:{nome:"Hospedagem",ic:"🏨",cor:"#8a4fc7"},
  outros:{nome:"Outros",ic:"✳️",cor:"#6b6878"}
};
V.CAT_DESP = {
  passagens:{nome:"Passagens",ic:"✈️",cor:"#2f6fd0"}, hospedagem:{nome:"Hospedagem",ic:"🏨",cor:"#8a4fc7"},
  alimentacao:{nome:"Alimentação",ic:"🍽️",cor:"#c25a12"}, transporte:{nome:"Transporte",ic:"🚕",cor:"#0f8a9c"},
  combustivel:{nome:"Combustível",ic:"⛽",cor:"#a15c00"}, pedagios:{nome:"Pedágios",ic:"🛣️",cor:"#6b5a2a"},
  passeios:{nome:"Passeios",ic:"🗺️",cor:"#0d7a5a"}, ingressos:{nome:"Ingressos",ic:"🎟️",cor:"#e31c5f"},
  compras:{nome:"Compras",ic:"🛍️",cor:"#b8326a"}, seguro:{nome:"Seguro",ic:"🛡️",cor:"#4f8a10"},
  documentacao:{nome:"Documentação",ic:"🛂",cor:"#5b4bdb"}, outros:{nome:"Outros",ic:"✳️",cor:"#6b6878"}
};
V.TIPO_RES = {
  hotel:{nome:"Hotel",ic:"🏨",grupo:"hosp",desp:"hospedagem"}, airbnb:{nome:"Airbnb",ic:"🏠",grupo:"hosp",desp:"hospedagem"},
  pousada:{nome:"Pousada",ic:"🛖",grupo:"hosp",desp:"hospedagem"}, hostel:{nome:"Hostel",ic:"🛏️",grupo:"hosp",desp:"hospedagem"},
  hospedagem:{nome:"Outra hospedagem",ic:"🏡",grupo:"hosp",desp:"hospedagem"},
  restaurante:{nome:"Restaurante",ic:"🍽️",grupo:"rest",desp:"alimentacao"}, passeio:{nome:"Passeio",ic:"🗺️",grupo:"pass",desp:"passeios"},
  atracao:{nome:"Atração / ingresso",ic:"🎟️",grupo:"pass",desp:"ingressos"},
  voo:{nome:"Voo",ic:"✈️",grupo:"transp",desp:"passagens"}, carro:{nome:"Aluguel de carro",ic:"🚗",grupo:"transp",desp:"transporte"},
  transporte:{nome:"Ônibus / trem / transfer",ic:"🚆",grupo:"transp",desp:"transporte"}, outro:{nome:"Outro",ic:"📌",grupo:"outro",desp:"outros"}
};
V.GRUPO_RES = {hosp:"Hospedagens",rest:"Restaurantes",pass:"Passeios e atrações",transp:"Transporte",outro:"Outros"};
V.STATUS_RES = {cotacao:{nome:"Cotação",cls:""},reservada:{nome:"Reservada",cls:"acc"},paga:{nome:"Paga",cls:"ok"},cancelada:{nome:"Cancelada",cls:"late"}};
V.CAT_LOCAL = {
  hospedagem:{nome:"Hospedagem",ic:"🏨",cor:"#8a4fc7"}, restaurante:{nome:"Restaurante",ic:"🍽️",cor:"#c25a12"},
  atracao:{nome:"Atração",ic:"🏛️",cor:"#2f6fd0"}, compras:{nome:"Compras",ic:"🛍️",cor:"#b8326a"},
  transporte:{nome:"Transporte",ic:"🚉",cor:"#0f8a9c"}, outro:{nome:"Ponto de interesse",ic:"⭐",cor:"#a15c00"}
};
V.CAT_DOC = {
  passaporte:{nome:"Passaporte",ic:"🛂"}, identidade:{nome:"Identidade / CNH",ic:"🪪"}, visto:{nome:"Visto / autorização",ic:"📄"},
  seguro:{nome:"Seguro viagem",ic:"🛡️"}, passagem:{nome:"Passagem",ic:"✈️"}, embarque:{nome:"Cartão de embarque",ic:"🎫"},
  reserva:{nome:"Comprovante de reserva",ic:"🧾"}, ingresso:{nome:"Ingresso",ic:"🎟️"}, vacina:{nome:"Vacina / saúde",ic:"💉"}, outro:{nome:"Outro",ic:"📎"}
};
V.MEIOS = {dinheiro:"Dinheiro",credito:"Cartão de crédito",debito:"Cartão de débito",pix:"Pix",outro:"Outro"};
V.CORES_VIAGEM = ["#5b4bdb","#2f6fd0","#0d7a5a","#c25a12","#e31c5f","#0f8a9c","#8a4fc7","#a15c00"];

/* ---- Viagem atual ---- */
const T = V.trip = {
  id(){ let id = store.get("viagemAtual",null); if(id && db.get("viagens",id)) return id; const p = T.lista()[0]; return p ? p.id : null; },
  atual(){ const id=T.id(); return id ? db.get("viagens",id) : null; },
  set(id){ store.set("viagemAtual",id); V.emit("trip",id); },
  // Ativas primeiro (a mais próxima em cima), depois arquivadas
  lista(incluiArq){
    const hj = today();
    return db.all("viagens").filter(v => incluiArq || !v.arquivada).sort((a,b) => {
      if(!!a.arquivada !== !!b.arquivada) return a.arquivada ? 1 : -1;
      const fa = (a.data_volta||a.data_ida||"9999") < hj, fb = (b.data_volta||b.data_ida||"9999") < hj;
      if(fa!==fb) return fa ? 1 : -1;
      return fa ? (b.data_ida||"").localeCompare(a.data_ida||"") : (a.data_ida||"9999").localeCompare(b.data_ida||"9999");
    });
  },
  dias: v => v && v.data_ida && v.data_volta ? diasEntre(v.data_ida, v.data_volta) : [],
  duracao: v => v && v.data_ida && v.data_volta ? diffDays(v.data_ida, v.data_volta)+1 : null,
  fuso: v => (v && V.tzOk(v.fuso)) ? v.fuso : V.TZ_LOCAL,
  situacao(v){
    if(!v || !v.data_ida) return {tipo:"sem", txt:"Datas a definir"};
    const hj = V.agoraEm(T.fuso(v)).data;
    const ida = v.data_ida, volta = v.data_volta || v.data_ida;
    if(hj < ida){ const n = diffDays(hj, ida); return {tipo:"futura", dias:n, txt: n===1 ? "Amanhã!" : "Faltam "+n+" dias"}; }
    if(hj <= volta){ const n = diffDays(ida, hj)+1, tot = diffDays(ida, volta)+1; return {tipo:"agora", dia:n, total:tot, txt:"Dia "+n+" de "+tot}; }
    return {tipo:"passada", txt:"Concluída há "+V.plural(diffDays(volta,hj),"dia")};
  },
  moedas: v => { const l=[v.moeda||"BRL"]; (v.moedas||[]).forEach(m=>{ if(m && !l.includes(m)) l.push(m); }); return l; },
  pessoas: v => (v && Array.isArray(v.pessoas) ? v.pessoas.filter(Boolean) : []),
  nomePadrao(){ return S.nome || (db.eu() ? db.eu().split("@")[0] : ""); }
};

/* ---- Atividades ---- */
V.ativ = {
  doDia: (vid, data) => db.doTrip("atividades",vid).filter(a => (a.data||"")===(data||"")).sort(V.ativ.cmp),
  cmp: (a,b) => (a.ordem||0)-(b.ordem||0) || (hm2min(a.hora_ini)??9999)-(hm2min(b.hora_ini)??9999) || (a.criado_em||"").localeCompare(b.criado_em||""),
  ini: a => hm2min(a.hora_ini),
  fim(a){ const i=hm2min(a.hora_ini), f=hm2min(a.hora_fim); if(f!=null && i!=null) return f<i ? f+1440 : f; if(i!=null && a.duracao_min) return i+Number(a.duracao_min); return f; },
  dur(a){ const i=hm2min(a.hora_ini), f=V.ativ.fim(a); if(i!=null && f!=null) return f-i; return a.duracao_min ? Number(a.duracao_min) : null; },
  quando(a, v){ if(!a.data) return null; return zonedMs(a.data, a.hora_ini||"00:00", V.tzOk(a.fuso) ? a.fuso : T.fuso(v)); },
  // Pares de atividades com horários que se sobrepõem
  conflitos(lista){
    const out = new Set(); const t = lista.filter(a => V.ativ.ini(a)!=null && V.ativ.fim(a)!=null);
    for(let i=0;i<t.length;i++) for(let j=i+1;j<t.length;j++){
      const a=t[i], b=t[j];
      if(V.ativ.ini(a) < V.ativ.fim(b) && V.ativ.ini(b) < V.ativ.fim(a)){ out.add(a.id); out.add(b.id); }
    }
    return out;
  },
  proximaOrdem(vid, data){ const l=V.ativ.doDia(vid,data); return l.length ? Math.max(...l.map(a=>a.ordem||0))+10 : 10; },
  // Posição para uma atividade com horário: entre as que têm horário, em ordem cronológica
  ordemPorHora(vid, data, hora, ignorar){
    const l = V.ativ.doDia(vid,data).filter(a=>a.id!==ignorar); const m = hm2min(hora);
    if(m==null) return l.length ? Math.max(...l.map(a=>a.ordem||0))+10 : 10;
    let antes = null, depois = null;
    for(const a of l){ const am = V.ativ.ini(a); if(am!=null && am<=m) antes=a; else if(am!=null && am>m && !depois) depois=a; }
    if(!antes && !depois) return l.length ? Math.max(...l.map(a=>a.ordem||0))+10 : 10;
    if(!antes) return (depois.ordem||0)-10;
    const idx = l.indexOf(antes); const prox = l[idx+1];
    return prox ? ((antes.ordem||0)+(prox.ordem||0))/2 : (antes.ordem||0)+10;
  }
};

/* ---- Despesas e orçamento ---- */
const vp = d => d.valor_principal!=null ? Number(d.valor_principal) : r2(Number(d.valor||0)*Number(d.cotacao||1));
V.fin = {
  vp,
  resumo(v){
    const ds = db.doTrip("despesas", v.id);
    const real = ds.filter(d=>d.realizada), prev = ds.filter(d=>!d.realizada);
    const gasto = r2(real.reduce((s,d)=>s+vp(d),0));
    const previsto = r2(prev.reduce((s,d)=>s+vp(d),0));
    const pendente = r2(ds.filter(d=>!d.paga).reduce((s,d)=>s+vp(d),0));
    const orc = Number(v.orcamento||0);
    return {ds, gasto, previsto, pendente, comprometido:r2(gasto+previsto), orcamento:orc, saldo:r2(orc-gasto), pct: orc>0 ? gasto/orc*100 : null, pctComp: orc>0 ? (gasto+previsto)/orc*100 : null};
  },
  // Divisão: quanto cada pessoa pagou, quanto deve (sua parte) e saldo
  divisao(v){
    const pessoas = T.pessoas(v); const res = {};
    const add = n => res[n] = res[n] || {nome:n, pagou:0, parte:0};
    pessoas.forEach(add);
    db.doTrip("despesas",v.id).filter(d=>d.realizada).forEach(d => {
      const val = vp(d); const div = (Array.isArray(d.divisao) && d.divisao.length) ? d.divisao : pessoas;
      if(d.pagou){ add(d.pagou).pagou += val; }
      if(div.length){ const p = val/div.length; div.forEach(n => add(n).parte += p); }
    });
    const lista = Object.values(res).map(x => Object.assign(x,{pagou:r2(x.pagou), parte:r2(x.parte), saldo:r2(x.pagou-x.parte)}));
    // Acertos sugeridos (quem deve paga a quem tem a receber)
    const dev = lista.filter(x=>x.saldo<-0.009).map(x=>({n:x.nome,v:-x.saldo})).sort((a,b)=>b.v-a.v);
    const cre = lista.filter(x=>x.saldo>0.009).map(x=>({n:x.nome,v:x.saldo})).sort((a,b)=>b.v-a.v);
    const acertos = []; let i=0,j=0;
    while(i<dev.length && j<cre.length){ const m=Math.min(dev[i].v,cre[j].v); acertos.push({de:dev[i].n, para:cre[j].n, valor:r2(m)}); dev[i].v-=m; cre[j].v-=m; if(dev[i].v<0.01) i++; if(cre[j].v<0.01) j++; }
    return {lista, acertos};
  }
};

/* ---- Vínculos: reservas e atividades com custo geram uma despesa ligada (sem digitar duas vezes) ---- */
V.vinculo = {
  async daReserva(r){
    const id = "r-"+r.id; const ex = S.data.despesas.get(id); const v = db.get("viagens", r.viagem_id); if(!v) return;
    const valor = Number(r.valor||0);
    if(r.excluido || r.status==="cancelada" || !valor){ if(ex && !ex.excluido) db.remove("despesas", id); return; }
    const moeda = r.moeda || v.moeda;
    const cot = moeda===ex?.moeda && ex?.cotacao ? ex.cotacao : await V.vinculo.cotacao(moeda, v.moeda);
    const base = ex && !ex.excluido ? ex : {id, viagem_id:v.id, meio:"", pagou:"", divisao:[], notas:""};
    db.put("despesas", Object.assign({}, base, {excluido:false, reserva_id:r.id, atividade_id:null,
      descricao:(V.TIPO_RES[r.tipo]?.nome||"Reserva")+": "+(r.nome||""), categoria:V.TIPO_RES[r.tipo]?.desp || "outros",
      data:r.data_ini || base.data || null, valor, moeda, cotacao:cot, valor_principal:r2(valor*cot),
      realizada: r.status!=="cotacao", paga: r.status==="paga", meio: base.meio || (r.forma_pagamento && V.MEIOS[r.forma_pagamento] ? r.forma_pagamento : base.meio)}));
  },
  async daAtividade(a){
    const id = "a-"+a.id; const ex = S.data.despesas.get(id); const v = db.get("viagens", a.viagem_id); if(!v) return;
    const valor = Number(a.custo||0);
    if(a.excluido || !valor){ if(ex && !ex.excluido) db.remove("despesas", id); return; }
    const moeda = a.moeda || v.moeda;
    const cot = moeda===ex?.moeda && ex?.cotacao ? ex.cotacao : await V.vinculo.cotacao(moeda, v.moeda);
    const catMap = {passeio:"passeios",alimentacao:"alimentacao",transporte:"transporte",compras:"compras",hospedagem:"hospedagem"};
    const base = ex && !ex.excluido ? ex : {id, viagem_id:v.id, meio:"", pagou:"", divisao:[], notas:"", paga:false};
    db.put("despesas", Object.assign({}, base, {excluido:false, atividade_id:a.id, reserva_id:null,
      descricao:a.nome||"Atividade", categoria: base.categoria && ex && !ex.excluido ? base.categoria : (catMap[a.categoria]||"outros"),
      data:a.data||null, valor, moeda, cotacao:cot, valor_principal:r2(valor*cot), realizada: !!a.concluida || !!base.paga}));
  },
  async cotacao(de, para){ if(de===para) return 1; const t = await V.fx.taxa(de,para); if(t) return t; const u=V.fx.ultima(de,para); return u ? u.v : 1; }
};
})();
