/* Módulo: Roteiro e programação diária */
(function(){
"use strict";
const V = window.V;
const {el,esc,db,store} = V;
const T = V.trip, A = V.ativ;

const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';

function diaAtual(v){
  const dias = T.dias(v); const salvo = store.get("dia:"+v.id, null);
  if(salvo!==null && (salvo==="" || dias.includes(salvo))) return salvo;
  const hj = V.agoraEm(T.fuso(v)).data;
  if(dias.includes(hj)) return hj;
  return dias[0] || "";
}
const setDia = (v,d) => { store.set("dia:"+v.id, d); V.render(); };

/* ---- Editor de atividade ---- */
function campos(v){
  const dias = T.dias(v);
  const opDias = [["","Sem dia definido"]].concat(dias.map((d,i)=>[d,"Dia "+(i+1)+" · "+V.diaSemana(d)+" "+V.dataBR(d).slice(0,5)]));
  return [
    {k:"nome", label:"Atividade", ph:"Ex.: Torre de Belém", big:true, autofocus:true},
    {k:"categoria", type:"chips", label:"Categoria", opts:Object.entries(V.CAT_ATIV).map(([k,c])=>[k,c.ic+" "+c.nome]), def:"passeio"},
    dias.length ? {k:"data", type:"select", label:"Dia", opts:opDias} : {k:"data", type:"date", label:"Dia"},
    {row:[{k:"hora_ini", type:"time", label:"Início"},{k:"hora_fim", type:"time", label:"Término"}]},
    {k:"duracao_min", type:"int", label:"Duração estimada (minutos)", help:"Preenchida sozinha quando há início e término. Deixe os horários vazios para uma atividade sem horário."},
    {k:"descricao", type:"textarea", label:"Descrição"},
    {k:"local", type:"place", label:"Endereço / localização", perto:()=>v},
    {row:[{k:"custo", type:"money", label:"Custo previsto"},{k:"moeda", type:"select", label:"Moeda", opts:()=>T.moedas(v).map(m=>[m,m])}]},
    {k:"links", type:"links", label:"Links (ingressos, reservas, site)"},
    {k:"notas", type:"textarea", label:"Observações"},
    {k:"fuso", type:"tz", label:"Fuso horário da atividade", help:"Só mude se esta atividade for em outro fuso (ex.: voo para outro país)."},
    {k:"concluida", type:"check", label:"Concluída"}
  ];
}
V.editarAtividade = (v, a, preset) => {
  const novo = !a; const pode = db.podeEditar(v);
  const base = a ? Object.assign({},a) : Object.assign({categoria:"passeio", moeda:v.moeda, data:diaAtual(v)||null, fuso:"", links:[]}, preset||{});
  const ed = V.editor(novo ? "Nova atividade" : "Atividade", campos(v), base, {
    somenteLeitura: !pode,
    onChange(k, F){ if(k==="hora_ini"||k==="hora_fim"){ const i=V.hm2min(F.get("hora_ini")), f=V.hm2min(F.get("hora_fim")); if(i!=null && f!=null){ F.set("duracao_min", f>=i ? f-i : f+1440-i); } }
      if(k==="duracao_min"){ const i=V.hm2min(F.get("hora_ini")), d=F.get("duracao_min"); if(i!=null && d && !F.get("hora_fim")) F.set("hora_fim", V.min2hm(i+d)); } },
    validar: o => !o.nome ? "Dê um nome para a atividade." : null,
    extra: F => {
      const x = el("div");
      if(!novo){
        x.append(el("div","fsec","Anexos (fotos, documentos, ingressos)"));
        x.append(V.anexosBox({viagem_id:v.id, atividade_id:a.id, categoria:"ingresso", pode}));
      } else x.append(el("p","hint","Depois de salvar você pode anexar fotos e documentos."));
      return x;
    },
    botoes: novo ? [] : [V.btn("Copiar para outros dias","",()=>copiarDias(v,[a]))].concat(V.temCoord(a) ? [V.btn("Ver no mapa","",()=>{ store.set("mapaFoco",{t:"a",id:a.id}); V.ir("mapa"); })] : []),
    async onSave(o){
      if(!o.data) o.data = null;
      if(o.hora_ini==="" ) o.hora_ini="";
      const mudouHora = novo || o.hora_ini!==a.hora_ini || o.data!==a.data;
      const doc = Object.assign({}, a||{viagem_id:v.id, concluida:false}, o);
      if(mudouHora) doc.ordem = A.ordemPorHora(v.id, doc.data, doc.hora_ini, doc.id);
      const salvo = db.put("atividades", doc);
      await V.vinculo.daAtividade(salvo);
      V.toast(novo ? "Atividade adicionada" : "Atividade salva");
    },
    onDelete: novo ? null : () => { db.remove("atividades", a.id); V.vinculo.daAtividade(Object.assign({},a,{excluido:true})); V.toast("Atividade excluída"); }
  });
  return ed;
};

function copiarDias(v, lista){
  const dias = T.dias(v); if(!dias.length){ V.toast("Defina as datas da viagem primeiro"); return; }
  const box = el("div");
  const F = V.form([{k:"dias", type:"multichips", label:"Copiar para", opts:dias.map((d,i)=>[d,"Dia "+(i+1)+" · "+V.diaSemana(d)+" "+V.dataBR(d).slice(0,5)])}], {dias:[]});
  box.append(F.el);
  const acts = el("div","actions"); box.append(acts);
  const s = V.sheet(lista.length>1 ? "Copiar "+lista.length+" atividades" : "Copiar atividade", box);
  acts.append(V.btn("Copiar","primary", async () => {
    const ds = F.get("dias"); if(!ds.length){ V.toast("Escolha pelo menos um dia"); return; }
    for(const d of ds) for(const a of lista){
      const c = Object.assign({}, a, {id:V.newId(), data:d, concluida:false, criado_em:null, criado_por:null, atualizado_por:null, atualizado_em:null});
      delete c._t; c.ordem = A.ordemPorHora(v.id, d, c.hora_ini);
      const s2 = db.put("atividades", c, true); await V.vinculo.daAtividade(s2);
    }
    V.emit("change",{}); V.agendarSync(); s.close(); V.toast("Copiado para "+V.plural(ds.length,"dia"));
  }));
}

/* ---- Compromissos do dia vindos das reservas (sem duplicar) ---- */
function compromissos(v, d){
  const out = [];
  db.doTrip("reservas", v.id).filter(r=>r.status!=="cancelada").forEach(r => {
    const t = V.TIPO_RES[r.tipo]||V.TIPO_RES.outro; const hosp = t.grupo==="hosp";
    const rot = {ini: hosp?"Check-in":r.tipo==="voo"?"Embarque":r.tipo==="carro"?"Retirada do carro":"", fim: hosp?"Check-out":r.tipo==="voo"?"Desembarque":r.tipo==="carro"?"Devolução do carro":""};
    if(r.data_ini===d) out.push({r, hora:r.hora_ini, txt:(rot.ini?rot.ini+": ":"")+(r.nome||t.nome), ic:t.ic});
    if(r.data_fim===d && r.data_fim!==r.data_ini && (hosp||r.tipo==="voo"||r.tipo==="carro")) out.push({r, hora:r.hora_fim, txt:rot.fim+": "+(r.nome||t.nome), ic:t.ic});
  });
  return out.sort((a,b)=>(a.hora||"99").localeCompare(b.hora||"99"));
}
// Onde dormi na noite anterior (ponto de partida do dia)
function hospedagemDaNoite(v, d){
  return db.doTrip("reservas", v.id).find(r => V.TIPO_RES[r.tipo]?.grupo==="hosp" && r.status!=="cancelada" && r.data_ini && r.data_fim && r.data_ini<d && r.data_fim>=d && V.temCoord(r));
}

/* ---- Lista do dia ---- */
function cartao(v, a, conflito, pode){
  const cat = V.CAT_ATIV[a.categoria]||V.CAT_ATIV.outros;
  const w = el("div","ativ"+(a.concluida?" done":"")+(conflito?" conflito":"")); w.dataset.id = a.id; w.style.borderLeftColor = cat.cor;
  const ck = el("button","ck"); ck.type="button"; ck.innerHTML = CHECK; ck.setAttribute("aria-label", a.concluida?"Marcar como não concluída":"Marcar como concluída"); ck.disabled=!pode;
  ck.onclick = async e => { e.stopPropagation(); const n = db.put("atividades", Object.assign({},a,{concluida:!a.concluida})); await V.vinculo.daAtividade(n); };
  const hora = el("div","hora");
  if(a.hora_ini){ hora.append(el("b",null,a.hora_ini)); if(A.fim(a)!=null) hora.append(el("small",null,V.min2hm(A.fim(a)))); }
  else hora.append(el("small",null,"sem horário"));
  const body = el("button","body"); body.type="button"; body.onclick = () => V.editarAtividade(v, a);
  body.append(el("div","t",cat.ic+" "+(a.nome||"Sem nome")));
  const meta = el("div","meta");
  const dur = A.dur(a); if(dur) meta.append(V.tag(V.durTxt(dur)));
  if(a.endereco) meta.append(el("span","addr",a.endereco.split(",")[0]));
  if(a.custo) meta.append(V.tag(V.money(a.custo, a.moeda||v.moeda)));
  if((a.links||[]).length) meta.append(V.tag("🔗 "+a.links.length));
  const nAnexos = db.doTrip("documentos", v.id).filter(d=>d.atividade_id===a.id).length; if(nAnexos) meta.append(V.tag("📎 "+nAnexos));
  if(V.tzOk(a.fuso) && a.fuso!==T.fuso(v)) meta.append(V.tag(V.tzNome(a.fuso)));
  if(conflito) meta.append(V.tag("Conflito de horário","late"));
  if(db.pending("atividades",a.id)) meta.append(V.tag("Não enviado"));
  if(meta.childElementCount) body.append(meta);
  w.append(ck, hora, body);
  if(pode){ const hd = el("button","handle"); hd.type="button"; hd.innerHTML="⋮⋮"; hd.setAttribute("aria-label","Arrastar para reordenar"); hd.title="Arrastar para reordenar"; w.append(hd); arrastar(hd, v); }
  return w;
}
function intervalo(v, a, b){
  const g = el("div","gap");
  const fa = A.fim(a), ib = A.ini(b); const partes = []; let alerta = null;
  if(fa!=null && ib!=null){ const d = ib-fa; if(d<0) alerta = "Começa "+V.durTxt(-d)+" antes do fim da anterior"; else partes.push(d ? "Intervalo de "+V.durTxt(d) : "Sem intervalo"); }
  const ds = V.deslocamento(a, b);
  if(ds && ds.km>0.05){
    partes.push("~"+V.kmTxt(ds.km)+" · "+V.durTxt(ds.pe)+" a pé · "+V.durTxt(ds.carro)+" de carro");
    if(fa!=null && ib!=null && ib-fa>=0 && ib-fa < Math.min(ds.pe, ds.carro)) alerta = alerta || "Pouco tempo para o deslocamento";
  }
  if(!partes.length && !alerta) { g.classList.add("vazio"); return g; }
  g.textContent = partes.join(" · ");
  if(alerta){ g.classList.add("warn"); g.textContent = "⚠ "+alerta+(partes.length?" · "+partes.join(" · "):""); }
  if(V.temCoord(a) && V.temCoord(b)){ const l=el("a","linkbtn","rota"); l.href="https://www.google.com/maps/dir/?api=1&origin="+a.lat+","+a.lng+"&destination="+b.lat+","+b.lng; l.target="_blank"; l.rel="noopener"; g.append(" ", l); }
  return g;
}

/* ---- Arrastar e soltar (mouse e toque) ---- */
function arrastar(handle, v){
  handle.addEventListener("pointerdown", e => {
    if(e.button!==0) return;
    e.preventDefault();
    const card = handle.closest(".ativ"); const lista = card.parentElement;
    lista.classList.add("arrastando"); card.classList.add("dragging");
    try{ handle.setPointerCapture(e.pointerId); }catch(x){}
    let rolar = 0, timer = setInterval(()=>{ if(rolar) window.scrollBy(0, rolar); }, 16);
    const mover = ev => {
      const y = ev.clientY; rolar = y < 90 ? -10 : y > innerHeight-110 ? 10 : 0;
      const outros = [...lista.querySelectorAll(".ativ")].filter(x=>x!==card);
      let antes = null;
      for(const o of outros){ const r=o.getBoundingClientRect(); if(y < r.top + r.height/2){ antes = o; break; } }
      if(antes){ if(card.nextElementSibling!==antes) lista.insertBefore(card, antes); }
      else if(lista.lastElementChild!==card) lista.append(card);
    };
    const soltar = () => {
      clearInterval(timer);
      handle.removeEventListener("pointermove", mover); handle.removeEventListener("pointerup", soltar); handle.removeEventListener("pointercancel", soltar);
      lista.classList.remove("arrastando"); card.classList.remove("dragging");
      const ids = [...lista.querySelectorAll(".ativ")].map(x=>x.dataset.id);
      let mudou = false;
      ids.forEach((id,i) => { const a = db.get("atividades", id); if(a && a.ordem!==(i+1)*10){ db.put("atividades", Object.assign({},a,{ordem:(i+1)*10}), true); mudou = true; } });
      if(mudou){ V.emit("change",{}); V.agendarSync(); }
    };
    handle.addEventListener("pointermove", mover); handle.addEventListener("pointerup", soltar); handle.addEventListener("pointercancel", soltar);
  });
}

/* ---- Linha do tempo ---- */
function linhaDoTempo(v, lista, comps, conflitos){
  const box = el("div","timeline");
  const comHora = lista.filter(a=>A.ini(a)!=null);
  const sem = lista.filter(a=>A.ini(a)==null);
  if(sem.length){ const s=el("div","tl-sem"); s.append(el("span","hint","Sem horário: ")); sem.forEach(a=>{ const b=el("button","chip sm",(V.CAT_ATIV[a.categoria]||V.CAT_ATIV.outros).ic+" "+a.nome); b.type="button"; b.onclick=()=>V.editarAtividade(v,a); s.append(b); }); box.append(s); }
  const ini = Math.min(8*60, ...comHora.map(A.ini), ...comps.filter(c=>V.hm2min(c.hora)!=null).map(c=>V.hm2min(c.hora)));
  const fim = Math.max(20*60, ...comHora.map(a=>A.fim(a)??A.ini(a)+60), ...comps.filter(c=>V.hm2min(c.hora)!=null).map(c=>V.hm2min(c.hora)+30));
  const h0 = Math.floor(ini/60), h1 = Math.min(30, Math.ceil(fim/60)); const PX = 64;
  const grade = el("div","tl-grid"); grade.style.height = ((h1-h0)*PX+18)+"px";
  for(let hh=h0; hh<=h1; hh++){ const l=el("div","tl-h"); l.style.top=((hh-h0)*PX)+"px"; l.append(el("span",null,V.pad(hh%24)+":00")); grade.append(l); }
  // Faixas para atividades que se sobrepõem
  const ord = comHora.slice().sort((a,b)=>A.ini(a)-A.ini(b)); const fins = []; const faixa = {};
  ord.forEach(a => { const f = A.fim(a) ?? A.ini(a)+60; let i = fins.findIndex(x => x <= A.ini(a)); if(i<0){ i=fins.length; fins.push(f); } else fins[i]=f; faixa[a.id]=i; });
  const nf = Math.max(1, fins.length);
  ord.forEach(a => {
    const cat = V.CAT_ATIV[a.categoria]||V.CAT_ATIV.outros; const f = A.fim(a) ?? A.ini(a)+60;
    const b = el("button","tl-b"+(a.concluida?" done":"")+(conflitos.has(a.id)?" conflito":"")); b.type="button";
    b.style.top = ((A.ini(a)-h0*60)/60*PX)+"px"; b.style.height = Math.max(26,(f-A.ini(a))/60*PX-2)+"px";
    b.style.left = "calc(52px + (100% - 56px) * "+(faixa[a.id]/nf)+")"; b.style.width = "calc((100% - 56px) / "+nf+" - 3px)";
    b.style.background = "color-mix(in srgb,"+cat.cor+" 22%,var(--surface))"; b.style.borderLeftColor = cat.cor;
    b.innerHTML = "<b>"+esc(cat.ic+" "+a.nome)+"</b><small>"+esc(a.hora_ini+(A.fim(a)!=null?"–"+V.min2hm(A.fim(a)):""))+"</small>";
    b.onclick = () => V.editarAtividade(v, a); grade.append(b);
  });
  comps.forEach(c => { const m = V.hm2min(c.hora); if(m==null) return; const k=el("button","tl-comp"); k.type="button"; k.style.top=((m-h0*60)/60*PX)+"px"; k.textContent = c.ic+" "+c.hora+" "+c.txt; k.onclick=()=>V.editarReserva && V.editarReserva(v,c.r); grade.append(k); });
  // Agora
  const ag = V.agoraEm(T.fuso(v)); if(lista[0] && lista[0].data===ag.data){ const m=V.hm2min(ag.hora); if(m>=h0*60 && m<=h1*60){ const n=el("div","tl-now"); n.style.top=((m-h0*60)/60*PX)+"px"; grade.append(n); } }
  box.append(grade);
  return box;
}

let modo = store.get("roteiroModo","lista");
V.modulo({id:"roteiro", titulo:"Roteiro", icone:"roteiro", menu:"principal", ordem:20, precisaViagem:true,
  render(box){
    const v = T.atual(); const pode = db.podeEditar(v);
    const dias = T.dias(v); const d = diaAtual(v);
    const todas = db.doTrip("atividades", v.id);
    box.append(V.cabecalho("Roteiro", [pode ? V.btn("+ Atividade","primary sm",()=>V.editarAtividade(v,null,{data:d||null})) : null]));
    if(!dias.length) box.append(el("div","banner","Defina as datas de ida e volta da viagem para organizar o roteiro por dia."));
    // Dias
    const barra = el("div","dias");
    dias.forEach((dd,i) => { const n = todas.filter(a=>a.data===dd).length; const b=el("button","dia"); b.type="button"; b.setAttribute("aria-pressed",String(dd===d));
      b.innerHTML = "<small>"+esc(V.diaSemana(dd))+"</small><b>"+dd.slice(8)+"</b><small>Dia "+(i+1)+"</small>"+(n?"<i>"+n+"</i>":""); b.onclick=()=>setDia(v,dd); barra.append(b); });
    const semDia = todas.filter(a=>!a.data || (dias.length && !dias.includes(a.data)));
    if(semDia.length || !dias.length){ const b=el("button","dia"); b.type="button"; b.setAttribute("aria-pressed",String(d==="")); b.innerHTML="<small>Sem</small><b>—</b><small>dia</small>"+(semDia.length?"<i>"+semDia.length+"</i>":""); b.onclick=()=>setDia(v,""); barra.append(b); }
    box.append(barra);
    setTimeout(()=>{ const on = barra.querySelector('[aria-pressed="true"]'); if(on) on.scrollIntoView({inline:"center",block:"nearest"}); },0);

    const lista = d ? A.doDia(v.id, d) : semDia.sort(A.cmp);
    const conflitos = A.conflitos(lista);
    const comps = d ? compromissos(v, d) : [];
    const head = el("div","dayhead");
    const tit = el("div"); tit.append(el("h2",null, d ? dataTitulo(v,d) : "Atividades sem dia"));
    const custo = lista.reduce((s,a)=>s+(a.custo? Number(a.custo)*(a.moeda && a.moeda!==v.moeda ? (V.fx.ultima(a.moeda,v.moeda)||{v:1}).v : 1) : 0),0);
    const resumo = [V.plural(lista.length,"atividade"), lista.filter(a=>a.concluida).length+" concluídas"]; if(custo) resumo.push("≈ "+V.money(custo, v.moeda));
    tit.append(el("p","hint",resumo.join(" · "))); head.append(tit);
    head.append(V.segmentos([["lista","Lista"],["tempo","Linha do tempo"]], modo, m=>{ modo=m; store.set("roteiroModo",m); V.render(); }));
    box.append(head);
    if(conflitos.size) box.append(el("div","banner neg","⚠ "+V.plural(conflitos.size,"atividade")+" com conflito de horário neste dia."));

    if(comps.length){ const c=el("div","comps"); comps.forEach(x=>{ const b=el("button","comp"); b.type="button"; b.innerHTML="<span>"+esc(x.ic)+"</span><b>"+esc(x.hora||"—")+"</b><span>"+esc(x.txt)+"</span>"; b.onclick=()=>V.editarReserva && V.editarReserva(v,x.r); c.append(b); }); box.append(c); }

    if(!lista.length){
      box.append(V.vazio(d ? "Nada programado para este dia." : "Nenhuma atividade sem dia.", pode ? V.btn("Adicionar atividade","primary",()=>V.editarAtividade(v,null,{data:d||null})) : null));
    } else if(modo==="tempo"){
      box.append(linhaDoTempo(v, lista, comps, conflitos));
    } else {
      const l = el("div","ativs");
      const partida = d ? hospedagemDaNoite(v,d) : null;
      lista.forEach((a,i) => {
        if(i===0 && partida && V.temCoord(a)){ const ds=V.deslocamento(partida,a); if(ds && ds.km>0.1){ const g=el("div","gap"); g.textContent="Da hospedagem: ~"+V.kmTxt(ds.km)+" · "+V.durTxt(ds.pe)+" a pé · "+V.durTxt(ds.carro)+" de carro"; l.append(g); } }
        if(i>0) l.append(intervalo(v, lista[i-1], a));
        l.append(cartao(v, a, conflitos.has(a.id), pode));
      });
      box.append(l);
    }
    if(lista.length && pode){
      const acts = el("div","actions wrap"); acts.style.marginTop="12px";
      if(lista.some(a=>a.hora_ini)) acts.append(V.btn("Ordenar por horário","sm",()=>{
        const ord = lista.slice().sort((a,b)=>(A.ini(a)??99999)-(A.ini(b)??99999));
        ord.forEach((a,i)=>db.put("atividades",Object.assign({},a,{ordem:(i+1)*10}),true)); V.emit("change",{}); V.agendarSync(); V.toast("Ordenado por horário"); }));
      acts.append(V.btn("Copiar o dia para…","sm",()=>copiarDias(v, lista)));
      if(lista.some(V.temCoord)) acts.append(V.btn("Ver o dia no mapa","sm",()=>{ store.set("mapaDia",d); V.ir("mapa"); }));
      box.append(acts);
    }
  }
});
function dataTitulo(v,d){ const i = T.dias(v).indexOf(d); return (i>=0?"Dia "+(i+1)+" · ":"")+V.dataLonga(d); }
})();
