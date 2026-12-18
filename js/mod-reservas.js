/* Módulo: Hospedagens e reservas (hotéis, restaurantes, passeios, transporte) */
(function(){
"use strict";
const V = window.V;
const {el,esc,db,store} = V;
const T = V.trip;

const ehHosp = t => (V.TIPO_RES[t]||{}).grupo==="hosp";
function campos(v){
  return [
    {k:"tipo", type:"chips", label:"Tipo", opts:Object.entries(V.TIPO_RES).map(([k,t])=>[k,t.ic+" "+t.nome]), def:"hotel"},
    {k:"nome", label:"Nome", ph:"Ex.: Hotel Avenida / Voo LA 8084", big:true, autofocus:true},
    {k:"local", type:"place", label:"Endereço", perto:()=>v},
    {k:"contato", label:"Contato", ph:"Telefone, e-mail ou WhatsApp"},
    {sec:"Datas e horários"},
    {row:[{k:"data_ini", type:"date", label:"Check-in / início"},{k:"hora_ini", type:"time", label:"Horário"}]},
    {row:[{k:"data_fim", type:"date", label:"Check-out / fim"},{k:"hora_fim", type:"time", label:"Horário"}]},
    {sec:"Pagamento"},
    {row:[{k:"valor", type:"money", label:"Valor total"},{k:"moeda", type:"select", label:"Moeda", opts:()=>T.moedas(v).map(m=>[m,m])}]},
    {k:"forma_pagamento", type:"chips", label:"Forma de pagamento", opts:Object.entries(V.MEIOS), none:true},
    {k:"status", type:"chips", label:"Status", opts:Object.entries(V.STATUS_RES).map(([k,s])=>[k,s.nome]), def:"reservada"},
    {k:"codigo", label:"Código de confirmação / localizador"},
    {k:"link", type:"url", label:"Link da reserva", ph:"https://…"},
    {k:"notas", type:"textarea", label:"Observações"}
  ];
}
function ajustarRotulos(F){
  const t = F.get("tipo"); const h = ehHosp(t);
  const rot = (k,txt) => { const w=F.field(k); if(w){ const l=w.querySelector("label"); if(l) l.textContent=txt; } };
  rot("data_ini", h?"Check-in":t==="voo"?"Embarque":t==="carro"?"Retirada":"Data");
  rot("data_fim", h?"Check-out":t==="voo"?"Desembarque":t==="carro"?"Devolução":"Fim (opcional)");
}
V.editarReserva = (v, r, preset) => {
  const novo = !r; const pode = db.podeEditar(v);
  const base = r ? Object.assign({},r) : Object.assign({tipo:"hotel", status:"reservada", moeda:v.moeda}, preset||{});
  const ed = V.editor(novo ? "Nova reserva" : (V.TIPO_RES[r.tipo]||V.TIPO_RES.outro).nome, campos(v), base, {
    somenteLeitura: !pode,
    onChange(k,F){ if(k==="tipo"||k===null) ajustarRotulos(F); },
    validar: o => !o.nome ? "Dê um nome para a reserva." : (o.data_ini && o.data_fim && o.data_fim<o.data_ini) ? "O fim não pode ser antes do início." : (o.link && !V.urlOk(o.link)) ? "O link precisa começar com https://" : null,
    extra: () => {
      const x = el("div");
      if(!novo){
        const d = S_desp(r); if(d) x.append(el("p","hint","💳 Lançada nos gastos: "+V.money(d.valor,d.moeda)+(d.paga?" (paga)":" (pendente)")+". Alterações de valor e status aqui atualizam o lançamento."));
        x.append(el("div","fsec","Comprovantes e vouchers"));
        x.append(V.anexosBox({viagem_id:v.id, reserva_id:r.id, categoria:"reserva", pode}));
      } else x.append(el("p","hint","O valor entra automaticamente nos gastos da viagem. Depois de salvar você pode anexar comprovantes e vouchers."));
      return x;
    },
    botoes: novo ? [] : [V.temCoord(r) ? V.btn("Ver no mapa","",()=>{ store.set("mapaFoco",{t:"r",id:r.id}); V.ir("mapa"); }) : null].filter(Boolean),
    async onSave(o){
      const doc = db.put("reservas", Object.assign({}, r||{viagem_id:v.id}, o));
      await V.vinculo.daReserva(doc);
      V.toast(novo ? "Reserva adicionada" : "Reserva salva");
    },
    onDelete: novo ? null : () => { db.remove("reservas", r.id); V.vinculo.daReserva(Object.assign({},r,{excluido:true})); V.toast("Reserva excluída"); }
  });
  ajustarRotulos(ed.form);
  return ed;
};
const S_desp = r => db.get("despesas", "r-"+r.id);

function item(v, r){
  const t = V.TIPO_RES[r.tipo]||V.TIPO_RES.outro; const st = V.STATUS_RES[r.status]||V.STATUS_RES.reservada;
  const b = el("button","res"+(r.status==="cancelada"?" cancel":"")); b.type="button"; b.onclick=()=>V.editarReserva(v,r);
  const quando = [];
  if(r.data_ini) quando.push(V.dataCurta(r.data_ini)+(r.hora_ini?" "+r.hora_ini:""));
  if(r.data_fim && (r.data_fim!==r.data_ini || r.hora_fim)) quando.push(V.dataCurta(r.data_fim)+(r.hora_fim?" "+r.hora_fim:""));
  const noites = ehHosp(r.tipo) && r.data_ini && r.data_fim ? V.diffDays(r.data_ini, r.data_fim) : 0;
  b.innerHTML = "<span class='ric'>"+t.ic+"</span><span class='rmain'><b>"+esc(r.nome||t.nome)+"</b><small>"+esc(quando.join(" → ")+(noites?" · "+V.plural(noites,"noite"):""))+"</small>"
    + (r.endereco ? "<small>"+esc(r.endereco.split(",").slice(0,2).join(","))+"</small>" : "") + "</span>";
  const lado = el("span","rside");
  lado.append(V.tag(st.nome, st.cls));
  if(r.valor) lado.append(el("small","num",V.money(r.valor, r.moeda||v.moeda)));
  if(r.codigo) lado.append(el("small",null,"#"+r.codigo));
  const n = db.doTrip("documentos",v.id).filter(d=>d.reserva_id===r.id).length; if(n) lado.append(el("small",null,"📎 "+n));
  b.append(lado);
  return b;
}

let filtro = store.get("resFiltro",{g:"",s:""});
V.modulo({id:"reservas", titulo:"Reservas", curto:"Reservas", icone:"reservas", menu:"mais", ordem:40, precisaViagem:true, desc:"Hospedagens, restaurantes, passeios e transporte",
  render(box){
    const v = T.atual(); const pode = db.podeEditar(v);
    box.append(V.cabecalho("Reservas", [pode ? V.btn("+ Reserva","primary sm",()=>V.editarReserva(v,null)) : null]));
    const todas = db.doTrip("reservas", v.id);
    const fb = el("div","filters");
    const chip = (txt, on, fn) => { const b=el("button","chip sm",txt); b.type="button"; b.setAttribute("aria-pressed",String(on)); b.onclick=fn; return b; };
    fb.append(chip("Todas ("+todas.length+")", !filtro.g, ()=>{ filtro.g=""; salvar(); }));
    Object.entries(V.GRUPO_RES).forEach(([g,n]) => { const c = todas.filter(r=>(V.TIPO_RES[r.tipo]||V.TIPO_RES.outro).grupo===g).length; if(c) fb.append(chip(n+" ("+c+")", filtro.g===g, ()=>{ filtro.g=g; salvar(); })); });
    box.append(fb);
    const fs = el("div","filters");
    [["","Qualquer status"]].concat(Object.entries(V.STATUS_RES).map(([k,s])=>[k,s.nome])).forEach(([k,n]) => fs.append(chip(n, filtro.s===k, ()=>{ filtro.s=k; salvar(); })));
    box.append(fs);
    const lst = todas.filter(r => (!filtro.g || (V.TIPO_RES[r.tipo]||V.TIPO_RES.outro).grupo===filtro.g) && (!filtro.s || r.status===filtro.s))
      .sort((a,b)=>((a.data_ini||"9999")+(a.hora_ini||"99")).localeCompare((b.data_ini||"9999")+(b.hora_ini||"99")));
    if(!lst.length){ box.append(V.vazio(todas.length ? "Nenhuma reserva com esses filtros." : "Nenhuma reserva ainda. Cadastre hotéis, Airbnb, restaurantes, passeios e passagens.", pode && !todas.length ? V.btn("Adicionar reserva","primary",()=>V.editarReserva(v,null)) : null)); return; }
    const tot = lst.filter(r=>r.status!=="cancelada" && r.valor).reduce((s,r)=>s+V.fin.vp(S_desp(r)||{valor:0}),0);
    box.append(el("p","cnt",V.plural(lst.length,"reserva")+(tot?" · "+V.money(tot,v.moeda)+" no total":"")));
    const l = el("div","lista"); let ult = null;
    lst.forEach(r => { const g = r.data_ini ? V.dataLonga(r.data_ini) : "Sem data"; if(g!==ult){ ult=g; l.append(el("div","grp",g)); } l.append(item(v,r)); });
    box.append(l);
  }
});
function salvar(){ store.set("resFiltro",filtro); V.render(); }
})();
