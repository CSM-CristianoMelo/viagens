/* Módulo: Controle financeiro e gastos */
(function(){
"use strict";
const V = window.V;
const {el,esc,db,store} = V;
const T = V.trip, F = V.fin;

const catDe = d => V.CAT_DESP[d.categoria]||V.CAT_DESP.outros;

/* ---- Editor de despesa (com conversão de moeda e cotação guardada) ---- */
function campos(v, ligada){
  const pessoas = T.pessoas(v);
  return [
    {k:"descricao", label:"Descrição", ph:"Ex.: Jantar no Time Out Market", big:true, autofocus:!ligada},
    {row:[{k:"valor", type:"money", label:"Valor"},{k:"moeda", type:"select", label:"Moeda", opts:()=>{ const l=T.moedas(v); return l.map(m=>[m,m]).concat([["__outra","Outra…"]]); }}]},
    {k:"outra_moeda", type:"moeda", label:"Outra moeda", show:o=>o.moeda==="__outra"},
    {k:"cotacao", type:"number", label:"Cotação usada", show:o=>o.moeda && o.moeda!==v.moeda},
    {node:el("div","hint conv")},
    {k:"data", type:"date", label:"Data"},
    {k:"categoria", type:"chips", label:"Categoria", opts:Object.entries(V.CAT_DESP).map(([k,c])=>[k,c.ic+" "+c.nome]), def:"outros"},
    {k:"realizada", type:"chips", label:"Tipo", opts:[[true,"Realizada"],[false,"Prevista"]], def:true},
    {k:"paga", type:"chips", label:"Pagamento", opts:[[true,"Paga"],[false,"Pendente"]], def:true},
    {k:"meio", type:"chips", label:"Meio de pagamento", opts:Object.entries(V.MEIOS), none:true},
    pessoas.length ? {k:"pagou", type:"chips", label:"Quem pagou", opts:pessoas.map(p=>[p,p]), none:true} : null,
    pessoas.length>1 ? {k:"divisao", type:"multichips", label:"Dividir entre", opts:pessoas.map(p=>[p,p]), help:"Partes iguais. Nenhum marcado = todos os viajantes."} : null,
    {k:"notas", type:"textarea", label:"Observações"}
  ];
}
V.editarDespesa = (v, d, preset) => {
  const novo = !d; const pode = db.podeEditar(v);
  const ligada = d && (d.reserva_id || d.atividade_id);
  const base = d ? Object.assign({},d) : Object.assign({moeda:v.moeda, cotacao:1, data:V.agoraEm(T.fuso(v)).data, categoria:"outros", realizada:true, paga:true, divisao:[]}, preset||{});
  if(base.moeda && !T.moedas(v).includes(base.moeda)){ base.outra_moeda = base.moeda; base.moeda = "__outra"; }
  let pedindo = 0;
  const moedaSel = Fm => Fm.get("moeda")==="__outra" ? (Fm.get("outra_moeda")||v.moeda) : Fm.get("moeda");
  async function atualizarCotacao(Fm, forcar){
    const m = moedaSel(Fm); if(m===v.moeda){ Fm.set("cotacao",1); conv(Fm); return; }
    if(!forcar && Fm.get("cotacao") && Fm.get("cotacao")!==1) { conv(Fm); return; }
    const tp = V.taxaPropria && V.taxaPropria(v, m); // taxa própria do conversor (já com as tarifas do Wise, cartão…)
    if(tp){ ++pedindo; Fm.set("cotacao", Math.round(tp*1e8)/1e8); conv(Fm); return; }
    const id = ++pedindo; const box = Fm.el.querySelector(".conv"); box.textContent = "Buscando cotação…";
    const t = await V.fx.taxa(m, v.moeda);
    if(id!==pedindo) return;
    if(t){ Fm.set("cotacao", Math.round(t*1e6)/1e6); } else box.textContent = "Sem cotação disponível. Digite a cotação usada.";
    conv(Fm);
  }
  function conv(Fm){
    const box = Fm.el.querySelector(".conv"); if(!box) return; const m = moedaSel(Fm); const val = Fm.get("valor")||0; const c = Fm.get("cotacao")||1;
    if(m===v.moeda){ box.textContent=""; return; }
    const u = V.fx.ultima(m, v.moeda); const tp = V.taxaPropria && V.taxaPropria(v, m);
    const origem = tp && Math.abs(c-tp)/tp < 1e-4 ? " · taxa própria" : u&&u.data ? " · cotação de "+V.dataBR(u.data) : "";
    box.textContent = "= "+V.money(val*c, v.moeda)+" (1 "+m+" = "+V.numBR(c, c<0.01?6:4)+" "+v.moeda+origem+")";
  }
  const ed = V.editor(novo ? "Nova despesa" : "Despesa", campos(v, ligada), base, {
    somenteLeitura: !pode,
    onChange(k, Fm){ if(k==="moeda"||k==="outra_moeda") atualizarCotacao(Fm, true); else if(k==="valor"||k==="cotacao"||k===null) conv(Fm); },
    validar: o => (o.valor==null || o.valor<=0) ? "Informe o valor." : !o.descricao ? "Escreva uma descrição." : null,
    extra: () => {
      const x = el("div");
      if(ligada){ const r = d.reserva_id ? db.get("reservas", d.reserva_id) : db.get("atividades", d.atividade_id);
        const p = el("p","hint", "🔗 Vinculada "+(d.reserva_id?"à reserva":"à atividade")+" “"+(r?r.nome:"")+"”. Valor, moeda e data são atualizados por lá. ");
        if(r){ const b=el("button","linkbtn","Abrir"); b.type="button"; b.onclick=()=> d.reserva_id ? V.editarReserva(v,r) : V.editarAtividade(v,r); p.append(b); }
        x.append(p); }
      if(!novo){ x.append(el("div","fsec","Comprovante")); x.append(V.anexosBox({viagem_id:v.id, despesa_id:d.id, categoria:"reserva", pode})); }
      const quem = []; if(d && d.criado_por) quem.push("Lançada por "+d.criado_por); if(d && d.atualizado_por && d.atualizado_por!==d.criado_por) quem.push("alterada por "+d.atualizado_por);
      if(quem.length) x.append(el("p","hint",quem.join(", ")+"."));
      return x;
    },
    onSave(o){
      o.moeda = o.moeda==="__outra" ? (o.outra_moeda||v.moeda) : o.moeda; delete o.outra_moeda;
      if(o.moeda===v.moeda) o.cotacao = 1;
      o.cotacao = o.cotacao || 1; o.valor = V.r2(o.valor); o.valor_principal = V.r2(o.valor*o.cotacao);
      o.realizada = o.realizada!==false; o.paga = o.paga!==false; o.meio = o.meio||""; o.pagou = o.pagou||""; o.divisao = o.divisao||[];
      db.put("despesas", Object.assign({}, d||{viagem_id:v.id}, o)); V.toast(novo ? "Despesa lançada" : "Despesa salva");
    },
    onDelete: novo || ligada ? null : () => { db.remove("despesas", d.id); V.toast("Despesa excluída"); }
  });
  if(ligada) ["valor","moeda","data"].forEach(k => { const w = ed.form.field(k); if(w) w.querySelectorAll("input,select").forEach(i=>i.disabled=true); });
  if(novo && base.moeda!==v.moeda) atualizarCotacao(ed.form, true);
  return ed;
};

/* ---- Lista ---- */
function linha(v, d){
  const c = catDe(d); const b = el("button","desp"); b.type="button"; b.onclick=()=>V.editarDespesa(v,d);
  const tags = [];
  if(!d.realizada) tags.push("<span class='tag acc'>Prevista</span>");
  if(!d.paga) tags.push("<span class='tag today'>Pendente</span>");
  if(d.reserva_id||d.atividade_id) tags.push("<span class='tag'>🔗</span>");
  b.innerHTML = "<span class='dic' style='background:color-mix(in srgb,"+c.cor+" 18%,var(--surface))'>"+c.ic+"</span><span class='dmain'><b>"+esc(d.descricao||c.nome)+"</b><small>"
    + esc([c.nome, d.pagou ? "pago por "+d.pagou : "", d.meio ? V.MEIOS[d.meio] : ""].filter(Boolean).join(" · "))+"</small>"+(tags.length?"<span class='tags'>"+tags.join("")+"</span>":"")+"</span>"
    + "<span class='val num'><b>"+esc(V.money(F.vp(d), v.moeda))+"</b>"+(d.moeda && d.moeda!==v.moeda ? "<small>"+esc(V.money(d.valor, d.moeda))+"</small>" : "")+"</span>";
  return b;
}
let aba = store.get("gastosAba","lanc"); let fl = Object.assign({cat:"",tipo:"",pag:"",pes:""}, store.get("gastosFiltro",{}));
function cabecalhoFin(box, v, r){
  const k = el("div","kpis");
  k.append(V.kpi("Orçamento", V.money(r.orcamento, v.moeda)), V.kpi("Total gasto", V.money(r.gasto, v.moeda), "acc"),
    V.kpi("Saldo disponível", V.money(r.saldo, v.moeda), r.saldo<0?"neg":"pos"), V.kpi("Usado", r.pct==null ? "—" : V.numBR(r.pct,0)+"%", r.pct>100?"neg":r.pct>85?"warn":""));
  box.append(k);
  if(r.orcamento){ box.append(V.barra(r.pct, r.pct>100?"neg":r.pct>85?"warn":"")); }
  const extra = [];
  if(r.previsto) extra.push("Previsto a gastar: "+V.money(r.previsto,v.moeda)+(r.orcamento?" (com o previsto: "+V.numBR(r.pctComp,0)+"% do orçamento)":""));
  if(r.pendente) extra.push("Pendente de pagamento: "+V.money(r.pendente,v.moeda));
  if(!r.orcamento) extra.push("Defina o orçamento total na viagem para acompanhar o saldo.");
  if(extra.length) box.append(el("p","hint",extra.join(" · ")));
}
function lancamentos(box, v, r){
  const pessoas = T.pessoas(v);
  const fb = el("div","fsel");
  const sel = (lbl, ops, k) => { const s=el("select","sel"+(fl[k]?" on":"")); s.setAttribute("aria-label",lbl); s.append(new Option(lbl,"")); ops.forEach(([a,b])=>s.append(new Option(b,a))); s.value=fl[k]; s.onchange=()=>{ fl[k]=s.value; store.set("gastosFiltro",fl); V.render(); }; return s; };
  fb.append(sel("Categoria", Object.entries(V.CAT_DESP).map(([k,c])=>[k,c.nome]), "cat"), sel("Prevista/realizada", [["real","Realizadas"],["prev","Previstas"]], "tipo"), sel("Paga/pendente", [["paga","Pagas"],["pend","Pendentes"]], "pag"));
  if(pessoas.length) fb.append(sel("Quem pagou", pessoas.map(p=>[p,p]), "pes"));
  box.append(fb);
  const ds = r.ds.filter(d => (!fl.cat || d.categoria===fl.cat) && (!fl.tipo || (fl.tipo==="real") === !!d.realizada) && (!fl.pag || (fl.pag==="paga") === !!d.paga) && (!fl.pes || d.pagou===fl.pes))
    .sort((a,b)=>(b.data||"").localeCompare(a.data||"") || (b.criado_em||"").localeCompare(a.criado_em||""));
  if(!ds.length){ box.append(V.vazio(r.ds.length ? "Nenhuma despesa com esses filtros." : "Nenhuma despesa ainda. Lance gastos realizados ou previstos; reservas e atividades com custo entram sozinhas.")); return; }
  const tot = ds.reduce((s,d)=>s+F.vp(d),0);
  box.append(el("p","cnt",V.plural(ds.length,"lançamento")+" · "+V.money(tot,v.moeda)));
  const l = el("div","lista"); let ult = null;
  ds.forEach(d => { const g = d.data || ""; if(g!==ult){ ult=g; const dia = ds.filter(x=>(x.data||"")===g).reduce((s,x)=>s+F.vp(x),0); const h=el("div","grp"); h.append(el("span",null,g?V.dataLonga(g):"Sem data"), el("span","num",V.money(dia,v.moeda))); l.append(h); } l.append(linha(v,d)); });
  box.append(l);
}
function relatorios(box, v, r){
  const fmt = x => V.money(x, v.moeda, {dec:0});
  const card = t => { const c=el("div","card"); c.append(el("h2",null,t)); box.append(c); return c; };
  // Por categoria: realizado x previsto
  const cats = Object.entries(V.CAT_DESP).map(([k,c]) => { const ds=r.ds.filter(d=>d.categoria===k); const real=ds.filter(d=>d.realizada).reduce((s,d)=>s+F.vp(d),0); const prev=ds.filter(d=>!d.realizada).reduce((s,d)=>s+F.vp(d),0);
    return {k, nome:c.ic+" "+c.nome, total:real, prev:real+prev, cor:c.cor, label: fmt(real)+(prev?" · prev. "+fmt(real+prev):""), onclick:()=>{ fl={cat:k,tipo:"",pag:"",pes:""}; aba="lanc"; store.set("gastosAba",aba); store.set("gastosFiltro",fl); V.render(); }}; }).filter(x=>x.total||x.prev).sort((a,b)=>b.prev-a.prev);
  const c1 = card("Gastos por categoria"); c1.append(V.barras(cats, fmt)); c1.append(el("p","hint","Barra = realizado; traço = realizado + previsto."));
  // Previsto x realizado
  const c2 = card("Previsto × realizado");
  const k2 = el("div","kpis"); k2.append(V.kpi("Realizado", V.money(r.gasto,v.moeda)), V.kpi("Previsto (ainda não gasto)", V.money(r.previsto,v.moeda)), V.kpi("Total esperado", V.money(r.comprometido,v.moeda)), V.kpi("Orçamento", V.money(r.orcamento,v.moeda)));
  c2.append(k2);
  // Por dia
  const dias = {}; r.ds.filter(d=>d.realizada).forEach(d => { const k=d.data||""; dias[k]=(dias[k]||0)+F.vp(d); });
  const c3 = card("Gastos por dia");
  const ks = Object.keys(dias).sort();
  c3.append(graficoDias(ks.map(k=>({k, v:dias[k]})), v));
  // Por pessoa
  const pes = {}; r.ds.filter(d=>d.realizada).forEach(d => { const k=d.pagou||"(não informado)"; pes[k]=(pes[k]||0)+F.vp(d); });
  const c4 = card("Gastos por pessoa (quem pagou)"); c4.append(V.barras(Object.entries(pes).map(([n,t])=>({nome:n,total:t})).sort((a,b)=>b.total-a.total), fmt));
  // Meios de pagamento
  const meios = {}; r.ds.filter(d=>d.realizada).forEach(d => { const k=V.MEIOS[d.meio]||"(não informado)"; meios[k]=(meios[k]||0)+F.vp(d); });
  const c5 = card("Por meio de pagamento"); c5.append(V.barras(Object.entries(meios).map(([n,t])=>({nome:n,total:t})).sort((a,b)=>b.total-a.total), fmt));
  // Exportar
  const c6 = card("Exportar relatório");
  const a = el("div","actions"); a.append(V.btn("Excel (.xlsx)","",()=>excel(v)), V.btn("PDF","",()=>pdf(v))); c6.append(a);
  c6.append(el("p","hint","No PDF, escolha “Salvar como PDF” na janela de impressão."));
}
function graficoDias(rows, v){
  const host = el("div","chart");
  if(!rows.length){ host.append(el("div","hint","Sem gastos realizados ainda.")); return host; }
  const max = Math.max(...rows.map(r=>r.v))||1; const W = Math.max(300, rows.length*34), H = 170, B = 24, ph = H-B-14;
  const NS="http://www.w3.org/2000/svg"; const mk=(t,a)=>{ const e=document.createElementNS(NS,t); for(const k in a) e.setAttribute(k,a[k]); return e; };
  const svg = mk("svg",{viewBox:"0 0 "+W+" "+H, role:"img", "aria-label":"Gastos por dia"}); svg.style.minWidth = Math.min(W, rows.length*34)+"px";
  const bw = Math.min(22, W/rows.length*0.6);
  rows.forEach((r,i) => {
    const cx = (i+0.5)*W/rows.length; const hgt = r.v/max*ph;
    const rect = mk("rect",{x:cx-bw/2, y:14+ph-hgt, width:bw, height:Math.max(1,hgt), rx:3, fill:"var(--accent)"});
    const t = mk("title",{}); t.textContent = (r.k?V.dataBR(r.k):"Sem data")+": "+V.money(r.v,v.moeda); rect.append(t); svg.append(rect);
    const lb = mk("text",{x:cx, y:H-6, "text-anchor":"middle", class:"ax"}); lb.textContent = r.k ? r.k.slice(8)+"/"+r.k.slice(5,7) : "s/d"; svg.append(lb);
  });
  const wrap = el("div","hscroll"); wrap.append(svg); host.append(wrap);
  const med = rows.reduce((s,r)=>s+r.v,0)/rows.length;
  host.append(el("p","hint","Média de "+V.money(med,v.moeda)+" por dia com gastos · maior: "+V.money(max,v.moeda)));
  return host;
}
function divisao(box, v){
  const pessoas = T.pessoas(v);
  if(pessoas.length<2){ box.append(V.vazio("Cadastre os nomes dos viajantes na viagem para dividir as despesas.", db.podeEditar(v) ? V.btn("Editar viagem","primary",()=>V.editarViagem(v)) : null)); return; }
  const dv = F.divisao(v);
  const c = el("div","card"); c.append(el("h2",null,"Saldo de cada pessoa"));
  const t = el("table","tbl small"); t.innerHTML = "<thead><tr><th>Pessoa</th><th class='r'>Pagou</th><th class='r'>Parte</th><th class='r'>Saldo</th></tr></thead>";
  const tb = el("tbody"); dv.lista.forEach(p => { const tr=el("tr"); tr.innerHTML="<td>"+esc(p.nome)+"</td><td class='r num'>"+esc(V.money(p.pagou,v.moeda))+"</td><td class='r num'>"+esc(V.money(p.parte,v.moeda))+"</td><td class='r num "+(p.saldo<-0.009?"neg":p.saldo>0.009?"pos":"")+"'>"+esc((p.saldo>0?"+":"")+V.money(p.saldo,v.moeda))+"</td>"; tb.append(tr); });
  t.append(tb); const w=el("div","tblwrap"); w.append(t); c.append(w);
  c.append(el("p","hint","Saldo positivo = tem a receber; negativo = deve. Considera só despesas realizadas, divididas em partes iguais entre as pessoas marcadas em cada lançamento."));
  box.append(c);
  const c2 = el("div","card"); c2.append(el("h2",null,"Acertos sugeridos"));
  if(!dv.acertos.length) c2.append(el("p","hint","Tudo acertado. 👏"));
  dv.acertos.forEach(a => c2.append(el("div","acerto",a.de+" paga "+V.money(a.valor,v.moeda)+" para "+a.para)));
  box.append(c2);
}

/* ---- Exportação ---- */
function linhasRel(v){
  return db.doTrip("despesas", v.id).sort((a,b)=>(a.data||"").localeCompare(b.data||"")).map(d => ({
    Data: d.data ? V.dataBR(d.data) : "", Descrição: d.descricao||"", Categoria: catDe(d).nome, Tipo: d.realizada?"Realizada":"Prevista", Status: d.paga?"Paga":"Pendente",
    Valor: Number(d.valor||0), Moeda: d.moeda||v.moeda, Cotação: Number(d.cotacao||1), ["Valor ("+v.moeda+")"]: F.vp(d),
    Meio: V.MEIOS[d.meio]||"", "Quem pagou": d.pagou||"", "Dividido entre": (d.divisao||[]).join(", "), Observações: d.notas||"", "Lançado por": d.criado_por||""
  }));
}
function excel(v){
  if(!window.XLSX){ V.toast("Biblioteca de Excel não carregou"); return; }
  const r = F.resumo(v); const wb = XLSX.utils.book_new();
  const res = [["Viagem", v.nome],["Destino", v.destino||""],["Período", V.periodo(v.data_ida,v.data_volta)],["Moeda principal", v.moeda],[],
    ["Orçamento", r.orcamento],["Total gasto", r.gasto],["Saldo", r.saldo],["% usado", r.pct==null?"":Math.round(r.pct*10)/10],["Previsto a gastar", r.previsto],["Pendente", r.pendente],[],["Categoria","Realizado","Previsto"]];
  Object.entries(V.CAT_DESP).forEach(([k,c]) => { const ds=r.ds.filter(d=>d.categoria===k); const a=ds.filter(d=>d.realizada).reduce((s,d)=>s+F.vp(d),0), b=ds.filter(d=>!d.realizada).reduce((s,d)=>s+F.vp(d),0); if(a||b) res.push([c.nome, V.r2(a), V.r2(b)]); });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(res), "Resumo");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhasRel(v)), "Lançamentos");
  const dv = F.divisao(v); if(dv.lista.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dv.lista.map(p=>({Pessoa:p.nome, Pagou:p.pagou, Parte:p.parte, Saldo:p.saldo}))), "Divisão");
  XLSX.writeFile(wb, "Gastos - "+(v.nome||"viagem").replace(/[\\/:*?"<>|]/g,"")+".xlsx");
}
function pdf(v){
  const r = F.resumo(v); const m = x => esc(V.money(x, v.moeda));
  const cats = Object.entries(V.CAT_DESP).map(([k,c]) => { const ds=r.ds.filter(d=>d.categoria===k); return [c.nome, ds.filter(d=>d.realizada).reduce((s,d)=>s+F.vp(d),0), ds.filter(d=>!d.realizada).reduce((s,d)=>s+F.vp(d),0)]; }).filter(x=>x[1]||x[2]);
  const linhas = linhasRel(v);
  const dv = F.divisao(v);
  const html = "<!doctype html><html lang='pt-BR'><head><meta charset='utf-8'><title>Gastos - "+esc(v.nome)+"</title><style>body{font:12px system-ui,sans-serif;color:#111;margin:24px}h1{font-size:20px;margin:0}h2{font-size:14px;margin:18px 0 6px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:4px 6px;border-bottom:1px solid #ddd}td.r,th.r{text-align:right}.k{display:flex;gap:18px;flex-wrap:wrap;margin-top:10px}.k div{border:1px solid #ddd;border-radius:8px;padding:6px 10px}.k b{display:block;font-size:10px;color:#666;text-transform:uppercase}.muted{color:#666}@page{margin:14mm}</style></head><body>"
    + "<h1>Relatório financeiro · "+esc(v.nome)+"</h1><div class='muted'>"+esc([v.destino, V.periodo(v.data_ida,v.data_volta), "gerado em "+V.dataBR(V.today())].filter(Boolean).join(" · "))+"</div>"
    + "<div class='k'><div><b>Orçamento</b>"+m(r.orcamento)+"</div><div><b>Gasto</b>"+m(r.gasto)+"</div><div><b>Saldo</b>"+m(r.saldo)+"</div><div><b>Usado</b>"+(r.pct==null?"—":V.numBR(r.pct,0)+"%")+"</div><div><b>Previsto</b>"+m(r.previsto)+"</div><div><b>Pendente</b>"+m(r.pendente)+"</div></div>"
    + "<h2>Por categoria</h2><table><tr><th>Categoria</th><th class='r'>Realizado</th><th class='r'>Previsto</th></tr>"+cats.map(c=>"<tr><td>"+esc(c[0])+"</td><td class='r'>"+m(c[1])+"</td><td class='r'>"+m(c[2])+"</td></tr>").join("")+"</table>"
    + (dv.lista.length>1 ? "<h2>Divisão</h2><table><tr><th>Pessoa</th><th class='r'>Pagou</th><th class='r'>Parte</th><th class='r'>Saldo</th></tr>"+dv.lista.map(p=>"<tr><td>"+esc(p.nome)+"</td><td class='r'>"+m(p.pagou)+"</td><td class='r'>"+m(p.parte)+"</td><td class='r'>"+m(p.saldo)+"</td></tr>").join("")+"</table>"+dv.acertos.map(a=>"<div>"+esc(a.de+" paga "+V.money(a.valor,v.moeda)+" para "+a.para)+"</div>").join("") : "")
    + "<h2>Lançamentos</h2><table><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Situação</th><th class='r'>Valor</th><th class='r'>"+esc(v.moeda)+"</th><th>Pagou</th></tr>"
    + linhas.map(l=>"<tr><td>"+esc(l.Data)+"</td><td>"+esc(l["Descrição"])+"</td><td>"+esc(l.Categoria)+"</td><td>"+esc(l.Tipo+", "+l.Status)+"</td><td class='r'>"+esc(V.money(l.Valor,l.Moeda))+"</td><td class='r'>"+m(l["Valor ("+v.moeda+")"])+"</td><td>"+esc(l["Quem pagou"])+"</td></tr>").join("")+"</table>"
    + "<script>setTimeout(()=>print(),300)<\/script></body></html>";
  const w = window.open("", "_blank");
  if(!w){ V.baixar("Gastos - "+(v.nome||"viagem")+".html", html, "text/html"); V.toast("Abra o arquivo baixado e imprima como PDF"); return; }
  w.document.open(); w.document.write(html); w.document.close();
}

V.modulo({id:"gastos", titulo:"Gastos", icone:"gastos", menu:"principal", ordem:40, precisaViagem:true,
  render(box){
    const v = T.atual(); const pode = db.podeEditar(v); const r = F.resumo(v);
    box.append(V.cabecalho("Gastos", [V.btn("Conversor","sm",()=>V.ir("cambio")), pode ? V.btn("+ Despesa","primary sm",()=>V.editarDespesa(v,null)) : null]));
    cabecalhoFin(box, v, r);
    box.append(V.segmentos([["lanc","Lançamentos"],["rel","Relatórios"],["div","Divisão"]], aba, x=>{ aba=x; store.set("gastosAba",x); V.render(); }));
    const c = el("div","secao"); box.append(c);
    if(aba==="rel") relatorios(c, v, r); else if(aba==="div") divisao(c, v); else lancamentos(c, v, r);
  }
});
})();
