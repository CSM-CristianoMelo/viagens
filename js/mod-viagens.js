/* Módulo: Gestão de viagens (criar, editar, duplicar, arquivar, excluir, resumo, compartilhar, exportar/importar) */
(function(){
"use strict";
const V = window.V;
const {el,h,esc,db,S} = V;
const T = V.trip;

function campos(v){
  return [
    {k:"nome", label:"Nome da viagem", ph:"Ex.: Férias em Portugal", big:true, autofocus:true},
    {k:"destino", type:"place", textKey:"destino", curto:true, label:"Destino principal", ph:"Cidade, região ou país", help:"Toque em Buscar para marcar no mapa e preencher cidades e países.", onPick:(p,F)=>{
      const nomeCid = (p.name||"").trim();
      const cid = F.get("cidades"); if(nomeCid && !cid.length && /city|town|village|municipality/.test(p.addresstype||p.type||"")) F.set("cidades",[nomeCid]);
      const pais = (p.display_name||"").split(",").pop().trim(); const ps = F.get("paises"); if(pais && !ps.includes(pais)) F.set("paises", ps.concat(pais));
    }},
    {k:"cidades", type:"tags", label:"Cidades", ph:"Adicionar cidade"},
    {k:"paises", type:"tags", label:"Países", ph:"Adicionar país"},
    {row:[{k:"data_ida", type:"date", label:"Ida"},{k:"data_volta", type:"date", label:"Volta"}]},
    {row:[{k:"viajantes", type:"int", label:"Viajantes"},{k:"moeda", type:"moeda", label:"Moeda principal"}]},
    {k:"pessoas", type:"tags", label:"Nomes dos viajantes", ph:"Adicionar nome", help:"Usados para dizer quem pagou e dividir as despesas."},
    {k:"moedas", type:"tags", label:"Moedas secundárias", ph:"Ex.: EUR, USD", upper:true, datalist:()=>V.MOEDAS.map(m=>m[0])},
    {k:"orcamento", type:"money", label:"Orçamento total previsto (na moeda principal)"},
    {k:"fuso", type:"tz", label:"Fuso horário do destino", help:"Usado na contagem regressiva, nos horários do roteiro e no relógio do destino."},
    {k:"capa", type:"chips", label:"Cor", opts:V.CORES_VIAGEM.map(c=>[c,"<i class='dot-i' style='background:"+c+";width:16px;height:16px'></i>"]), def:V.CORES_VIAGEM[0]},
    {k:"notas", type:"textarea", label:"Observações"}
  ];
}
function validar(o){
  if(!o.nome) return "Dê um nome para a viagem.";
  if(o.data_ida && o.data_volta && o.data_volta < o.data_ida) return "A volta não pode ser antes da ida.";
  const ruins = (o.moedas||[]).filter(m=>!V.MOEDA_MAP[m]); if(ruins.length) return "Moeda não reconhecida: "+ruins.join(", ")+". Use o código de 3 letras (EUR, USD…).";
  return null;
}
function normalizar(o){
  o.moedas = (o.moedas||[]).filter(m => m!==o.moeda);
  o.viajantes = Math.max(1, o.viajantes||1, (o.pessoas||[]).length);
  if(!(o.pessoas||[]).length){ const n=T.nomePadrao(); o.pessoas = n ? [n] : []; }
  o.orcamento = o.orcamento||0;
  return o;
}
V.novaViagem = () => {
  if(!V.podeCriarViagem()){ V.toast("Seu e-mail ainda não pode criar viagens. Peça acesso ao administrador."); return; }
  const n = T.nomePadrao();
  V.editor("Nova viagem", campos(), {moeda:"BRL", viajantes:1, pessoas:n?[n]:[], capa:V.CORES_VIAGEM[db.all("viagens").length % V.CORES_VIAGEM.length]}, {
    salvar:"Criar viagem", validar,
    onSave(o){ normalizar(o); const v = db.put("viagens", Object.assign(o,{dono:db.eu()||"local", arquivada:false})); T.set(v.id); V.toast("Viagem criada"); V.ir("viagens", v.id); }
  });
};
V.editarViagem = v => {
  V.editor("Editar viagem", campos(v), Object.assign({}, v), {
    validar, somenteLeitura: !db.podeEditar(v),
    onSave(o){ normalizar(o); db.put("viagens", Object.assign({}, v, o)); V.toast("Viagem salva"); }
  });
};

/* ---- Duplicar ---- */
function duplicar(v){
  const box = el("div");
  const F = V.form([
    {k:"nome", label:"Nome da cópia"},
    {k:"data_ida", type:"date", label:"Nova data de ida", help:"Todas as datas (roteiro, reservas, despesas) andam junto."},
    {k:"despesas", type:"check", label:"Copiar também as despesas"},
    {k:"documentos", type:"check", label:"Copiar a lista de documentos (sem os arquivos)"}
  ], {nome:(v.nome||"")+" (cópia)", data_ida:v.data_ida, despesas:false, documentos:false});
  box.append(F.el);
  const acts = el("div","actions");
  acts.append(V.btn("Duplicar","primary",()=>{
    const o = F.read(); const dias = (v.data_ida && o.data_ida) ? V.diffDays(v.data_ida, o.data_ida) : 0;
    const j = db.exportar(v.id); if(!o.despesas) j.despesas = (j.despesas||[]).filter(d=>d.reserva_id||d.atividade_id);
    const nova = db.importar(j, {nome:o.nome||v.nome, dias, despesas:true, documentos:o.documentos});
    s.close(); T.set(nova.id); V.toast("Viagem duplicada"); V.ir("viagens", nova.id);
  }));
  box.append(acts);
  const s = V.sheet("Duplicar viagem", box);
}

/* ---- Compartilhar ---- */
function compartilhar(v){
  const box = el("div"); const s = V.sheet("Compartilhar viagem", box);
  const souDono = db.papel(v)==="dono";
  function draw(){
    box.innerHTML = "";
    box.append(el("p","hint","Todos que têm acesso ao app veem e editam todas as viagens. Para liberar mais alguém, use Ajustes → Quem tem acesso ao app."));
    const lst = el("div","lista");
    const dono = el("div","item"); dono.innerHTML = "<div class='it-main'><b>"+esc(v.dono||"você")+"</b><small>Criou a viagem</small></div>"; lst.append(dono);
    const equipe = (S.equipe||[]).map(f=>f.email).filter(e => e!==(v.dono||"").toLowerCase());
    equipe.forEach(e => { const it=el("div","item"); it.innerHTML = "<div class='it-main'><b>"+esc(e)+"</b><small>Tem acesso ao app · vê e edita</small></div>"; lst.append(it); });
    db.doTrip("membros", v.id).filter(m => !equipe.includes(m.email)).sort((a,b)=>a.email.localeCompare(b.email)).forEach(m => {
      const it = el("div","item"); const main = el("div","it-main"); main.innerHTML = "<b>"+esc(m.email)+"</b><small>"+(m.papel==="ver"?"Convidado · só visualiza":"Convidado · pode editar")+(db.pending("membros",m.id)?" · não enviado":"")+"</small>"; it.append(main);
      if(souDono){
        const sel = el("select","sel sm"); [["editar","Editar"],["ver","Só ver"]].forEach(([a,b])=>sel.append(new Option(b,a))); sel.value=m.papel;
        sel.onchange = () => { db.put("membros", Object.assign({},m,{papel:sel.value})); draw(); };
        const x = V.armar(V.btn("Remover","sm danger"),"Remover","Confirmar",()=>{ db.remove("membros", m.id); draw(); });
        it.append(sel, x);
      }
      lst.append(it);
    });
    box.append(lst);
    if(souDono){
      const row = el("div","addrow"); const i = el("input"); i.type="email"; i.placeholder="e-mail da pessoa"; i.autocomplete="off"; i.inputMode="email";
      const p = el("select","sel"); [["editar","Pode editar"],["ver","Só ver"]].forEach(([a,b])=>p.append(new Option(b,a))); p.style.width="auto";
      const b = V.btn("Adicionar","sm",()=>{ const e=i.value.trim().toLowerCase(); if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)){ V.toast("E-mail inválido"); return; }
        if(e===(v.dono||"").toLowerCase()){ V.toast("Essa pessoa já é a dona"); return; }
        if(equipe.includes(e)){ V.toast("Essa pessoa já vê todas as viagens"); return; }
        db.put("membros",{id:v.id+":"+e, viagem_id:v.id, email:e, papel:p.value, excluido:false}); i.value=""; V.toast("Compartilhado. Avise a pessoa para entrar no app."); draw(); });
      row.append(i,p,b); box.append(el("div","fsec","Convidar alguém só para esta viagem"), row);
    } else box.append(el("p","hint","Só quem criou a viagem convida alguém só para ela."));
  }
  draw();
}

/* ---- Exportar / importar ---- */
function exportar(v){ const j = db.exportar(v.id); V.baixar((v.nome||"viagem").replace(/[^\w\- ]+/g,"").trim()+".viagem.json", JSON.stringify(j,null,1), "application/json"); }
function importar(){
  const i = el("input"); i.type="file"; i.accept=".json,application/json";
  i.onchange = async () => { const f=i.files[0]; if(!f) return; try{ const j=JSON.parse(await f.text()); const v=db.importar(j,{despesas:true, documentos:true}); T.set(v.id); V.toast("Viagem importada"); V.ir("viagens",v.id); }catch(e){ V.toast(e.message||"Arquivo inválido"); } };
  i.click();
}

/* ---- Cartão de viagem ---- */
function cartao(v){
  const st = T.situacao(v); const c = el("button","tripcard"); c.type="button"; c.style.setProperty("--tc", v.capa||"var(--accent)");
  const fin = V.fin.resumo(v);
  c.innerHTML = "<div class='tc-top'><b>"+esc(v.nome||"Viagem")+"</b>"+(v.arquivada?"<span class='tag'>Arquivada</span>":"<span class='tag "+(st.tipo==="agora"?"ok":st.tipo==="futura"?"acc":"")+"'>"+esc(st.txt)+"</span>")+"</div>"
    + "<div class='tc-sub'>"+esc([v.destino, V.periodo(v.data_ida,v.data_volta)].filter(Boolean).join(" · "))+"</div>"
    + (fin.orcamento ? "<div class='tc-sub'>"+esc(V.money(fin.gasto,v.moeda))+" de "+esc(V.money(fin.orcamento,v.moeda,{dec:0}))+"</div>" : "");
  if(fin.orcamento) c.append(V.barra(fin.pct, fin.pct>100?"neg":fin.pct>85?"warn":""));
  c.onclick = () => { T.set(v.id); V.ir("viagens", v.id); };
  return c;
}

/* ---- Resumo de uma viagem ---- */
function resumo(box, v){
  const st = T.situacao(v); const dur = T.duracao(v); const fin = V.fin.resumo(v);
  const pode = db.podeEditar(v), dono = db.papel(v)==="dono";
  const at = db.doTrip("atividades", v.id), rs = db.doTrip("reservas", v.id), dc = db.doTrip("documentos", v.id), lc = db.doTrip("locais", v.id);
  const voltar = el("button","linkbtn back","‹ Todas as viagens"); voltar.type="button"; voltar.onclick=()=>V.ir("viagens"); box.append(voltar);
  const hero = el("div","hero"); hero.style.setProperty("--tc", v.capa||"var(--accent)");
  hero.innerHTML = "<h1>"+esc(v.nome||"Viagem")+"</h1><p>"+esc([v.destino, V.periodo(v.data_ida,v.data_volta)].filter(Boolean).join(" · "))+"</p>"
    + "<div class='hero-row'><span class='big'>"+esc(st.tipo==="futura" ? String(st.dias) : st.tipo==="agora" ? st.dia+"/"+st.total : "—")+"</span><span>"+esc(st.tipo==="futura" ? (st.dias===1?"dia para a viagem":"dias para a viagem") : st.txt)+"</span></div>";
  box.append(hero);
  if(v.arquivada) box.append(el("div","banner","Viagem arquivada (histórico)."));
  if(T.id()!==v.id){ const b=V.btn("Usar esta viagem no roteiro, mapa e gastos","primary",()=>{ T.set(v.id); V.toast("Viagem selecionada"); }); b.style.width="100%"; b.style.marginTop="10px"; box.append(b); }

  const k = el("div","kpis");
  k.append(V.kpi("Duração", dur ? V.plural(dur,"dia") : "—"), V.kpi("Viajantes", String(v.viajantes||1)),
    V.kpi("Atividades", at.filter(a=>a.concluida).length+"/"+at.length), V.kpi("Reservas", String(rs.filter(r=>r.status!=="cancelada").length)));
  box.append(k);

  const card = (t) => { const c=el("div","card"); c.append(el("h2",null,t)); box.append(c); return c; };
  const c1 = card("Destino");
  const dl = el("dl","dl");
  const linha = (a,b) => { if(!b) return; dl.append(el("dt",null,a), el("dd",null,b)); };
  linha("Cidades", (v.cidades||[]).join(", ")); linha("Países", (v.paises||[]).join(", "));
  linha("Viajantes", T.pessoas(v).join(", "));
  linha("Moedas", T.moedas(v).join(", "));
  if(V.tzOk(v.fuso)){ const ag = V.agoraEm(v.fuso); linha("Fuso", V.tzNome(v.fuso)+" ("+V.offTxt(ag.offset)+") · agora "+ag.hora); }
  linha("Observações", v.notas);
  c1.append(dl.childElementCount ? dl : el("p","hint","Sem detalhes ainda."));

  const c2 = card("Orçamento");
  const fk = el("div","kpis");
  fk.append(V.kpi("Orçamento", V.money(fin.orcamento, v.moeda)), V.kpi("Gasto", V.money(fin.gasto, v.moeda)),
    V.kpi("Saldo", V.money(fin.saldo, v.moeda), fin.saldo<0?"neg":"pos"), V.kpi("Previsto a gastar", V.money(fin.previsto, v.moeda)));
  c2.append(fk);
  if(fin.orcamento){ c2.append(V.barra(fin.pct, fin.pct>100?"neg":fin.pct>85?"warn":"")); c2.append(el("p","hint",V.numBR(fin.pct,0)+"% do orçamento usado"+(fin.previsto?" · "+V.numBR(fin.pctComp,0)+"% contando o previsto":""))); }
  const ir = V.btn("Ver gastos","sm",()=>{ T.set(v.id); V.ir("gastos"); }); c2.append(ir);

  const c3 = card("Nesta viagem");
  const atal = el("div","atalhos");
  [["roteiro","Roteiro",at.length],["mapa","Mapa",lc.length+at.filter(V.temCoord).length+rs.filter(V.temCoord).length],["reservas","Reservas",rs.length],["docs","Documentos",dc.length]].forEach(([id,t,n]) => {
    const b = el("button","atalho"); b.type="button"; b.innerHTML = V.icone(id)+"<b>"+t+"</b><small>"+n+"</small>"; b.onclick=()=>{ T.set(v.id); V.ir(id); }; atal.append(b);
  });
  c3.append(atal, V.resumoChecklist(v));

  const acts = el("div","actions wrap"); acts.style.marginTop="14px";
  if(pode) acts.append(V.btn("Editar","",()=>V.editarViagem(v)));
  if(V.podeCriarViagem()) acts.append(V.btn("Duplicar","",()=>duplicar(v)));
  if(pode) acts.append(V.btn(v.arquivada?"Desarquivar":"Arquivar","",()=>{ db.put("viagens", Object.assign({},v,{arquivada:!v.arquivada})); V.toast(v.arquivada?"Viagem de volta às ativas":"Viagem arquivada"); }));
  acts.append(V.btn("Compartilhar","",()=>compartilhar(v)));
  acts.append(V.btn("Exportar","",()=>exportar(v)));
  if(dono) acts.append(V.armar(V.btn("Excluir","danger"),"Excluir","Confirmar exclusão",()=>{ db.remove("viagens", v.id); V.toast("Viagem excluída"); V.ir("viagens"); }));
  box.append(acts);
  const quem = []; if(v.criado_por) quem.push("Criada por "+v.criado_por); if(v.atualizado_por && v.atualizado_por!==v.criado_por) quem.push("última alteração de "+v.atualizado_por);
  if(quem.length) box.append(el("p","hint",quem.join(", ")+"."));
}

let aba = "ativas";
V.modulo({id:"viagens", titulo:"Viagens", icone:"viagens", menu:"mais", ordem:60, desc:"Todas as viagens, histórico, duplicar e compartilhar",
  render(box, params){
    if(params){ const v = db.get("viagens", params); if(v){ resumo(box, v); return; } }
    box.append(V.cabecalho("Viagens", [V.podeCriarViagem() ? V.btn("+ Nova","primary sm",V.novaViagem) : null]));
    const todas = T.lista(true); const hj = V.today();
    const ativas = todas.filter(v=>!v.arquivada), arq = todas.filter(v=>v.arquivada);
    box.append(V.segmentos([["ativas","Ativas ("+ativas.length+")"],["arquivadas","Histórico ("+arq.length+")"]], aba, x=>{ aba=x; V.render(); }));
    const lst = aba==="ativas" ? ativas : arq;
    if(!lst.length){ box.append(V.vazio(aba==="ativas" ? "Nenhuma viagem ativa." : "Nenhuma viagem arquivada ainda. Arquive uma viagem concluída para guardar no histórico.", aba==="ativas" && V.podeCriarViagem() ? V.btn("Criar viagem","primary",V.novaViagem) : null)); }
    else {
      const g = el("div","grid-cards");
      let ultimoGrupo = null;
      lst.forEach(v => {
        const grupo = aba==="arquivadas" ? (v.data_ida||"").slice(0,4) || "Sem data" : ((v.data_volta||v.data_ida||"9999") < hj ? "Concluídas" : "Próximas e em andamento");
        if(grupo!==ultimoGrupo){ ultimoGrupo=grupo; g.append(el("div","grp",grupo)); }
        g.append(cartao(v));
      });
      box.append(g);
    }
    const im = el("div","actions"); im.style.marginTop="16px";
    if(V.podeCriarViagem()) im.append(V.btn("Importar viagem (.json)","sm",importar));
    box.append(im);
  }
});
})();
