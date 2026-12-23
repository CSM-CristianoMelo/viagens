/* Módulo: Documentos e arquivos (passaportes, vistos, seguros, passagens, vouchers, ingressos) + anexos usados pelos outros módulos */
(function(){
"use strict";
const V = window.V;
const {el,esc,db,store,S} = V;
const T = V.trip;
const MAX = 25*1024*1024;

const icone = d => (V.CAT_DOC[d.categoria]||V.CAT_DOC.outro).ic;
const ehImg = d => (d.arquivo_tipo||"").startsWith("image/");

// Escolhe um arquivo e devolve {file} (ou null)
function escolherArquivo(aceita, camera){
  return new Promise(res => { const i=el("input"); i.type="file"; i.accept=aceita||"image/*,application/pdf,.doc,.docx,.xls,.xlsx,.txt,.pkpass"; if(camera) i.capture="environment";
    i.onchange=()=>res(i.files[0]||null); i.click(); });
}
async function anexar(doc, file){
  if(!file) return doc;
  if(file.size > MAX){ V.toast("Arquivo maior que 25 MB"); return null; }
  if(doc.arquivo) V.files.apagar(doc.arquivo);
  const path = V.files.caminho(doc, file.name);
  await V.files.salvar(path, file);
  return Object.assign(doc, {arquivo:path, arquivo_nome:file.name, arquivo_tipo:file.type||"", arquivo_tam:file.size});
}

/* ---- Editor de documento ---- */
function campos(v){
  const vs = T.lista(true);
  return [
    {k:"nome", label:"Nome", ph:"Ex.: Passaporte da Ana", big:true, autofocus:true},
    {k:"categoria", type:"chips", label:"Categoria", opts:Object.entries(V.CAT_DOC).map(([k,c])=>[k,c.ic+" "+c.nome]), def:"outro"},
    {k:"viagem_id", type:"select", label:"Pertence a", opts:[["","Todas as viagens (passaporte, RG…)"]].concat(vs.map(x=>[x.id,"Viagem: "+(x.nome||"")]))},
    {row:[{k:"pessoa", label:"De quem", ph:"Nome"},{k:"numero", label:"Número"}]},
    {k:"validade", type:"date", label:"Validade"},
    {k:"link", type:"url", label:"Link", ph:"https://…"},
    {k:"notas", type:"textarea", label:"Observações"},
    {k:"importante", type:"check", label:"Importante: acesso rápido e guardado no aparelho para ver sem internet"}
  ];
}
V.editarDocumento = (doc, preset) => {
  const novo = !doc; const v = T.atual();
  let arquivoNovo = null;
  const base = doc ? Object.assign({},doc) : Object.assign({categoria:"outro", viagem_id: v ? v.id : "", importante:false}, preset||{});
  const vDoc = base.viagem_id ? db.get("viagens", base.viagem_id) : null;
  const pode = !vDoc || db.podeEditar(vDoc);
  const ed = V.editor(novo ? "Novo documento" : (doc.nome||"Documento"), campos(v), base, {
    somenteLeitura: !pode,
    validar: o => !o.nome && !arquivoNovo && !base.arquivo ? "Dê um nome ou escolha um arquivo." : (o.link && !V.urlOk(o.link)) ? "O link precisa começar com https://" : null,
    extra: () => {
      const x = el("div"); x.append(el("div","fsec","Arquivo"));
      const info = el("div","arqinfo");
      const draw = () => { info.innerHTML = "";
        if(arquivoNovo) info.append(el("span",null,"📎 "+arquivoNovo.name+" ("+V.tamTxt(arquivoNovo.size)+") · será enviado ao salvar"));
        else if(base.arquivo){ const b=V.btn("📎 "+(base.arquivo_nome||"arquivo")+" ("+V.tamTxt(base.arquivo_tam)+")","sm",()=>V.abrirArquivo(base)); info.append(b); }
        else info.append(el("span","hint","Nenhum arquivo. Escolha PDF, foto ou outro documento (até 25 MB)."));
      };
      draw(); x.append(info);
      if(pode){ const a=el("div","actions");
        a.append(V.btn("Escolher arquivo","sm",async()=>{ const f=await escolherArquivo(); if(f){ if(f.size>MAX){ V.toast("Arquivo maior que 25 MB"); return; } arquivoNovo=f; if(!ed.form.get("nome")) ed.form.set("nome", f.name.replace(/\.[^.]+$/,"")); draw(); } }));
        a.append(V.btn("Tirar foto","sm",async()=>{ const f=await escolherArquivo("image/*",true); if(f){ arquivoNovo=f; if(!ed.form.get("nome")) ed.form.set("nome","Foto "+V.dataBR(V.today())); draw(); } }));
        x.append(a); }
      const lig = [];
      if(base.reserva_id){ const r=db.get("reservas",base.reserva_id); if(r) lig.push("reserva “"+r.nome+"”"); }
      if(base.atividade_id){ const a=db.get("atividades",base.atividade_id); if(a) lig.push("atividade “"+a.nome+"”"); }
      if(base.despesa_id){ const d=db.get("despesas",base.despesa_id); if(d) lig.push("despesa “"+d.descricao+"”"); }
      if(lig.length) x.append(el("p","hint","Anexado à "+lig.join(", ")+"."));
      if(base.criado_por) x.append(el("p","hint","Adicionado por "+base.criado_por+"."));
      return x;
    },
    async onSave(o){
      if(!o.viagem_id) o.viagem_id = null;
      let d = Object.assign({}, doc||{id:V.newId(), dono:db.eu()||"local"}, base.reserva_id!==undefined?{reserva_id:base.reserva_id, atividade_id:base.atividade_id, despesa_id:base.despesa_id}:{}, o);
      if(!d.nome && arquivoNovo) d.nome = arquivoNovo.name;
      if(doc && doc.arquivo && (doc.viagem_id||null)!==(d.viagem_id||null) && !arquivoNovo){ V.toast("Para mudar de viagem um documento com arquivo, envie o arquivo de novo."); d.viagem_id = doc.viagem_id; }
      if(arquivoNovo){ const r = await anexar(d, arquivoNovo); if(!r) return false; d = r; }
      db.put("documentos", d); V.toast(novo ? "Documento salvo" : "Alterações salvas");
    },
    onDelete: novo ? null : () => { if(doc.arquivo) V.files.apagar(doc.arquivo); db.remove("documentos", doc.id); V.toast("Documento excluído"); }
  });
  return ed;
};

/* ---- Caixa de anexos (usada em atividades, reservas e despesas) ---- */
V.anexosBox = opts => {
  const box = el("div","anexos");
  const filtro = d => (opts.atividade_id && d.atividade_id===opts.atividade_id) || (opts.reserva_id && d.reserva_id===opts.reserva_id) || (opts.despesa_id && d.despesa_id===opts.despesa_id);
  const draw = () => {
    box.innerHTML = "";
    const lst = db.doTrip("documentos", opts.viagem_id).filter(filtro);
    lst.forEach(d => { const r=el("div","anexo"); const b=el("button","linkbtn",icone(d)+" "+(d.nome||d.arquivo_nome||"anexo")); b.type="button"; b.onclick=()=> d.arquivo ? V.abrirArquivo(d) : (d.link && window.open(d.link,"_blank","noopener")); r.append(b);
      if(V.files.pendente(d.arquivo)) r.append(V.tag("enviando"));
      if(opts.pode){ const x=el("button","x sm","✕"); x.type="button"; x.setAttribute("aria-label","Remover anexo"); x.onclick=()=>{ if(d.arquivo) V.files.apagar(d.arquivo); db.remove("documentos",d.id); draw(); }; r.append(x); }
      box.append(r); });
    if(!lst.length) box.append(el("p","hint","Nenhum anexo."));
    if(opts.pode){
      const a = el("div","actions");
      a.append(V.btn("+ Arquivo","sm",async()=>{ const f=await escolherArquivo(); if(!f) return; let d={id:V.newId(), viagem_id:opts.viagem_id, dono:db.eu()||"local", nome:f.name.replace(/\.[^.]+$/,""), categoria:opts.categoria||"outro", atividade_id:opts.atividade_id||null, reserva_id:opts.reserva_id||null, despesa_id:opts.despesa_id||null, importante:false};
        d = await anexar(d,f); if(!d) return; db.put("documentos", d, true); V.agendarSync(); draw(); V.toast("Anexado"); }));
      a.append(V.btn("+ Foto","sm",async()=>{ const f=await escolherArquivo("image/*",true); if(!f) return; let d={id:V.newId(), viagem_id:opts.viagem_id, dono:db.eu()||"local", nome:"Foto "+V.dataBR(V.today()), categoria:opts.categoria||"outro", atividade_id:opts.atividade_id||null, reserva_id:opts.reserva_id||null, despesa_id:opts.despesa_id||null, importante:false};
        d = await anexar(d,f); if(!d) return; db.put("documentos", d, true); V.agendarSync(); draw(); V.toast("Foto anexada"); }));
      box.append(a);
    }
  };
  draw();
  return box;
};

/* ---- Tela ---- */
function cartao(d){
  const b = el("button","doc"); b.type="button"; b.onclick = () => V.editarDocumento(d);
  const venc = d.validade && d.validade < V.today(); const perto = d.validade && !venc && V.diffDays(V.today(), d.validade) < 180;
  b.innerHTML = "<span class='dic'>"+icone(d)+"</span><span class='dmain'><b>"+esc(d.nome||d.arquivo_nome||"Documento")+"</b><small>"
    + esc([d.pessoa, d.numero, d.validade ? "validade "+V.dataBR(d.validade) : "", d.arquivo ? V.tamTxt(d.arquivo_tam) : d.link ? "link" : ""].filter(Boolean).join(" · ")) + "</small></span>";
  const side = el("span","rside");
  if(d.importante) side.append(V.tag("★ offline","acc"));
  if(venc) side.append(V.tag("Vencido","late")); else if(perto) side.append(V.tag("Vence logo","today"));
  if(d.arquivo && V.files.pendente(d.arquivo)) side.append(V.tag("Não enviado"));
  b.append(side);
  if(d.arquivo){ const ab = el("span","abrir","Abrir"); ab.onclick = e => { e.stopPropagation(); V.abrirArquivo(d); }; b.append(ab); }
  return b;
}
let escopo = store.get("docEscopo","viagem"), q = "";
V.modulo({id:"docs", titulo:"Documentos", curto:"Docs", icone:"docs", menu:"mais", ordem:50, desc:"Passaportes, vistos, seguros, passagens e vouchers",
  render(box){
    const v = T.atual();
    box.append(V.cabecalho("Documentos", [V.btn("+ Documento","primary sm",()=>V.editarDocumento(null))]));
    const todos = db.all("documentos");
    const imp = todos.filter(d => d.importante && (!d.viagem_id || (v && d.viagem_id===v.id)));
    if(imp.length){
      const c = el("div","card"); c.append(el("h2",null,"★ Acesso rápido"));
      const g = el("div","quick"); imp.forEach(d => { const b=el("button","qdoc"); b.type="button"; b.innerHTML="<span>"+icone(d)+"</span><b>"+esc(d.nome||"")+"</b>"; b.onclick=()=> d.arquivo ? V.abrirArquivo(d) : V.editarDocumento(d); g.append(b); });
      c.append(g); c.append(el("p","hint","Esses ficam guardados no aparelho e abrem sem internet (depois de sincronizados uma vez).")); box.append(c);
    }
    const ops = [["viagem", v ? "Desta viagem" : "Viagem"],["pessoais","Sem viagem"],["todos","Todos"]];
    box.append(V.segmentos(ops, escopo, x=>{ escopo=x; store.set("docEscopo",x); V.render(); }));
    const busca = el("input","busca"); busca.type="search"; busca.placeholder="Buscar documento"; busca.value=q; busca.oninput=()=>{ q=busca.value; desenhar(); }; box.append(busca);
    const lst = el("div"); box.append(lst);
    function desenhar(){
      lst.innerHTML = "";
      const nq = V.normTxt(q);
      const docs = todos.filter(d => escopo==="todos" ? true : escopo==="pessoais" ? !d.viagem_id : (v && d.viagem_id===v.id))
        .filter(d => !nq || V.normTxt([d.nome,d.pessoa,d.numero,d.notas,d.arquivo_nome,(V.CAT_DOC[d.categoria]||{}).nome].join(" ")).includes(nq));
      if(!docs.length){ lst.append(V.vazio(todos.length ? "Nenhum documento aqui." : "Guarde aqui passaportes, vistos, seguro viagem, passagens, cartões de embarque, comprovantes e ingressos.")); return; }
      Object.keys(V.CAT_DOC).forEach(cat => {
        const ds = docs.filter(d => (V.CAT_DOC[d.categoria]?d.categoria:"outro")===cat).sort((a,b)=>(a.nome||"").localeCompare(b.nome||"","pt-BR"));
        if(!ds.length) return;
        lst.append(el("div","grp",V.CAT_DOC[cat].ic+" "+V.CAT_DOC[cat].nome+" · "+ds.length));
        ds.forEach(d => lst.append(cartao(d)));
      });
    }
    desenhar();
  }
});
})();
