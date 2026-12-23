/* Módulos: Painel principal (dashboard), Pesquisa global e Ajustes */
(function(){
"use strict";
const V = window.V;
const {el,esc,db,store,S} = V;
const T = V.trip, A = V.ativ;

/* ============ Painel ============ */
function proximasAtividades(v, n){
  const agora = Date.now();
  return db.doTrip("atividades", v.id).filter(a => a.data && !a.concluida)
    .map(a => ({a, ms: A.quando(a, v) + (a.hora_ini ? 0 : 86399000)})).filter(x => x.ms!=null && x.ms >= agora - 30*60000)
    .sort((x,y)=>x.ms-y.ms).slice(0,n).map(x=>x.a);
}
function proximasReservas(v, n){
  const hj = V.agoraEm(T.fuso(v)).data;
  const ev = [];
  db.doTrip("reservas", v.id).filter(r=>r.status!=="cancelada").forEach(r => {
    const hosp = (V.TIPO_RES[r.tipo]||{}).grupo==="hosp";
    if(r.data_ini && r.data_ini>=hj) ev.push({r, d:r.data_ini, h:r.hora_ini, rot: hosp?"Check-in":r.tipo==="voo"?"Embarque":""});
    else if(hosp && r.data_fim && r.data_fim>=hj) ev.push({r, d:r.data_fim, h:r.hora_fim, rot:"Check-out"});
  });
  return ev.sort((a,b)=>(a.d+(a.h||"99")).localeCompare(b.d+(b.h||"99"))).slice(0,n);
}
function quandoTxt(v, data, hora){
  const hj = V.agoraEm(T.fuso(v)).data; const n = V.diffDays(hj, data);
  const d = n===0 ? "Hoje" : n===1 ? "Amanhã" : n>1 && n<7 ? V.diaSemana(data,true) : V.dataCurta(data);
  return d + (hora ? " · "+hora : "");
}
V.modulo({id:"inicio", titulo:"Início", icone:"inicio", menu:"principal", ordem:10,
  render(box){
    const v = T.atual();
    if(!v){
      box.append(el("h1","hello","Olá"+(T.nomePadrao()?", "+T.nomePadrao():"")+"!"));
      const d = el("div","empty big"); d.innerHTML="<div class='emoji'>🧳</div><p>Planeje roteiro, reservas, gastos e documentos de cada viagem em um só lugar, mesmo sem internet.</p>";
      if(V.podeCriarViagem()) d.append(V.btn("Criar minha primeira viagem","primary",V.novaViagem)); else d.append(el("p","hint","Seu e-mail ainda não está liberado. Peça para o administrador adicionar você em Ajustes → Quem tem acesso, ou compartilhar uma viagem com você."));
      box.append(d); return;
    }
    const st = T.situacao(v); const fin = V.fin.resumo(v);
    const hero = el("button","hero"); hero.type="button"; hero.style.setProperty("--tc", v.capa||"var(--accent)"); hero.onclick=()=>V.ir("viagens", v.id);
    const lbl = st.tipo==="agora" ? "Viagem em andamento" : st.tipo==="futura" ? "Próxima viagem" : st.tipo==="passada" ? "Última viagem" : "Viagem";
    hero.innerHTML = "<small>"+esc(lbl)+"</small><h1>"+esc(v.nome||"Viagem")+"</h1><p>"+esc([v.destino, V.periodo(v.data_ida,v.data_volta)].filter(Boolean).join(" · "))+"</p>"
      + "<div class='hero-row'><span class='big'>"+esc(st.tipo==="futura" ? String(st.dias) : st.tipo==="agora" ? String(st.dia) : "—")+"</span><span>"+esc(st.tipo==="futura" ? (st.dias===1?"dia para embarcar":"dias para embarcar") : st.tipo==="agora" ? "º dia de "+st.total : st.txt)+"</span></div>";
    if(V.tzOk(v.fuso) && v.fuso!==V.TZ_LOCAL){ const ag=V.agoraEm(v.fuso); hero.append(el("div","clock","🕒 "+ag.hora+" em "+V.tzNome(v.fuso)+" ("+V.offTxt(ag.offset)+")")); }
    box.append(hero);

    // Orçamento
    const fk = el("div","kpis");
    fk.append(V.kpi("Orçamento", V.money(fin.orcamento, v.moeda, {dec:0})), V.kpi("Gasto", V.money(fin.gasto, v.moeda, {dec:0}), "acc"),
      V.kpi("Saldo", V.money(fin.saldo, v.moeda, {dec:0}), fin.saldo<0?"neg":"pos"), V.kpi("Usado", fin.pct==null?"—":V.numBR(fin.pct,0)+"%", fin.pct>100?"neg":fin.pct>85?"warn":""));
    fk.querySelectorAll(".kpi").forEach(k=>{ k.classList.add("click"); k.onclick=()=>V.ir("gastos"); });
    box.append(fk);
    if(fin.orcamento) box.append(V.barra(fin.pct, fin.pct>100?"neg":fin.pct>85?"warn":""));
    if(fin.pct>100) box.append(el("div","banner neg","O orçamento foi ultrapassado em "+V.money(-fin.saldo, v.moeda)+"."));

    // Atalhos
    const atal = el("div","atalhos");
    [["roteiro","Roteiro"],["mapa","Mapa"],["gastos","Despesas"],["docs","Documentos"]].forEach(([id,t]) => { const b=el("button","atalho"); b.type="button"; b.innerHTML=V.icone(id)+"<b>"+t+"</b>"; b.onclick=()=>V.ir(id); atal.append(b); });
    box.append(atal);
    const ck = el("div","card"); ck.append(el("h2",null,"Checklist"), V.resumoChecklist(v)); box.append(ck);

    const grid = el("div","dash");
    // Próximas atividades
    const c1 = el("div","card"); c1.append(el("h2",null,"Próximas atividades"));
    const pa = proximasAtividades(v, 5);
    if(!pa.length) c1.append(el("p","hint", db.doTrip("atividades",v.id).length ? "Nada pendente pela frente." : "Nenhuma atividade no roteiro ainda."));
    pa.forEach(a => { const c=V.CAT_ATIV[a.categoria]||V.CAT_ATIV.outros; const b=el("button","prox"); b.type="button"; b.innerHTML="<span>"+c.ic+"</span><b>"+esc(a.nome)+"</b><small>"+esc(quandoTxt(v,a.data,a.hora_ini))+"</small>"; b.onclick=()=>V.editarAtividade(v,a); c1.append(b); });
    const at = db.doTrip("atividades", v.id); const feitas = at.filter(a=>a.concluida).length;
    if(at.length){ c1.append(el("p","hint",feitas+" de "+V.plural(at.length,"atividade")+" concluídas")); c1.append(V.barra(feitas/at.length*100,"ok")); }
    grid.append(c1);
    // Próximas reservas
    const c2 = el("div","card"); c2.append(el("h2",null,"Próximas reservas"));
    const pr = proximasReservas(v, 5);
    if(!pr.length) c2.append(el("p","hint","Nenhuma reserva pela frente."));
    pr.forEach(x => { const t=V.TIPO_RES[x.r.tipo]||V.TIPO_RES.outro; const b=el("button","prox"); b.type="button"; b.innerHTML="<span>"+t.ic+"</span><b>"+esc((x.rot?x.rot+": ":"")+(x.r.nome||t.nome))+"</b><small>"+esc(quandoTxt(v,x.d,x.h)+(x.r.status==="cotacao"?" · só cotação":""))+"</small>"; b.onclick=()=>V.editarReserva(v,x.r); c2.append(b); });
    grid.append(c2);
    box.append(grid);

    // Alertas simples de pendências
    const pend = fin.ds.filter(d=>!d.paga && d.realizada);
    const docsVenc = db.all("documentos").filter(d => d.validade && (!d.viagem_id || d.viagem_id===v.id) && v.data_volta && d.validade < v.data_volta);
    if(pend.length || docsVenc.length){
      const c3 = el("div","card"); c3.append(el("h2",null,"Atenção"));
      if(pend.length){ const b=el("button","prox"); b.type="button"; b.innerHTML="<span>💳</span><b>"+V.plural(pend.length,"despesa pendente","despesas pendentes")+"</b><small>"+esc(V.money(pend.reduce((s,d)=>s+V.fin.vp(d),0),v.moeda))+"</small>"; b.onclick=()=>{ store.set("gastosFiltro",{cat:"",tipo:"",pag:"pend",pes:""}); store.set("gastosAba","lanc"); V.ir("gastos"); }; c3.append(b); }
      docsVenc.forEach(d => { const b=el("button","prox"); b.type="button"; b.innerHTML="<span>⚠️</span><b>"+esc(d.nome)+"</b><small>vence em "+esc(V.dataBR(d.validade))+", antes da volta</small>"; b.onclick=()=>V.editarDocumento(d); c3.append(b); });
      box.append(c3);
    }
    const outras = T.lista(false).filter(x=>x.id!==v.id);
    if(outras.length){ const c4=el("div","card"); c4.append(el("h2",null,"Outras viagens")); outras.slice(0,4).forEach(o=>{ const b=el("button","prox"); b.type="button"; b.innerHTML="<span>🧳</span><b>"+esc(o.nome)+"</b><small>"+esc(T.situacao(o).txt+" · "+V.periodo(o.data_ida,o.data_volta))+"</small>"; b.onclick=()=>T.set(o.id); c4.append(b); }); box.append(c4); }
  }
});

/* ============ Pesquisa global ============ */
let termo = "";
V.modulo({id:"busca", titulo:"Pesquisar", icone:"busca", menu:"mais", ordem:70, desc:"Atividades, reservas, despesas e documentos",
  render(box){
    box.append(V.cabecalho("Pesquisar"));
    const i = el("input","busca big"); i.type="search"; i.placeholder="Buscar em todas as viagens…"; i.value=termo; i.setAttribute("autofocus","");
    box.append(i); const res = el("div"); box.append(res);
    const nomeV = id => { const v=db.get("viagens",id); return v ? v.nome : ""; };
    const go = () => {
      termo = i.value; res.innerHTML = ""; const q = V.normTxt(termo.trim()); if(q.length<2){ res.append(el("p","hint","Digite pelo menos 2 letras.")); return; }
      const hit = (...xs) => V.normTxt(xs.filter(Boolean).join(" ")).includes(q);
      const grupos = [
        ["Viagens", db.all("viagens").filter(v=>hit(v.nome,v.destino,(v.cidades||[]).join(" "),(v.paises||[]).join(" "),v.notas)).map(v=>({ic:"🧳", t:v.nome, s:V.periodo(v.data_ida,v.data_volta), go:()=>V.ir("viagens",v.id)}))],
        ["Atividades", db.all("atividades").filter(a=>hit(a.nome,a.descricao,a.endereco,a.notas)).map(a=>({ic:(V.CAT_ATIV[a.categoria]||V.CAT_ATIV.outros).ic, t:a.nome, s:nomeV(a.viagem_id)+(a.data?" · "+V.dataBR(a.data):""), go:()=>{ const v=db.get("viagens",a.viagem_id); if(v){ T.set(v.id); V.editarAtividade(v,a); } }}))],
        ["Reservas", db.all("reservas").filter(r=>hit(r.nome,r.endereco,r.codigo,r.contato,r.notas)).map(r=>({ic:(V.TIPO_RES[r.tipo]||V.TIPO_RES.outro).ic, t:r.nome, s:nomeV(r.viagem_id)+(r.codigo?" · #"+r.codigo:""), go:()=>{ const v=db.get("viagens",r.viagem_id); if(v){ T.set(v.id); V.editarReserva(v,r); } }}))],
        ["Despesas", db.all("despesas").filter(d=>hit(d.descricao,d.notas,d.pagou,(V.CAT_DESP[d.categoria]||{}).nome)).map(d=>{ const v=db.get("viagens",d.viagem_id); return {ic:(V.CAT_DESP[d.categoria]||V.CAT_DESP.outros).ic, t:d.descricao, s:nomeV(d.viagem_id)+" · "+V.money(d.valor,d.moeda), go:()=>{ if(v){ T.set(v.id); V.editarDespesa(v,d); } }}; })],
        ["Documentos", db.all("documentos").filter(d=>hit(d.nome,d.pessoa,d.numero,d.notas,d.arquivo_nome)).map(d=>({ic:(V.CAT_DOC[d.categoria]||V.CAT_DOC.outro).ic, t:d.nome, s:d.viagem_id?nomeV(d.viagem_id):"Sem viagem", go:()=>V.editarDocumento(d)}))],
        ["Checklist", db.all("checklist").filter(i=>db.get("viagens",i.viagem_id) && hit(i.nome,i.lista,i.notas)).map(i=>({ic:i.feito?"✅":"⬜", t:i.nome, s:nomeV(i.viagem_id)+(i.lista?" · "+i.lista:""), go:()=>{ const v=db.get("viagens",i.viagem_id); if(v){ T.set(v.id); V.editarItemChecklist(v,i); } }}))],
        ["Pontos do mapa", db.all("locais").filter(l=>hit(l.nome,l.endereco,l.notas)).map(l=>({ic:"📍", t:l.nome, s:nomeV(l.viagem_id), go:()=>{ const v=db.get("viagens",l.viagem_id); if(v){ T.set(v.id); V.editarLocal(v,l); } }}))]
      ];
      let n = 0;
      grupos.forEach(([g,its]) => { if(!its.length) return; n+=its.length; res.append(el("div","grp",g+" · "+its.length)); its.slice(0,30).forEach(x=>{ const b=el("button","prox"); b.type="button"; b.innerHTML="<span>"+x.ic+"</span><b>"+esc(x.t||"(sem nome)")+"</b><small>"+esc(x.s||"")+"</small>"; b.onclick=x.go; res.append(b); }); });
      if(!n) res.append(el("p","hint","Nada encontrado."));
    };
    i.addEventListener("input", V.debounce(go, 150)); go();
    setTimeout(()=>i.focus(),50);
  }
});

/* ============ Ajustes ============ */
V.modulo({id:"ajustes", titulo:"Ajustes", icone:"ajustes", menu:"mais", ordem:90, desc:"Conta, tema, quem tem acesso e atualização",
  render(box){
    box.append(V.cabecalho("Ajustes"));
    const card = t => { const c=el("div","card"); c.append(el("h2",null,t)); box.append(c); return c; };
    const c1 = card("Conta");
    c1.append(el("p","hint", !V.HAS_SYNC ? "Sincronização não configurada: os dados ficam só neste aparelho." : S.session ? "Conectado como "+(S.session.user.email||"")+"." : "Não conectado."));
    const nr = el("div","field"); const nl=el("label",null,"Seu nome (aparece como viajante padrão)"); const ni=el("input"); ni.value=S.nome; ni.placeholder=T.nomePadrao(); ni.id="nomeAj"; nl.htmlFor="nomeAj";
    ni.onchange=()=>{ S.nome=ni.value.trim(); store.set("nome",S.nome); V.toast("Nome salvo"); }; nr.append(nl,ni); c1.append(nr);
    if(V.HAS_SYNC && S.session){
      const sr = el("div","addrow"); sr.style.marginTop="10px"; const si=el("input"); si.type="password"; si.placeholder="Nova senha (mín. 6)"; si.autocomplete="new-password";
      sr.append(si, V.btn("Trocar senha","sm",async()=>{ if(si.value.length<6){ V.toast("Use pelo menos 6 caracteres"); return; }
        try{ await V.api("/auth/v1/user",{method:"PUT",body:JSON.stringify({password:si.value})}); const c=store.get("cred",null); if(c) store.set("cred",{e:c.e,s:si.value}); si.value=""; V.toast("Senha trocada"); }catch(e){ V.toast("Não foi possível trocar a senha"); } }));
      c1.append(sr);
      let confirmar=false;
      const sair = V.armar(V.btn("Sair desta conta","danger sm"),"Sair desta conta","Confirmar saída",()=>{
        if(V.dirtyCount() && !confirmar){ confirmar=true; V.toast("Há "+V.dirtyCount()+" alterações não enviadas. Toque de novo para sair mesmo assim."); setTimeout(()=>confirmar=false,6000); return; }
        V.limparTudo(); V.endSession(""); V.render(); });
      sair.style.marginTop="10px"; c1.append(sair);
    }
    const c2 = card("Aparência");
    c2.append(V.segmentos([["auto","Automático"],["light","Claro"],["dark","Escuro"]], V.tema.get(), t=>{ V.tema.set(t); V.render(); }));

    if(V.HAS_SYNC && S.session && Array.isArray(S.equipe) && S.membro){
      const c3 = card("Quem tem acesso ao app");
      c3.append(el("p","hint","Essas pessoas veem e editam todas as viagens e podem criar novas. Os documentos também são compartilhados. Para mostrar só uma viagem a alguém, use “Compartilhar” na própria viagem."));
      const eu = db.eu(); const souAdmin = S.equipe.some(f=>f.email===eu && f.admin);
      const w = el("div","listedit");
      S.equipe.forEach(f => { const c=el("span","chip"); c.append(el("span",null,f.email+(f.admin?" (admin)":"")+(f.email===eu?" · você":"")));
        if(souAdmin && f.email!==eu){ const x=el("button",null,"×"); x.type="button"; x.setAttribute("aria-label","Remover "+f.email); V.armar(x,"×","Remover?",async()=>{ try{ await V.api("/rest/v1/trips_equipe?email=eq."+encodeURIComponent(f.email),{method:"DELETE"}); S.equipe=S.equipe.filter(z=>z.email!==f.email); store.set("equipe",S.equipe); V.toast("Acesso removido"); V.render(); }catch(e){ V.toast("Sem internet. Tente de novo."); } }); c.append(x); }
        w.append(c); });
      c3.append(w);
      if(souAdmin){ const r=el("div","addrow"); const i=el("input"); i.type="email"; i.placeholder="e-mail para liberar"; i.inputMode="email";
        r.append(i, V.btn("Adicionar","sm",async()=>{ const e=i.value.trim().toLowerCase(); if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)){ V.toast("E-mail inválido"); return; }
          try{ await V.api("/rest/v1/trips_equipe",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify([{email:e,admin:false}])}); S.equipe=S.equipe.concat({email:e,admin:false}).sort((a,b)=>a.email.localeCompare(b.email)); store.set("equipe",S.equipe); V.toast("Adicionado. Avise a pessoa para entrar no app."); V.render(); }
          catch(x){ V.toast(x && x.status===409 ? "Já tem acesso" : "Não foi possível adicionar"); } }));
        c3.append(r); }
    }
    const c4 = card("Dados");
    c4.append(el("p","hint","Tudo fica guardado neste aparelho e sincroniza com o banco quando há internet. "+(V.dirtyCount()?V.plural(V.dirtyCount(),"alteração","alterações")+" aguardando envio.":"Nada pendente.")));
    c4.append(V.btn("Sincronizar agora","sm",()=>V.sync()));
    const c5 = card("Sobre");
    const info = el("p","hint","Versão "+V.APP_VERSION+"."); c5.append(info);
    c5.append(V.btn("Procurar atualização","sm",async()=>{ info.textContent="Verificando…"; info.textContent = await V.verificarAtualizacao(true) || ""; }));
    c5.append(el("p","hint","Mapas © colaboradores do OpenStreetMap. Rotas: OSRM. Cotações: Frankfurter (Banco Central Europeu)."));
  }
});
})();
