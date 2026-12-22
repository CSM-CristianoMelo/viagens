/* Módulo: Checklist da viagem e catálogo de itens pré-cadastrados */
(function(){
"use strict";
const V = window.V;
const {el,esc,db,store} = V;
const T = V.trip;
const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
const GERAL = "Geral", SEM = "__sem", NOVA = "__nova";
const igual = (a,b) => V.normTxt(a).trim()===V.normTxt(b).trim();
const porNome = (a,b) => (a.nome||"").localeCompare(b.nome||"","pt-BR");
const chip = (txt, on, fn) => { const b=el("button","chip sm",txt); b.type="button"; b.setAttribute("aria-pressed",String(on)); b.onclick=fn; return b; };

/* ============ Regras ============ */
const categorias = () => db.all("categorias").sort((a,b)=>(a.ordem||0)-(b.ordem||0) || porNome(a,b));
const catsDe = it => { const ids = Array.isArray(it.categorias) ? it.categorias : []; return categorias().filter(c=>ids.includes(c.id)); }; // ignora categorias já excluídas
const rotulo = c => (c.icone ? c.icone+" " : "")+c.nome;
const podeCatalogo = () => V.podeCriarViagem(); // quem tem acesso ao app (trips_equipe)
const doFiltro = (it, f) => !f || (f===SEM ? !catsDe(it).length : catsDe(it).some(c=>c.id===f));
const itensDa = v => db.doTrip("checklist", v.id);
const progresso = v => { const l=itensDa(v), n=l.filter(i=>i.feito).length; return {total:l.length, feitos:n, pct:l.length ? Math.round(n/l.length*100) : 0}; };
const naViagem = (v, it) => itensDa(v).some(i => i.item_id===it.id || igual(i.nome,it.nome));
// Listas da viagem, na ordem das categorias; as criadas à mão vêm depois e "Geral" fica no fim
function ordenarListas(nomes){
  const pos = n => { if(!n) return 1e9; const k=categorias().findIndex(c=>igual(c.nome,n)); return k<0 ? 1e6 : k; };
  return [...new Set(nomes)].sort((a,b)=>pos(a)-pos(b) || a.localeCompare(b,"pt-BR"));
}
const listasDa = v => ordenarListas(itensDa(v).map(i=>i.lista||""));
const icLista = n => { const c=categorias().find(c=>igual(c.nome,n)); return c && c.icone ? c.icone+" " : ""; };
function proximaOrdem(v){ return itensDa(v).reduce((m,i)=>Math.max(m,i.ordem||0),0)+10; }

V.resumoChecklist = v => {
  const p = progresso(v); const w = el("div");
  const b = el("button","prox"); b.type="button";
  b.innerHTML = "<span>🎒</span><b>"+(p.total ? p.feitos+" de "+V.plural(p.total,"item pronto","itens prontos") : "Montar o checklist")+"</b><small>"+(p.total ? p.pct+"% concluído" : "Malas, documentos, camping e o que mais precisar")+"</small>";
  b.onclick = () => { if(T.id()!==v.id) T.set(v.id); V.ir("checklist"); };
  w.append(b); if(p.total) w.append(V.barra(p.pct,"ok"));
  return w;
};

/* ============ Item da viagem ============ */
V.editarItemChecklist = (v, item) => {
  const pode = db.podeEditar(v);
  const nomes = ordenarListas(listasDa(v).concat(categorias().map(c=>c.nome)).filter(Boolean));
  const botoes = [];
  if(pode && podeCatalogo() && !db.all("itens").some(i=>i.id===item.item_id || igual(i.nome,item.nome)))
    botoes.push(V.btn("Salvar no catálogo","",()=>{ const c=categorias().find(c=>igual(c.nome,item.lista||"")); editarItem(null,{nome:item.nome, categorias:c?[c.id]:[]}); }));
  V.editor("Item do checklist", [
    {k:"nome", label:"Item", big:true},
    {k:"lista", type:"select", label:"Lista", opts:[["",GERAL]].concat(nomes.map(n=>[n,icLista(n)+n]),[[NOVA,"+ Nova lista…"]])},
    {k:"nova", label:"Nome da nova lista", ph:"Ex.: Mala das crianças", show:o=>o.lista===NOVA},
    {k:"qtd", type:"int", label:"Quantidade"},
    {k:"notas", type:"textarea", label:"Observações"}
  ], Object.assign({}, item, {qtd:item.qtd||1}), {
    somenteLeitura: !pode, botoes,
    validar: o => !o.nome ? "Escreva o nome do item." : o.lista===NOVA && !o.nova ? "Dê um nome para a nova lista." : o.qtd!=null && o.qtd<1 ? "A quantidade precisa ser pelo menos 1." : null,
    onSave(o){ const lista = o.lista===NOVA ? o.nova : o.lista; db.put("checklist", Object.assign({}, db.get("checklist",item.id)||item, {nome:o.nome, lista, qtd:o.qtd||1, notas:o.notas})); V.toast("Item salvo"); },
    onDelete(){ db.remove("checklist", item.id); V.toast("Item excluído"); }
  });
};

/* ============ Escolher itens do catálogo ============ */
function escolherItens(v, filtroInicial){
  let f = filtroInicial||"", q = ""; const sel = new Map(); // id do item → lista em que vai entrar
  const box = el("div");
  const busca = el("input","busca"); busca.type="search"; busca.placeholder="Buscar item…"; busca.setAttribute("aria-label","Buscar item");
  const filtros = el("div","filters"), topo = el("div","grp"), lst = el("div","lista"), acts = el("div","actions sticky");
  const ok = V.btn("Adicionar","primary",()=>{
    let ordem = proximaOrdem(v);
    sel.forEach((lista,id) => { const it=db.get("itens",id); if(!it || naViagem(v,it)) return; db.put("checklist",{viagem_id:v.id, nome:it.nome, lista, qtd:1, feito:false, item_id:it.id, ordem, notas:it.notas||""},true); ordem+=10; });
    const n = sel.size; s.close(); V.emit("change",{c:"checklist"}); V.agendarSync(); V.toast(V.plural(n,"item adicionado","itens adicionados"));
  });
  acts.append(ok); box.append(busca, filtros, topo, lst, acts);
  // A lista na viagem é a categoria filtrada; sem filtro, a primeira categoria do item
  const listaPara = it => { const cs=catsDe(it); const c=cs.find(c=>c.id===f)||cs[0]; return c ? c.nome : ""; };
  const contar = () => { ok.disabled=!sel.size; ok.textContent = sel.size ? "Adicionar "+V.plural(sel.size,"item","itens") : "Selecione os itens"; };
  function draw(){
    const todos = db.all("itens").sort(porNome);
    filtros.innerHTML = ""; filtros.append(chip("Todos", !f, ()=>{ f=""; draw(); }));
    categorias().forEach(c => { const n=todos.filter(i=>doFiltro(i,c.id)).length; if(n) filtros.append(chip(rotulo(c)+" ("+n+")", f===c.id, ()=>{ f=c.id; draw(); })); });
    if(todos.some(i=>doFiltro(i,SEM))) filtros.append(chip("Sem categoria", f===SEM, ()=>{ f=SEM; draw(); }));
    const vis = todos.filter(i => doFiltro(i,f) && V.normTxt(i.nome).includes(V.normTxt(q.trim())));
    const livres = vis.filter(i=>!naViagem(v,i));
    topo.innerHTML = ""; topo.append(el("span",null,V.plural(vis.length,"item","itens")));
    if(livres.length){
      const tudo = livres.every(i=>sel.has(i.id)); const b = el("button","linkbtn", tudo ? "Desmarcar todos" : "Selecionar todos"); b.type="button";
      b.onclick = () => { livres.forEach(i => { if(tudo) sel.delete(i.id); else if(!sel.has(i.id)) sel.set(i.id, listaPara(i)); }); draw(); }; topo.append(b);
    }
    lst.innerHTML = "";
    vis.forEach(i => {
      const ja = naViagem(v,i); const l = el("label","pick"+(ja?" ja":"")); const c = el("input"); c.type="checkbox"; c.checked=ja||sel.has(i.id); c.disabled=ja;
      const t = el("span"); t.append(el("b",null,i.nome)); const sub = ja ? "Já está no checklist" : catsDe(i).map(c=>c.nome).join(", "); if(sub) t.append(el("small",null,sub));
      c.onchange = () => { if(c.checked) sel.set(i.id, listaPara(i)); else sel.delete(i.id); draw(); };
      l.append(c,t); lst.append(l);
    });
    if(!vis.length) lst.append(el("p","hint", todos.length ? "Nenhum item com esse filtro." : podeCatalogo() ? "O catálogo ainda está vazio. Os itens aparecem depois da primeira sincronização, ou cadastre os seus em Catálogo de itens." : "O catálogo de itens só aparece para quem tem acesso ao app."));
    contar();
  }
  busca.oninput = () => { q=busca.value; draw(); };
  draw();
  const s = V.sheet("Catálogo de itens", box);
}

/* ============ Tela do checklist ============ */
let ver = "tudo", rascunho = "", listaNova = "";
V.on("trip", () => { rascunho=""; listaNova=""; });
function adicionar(v, nome){
  nome = nome.trim(); if(!nome) return;
  const igualNaLista = itensDa(v).find(i=>igual(i.nome,nome) && igual(i.lista||"",listaNova));
  if(igualNaLista){ V.toast("“"+igualNaLista.nome+"” já está nesta lista"); return; }
  const it = db.all("itens").find(i=>igual(i.nome,nome));
  rascunho = "";
  db.put("checklist",{viagem_id:v.id, nome, lista:listaNova, qtd:1, feito:false, item_id:it?it.id:null, ordem:proximaOrdem(v), notas:""});
}
function linha(v, i, pode){
  const d = el("div","ckit"+(i.feito?" done":""));
  const ck = el("button","ck"); ck.type="button"; ck.innerHTML="<i>"+CHECK+"</i>"; ck.disabled=!pode; ck.setAttribute("role","checkbox"); ck.setAttribute("aria-checked",String(!!i.feito)); ck.setAttribute("aria-label",i.nome);
  ck.onclick = () => db.put("checklist", Object.assign({},i,{feito:!i.feito}));
  const b = el("button","body"); b.type="button"; b.innerHTML="<b>"+esc(i.nome)+(i.qtd>1?" <span class='tag'>× "+i.qtd+"</span>":"")+"</b>"+(i.notas?"<small>"+esc(i.notas)+"</small>":"");
  b.onclick = () => V.editarItemChecklist(v,i);
  d.append(ck,b); return d;
}
V.modulo({id:"checklist", titulo:"Checklist", icone:"checklist", menu:"mais", ordem:35, precisaViagem:true, desc:"O que levar e providenciar para a viagem",
  render(box){
    const v = T.atual(), pode = db.podeEditar(v), todos = itensDa(v), p = progresso(v);
    box.append(V.cabecalho("Checklist", [pode ? V.btn("+ Do catálogo","primary sm",()=>escolherItens(v)) : null]));
    if(todos.length){
      box.append(el("p","cnt",p.feitos+" de "+V.plural(p.total,"item pronto","itens prontos")+" · "+p.pct+"%"), V.barra(p.pct,"ok"));
      box.append(V.segmentos([["tudo","Tudo"],["falta","Falta ("+(p.total-p.feitos)+")"],["feito","Pronto ("+p.feitos+")"]], ver, x=>{ ver=x; V.render(); }));
    }
    if(pode){
      const f = el("form","ckadd"); const r = el("div","addrow"); const i = el("input"); i.id="ckNovo"; i.placeholder="Adicionar outro item"; i.setAttribute("aria-label","Adicionar outro item"); i.value=rascunho; i.autocomplete="off"; i.enterKeyHint="done";
      i.oninput = () => { rascunho=i.value; };
      const b = V.btn("Adicionar","sm"); b.type="submit"; r.append(i,b);
      const s = el("select","sel"); s.setAttribute("aria-label","Lista do novo item");
      ordenarListas(listasDa(v).concat(categorias().map(c=>c.nome), listaNova ? [listaNova] : []).filter(Boolean)).forEach(n=>s.append(new Option("Na lista: "+icLista(n)+n,n)));
      s.prepend(new Option("Na lista: "+GERAL,"")); s.append(new Option("+ Nova lista…",NOVA)); s.value=listaNova;
      s.onchange = () => {
        if(s.value!==NOVA){ listaNova=s.value; return; }
        s.value=listaNova;
        V.editor("Nova lista",[{k:"nome",label:"Nome da lista",ph:"Ex.: Mala das crianças",big:true,autofocus:true}],{},{salvar:"Usar esta lista", validar:o=>o.nome?null:"Dê um nome para a lista.", onSave(o){ listaNova=o.nome; setTimeout(V.render,0); }});
      };
      f.append(r,s); f.onsubmit = e => { e.preventDefault(); adicionar(v,i.value); };
      box.append(f);
    }
    if(!todos.length){ box.append(V.vazio("Nada no checklist ainda. Escolha itens do catálogo por categoria, como Camping ou Praia, ou escreva os seus.", pode ? V.btn("Escolher do catálogo","primary",()=>escolherItens(v)) : null)); return; }
    const vis = todos.filter(i => ver==="tudo" || (ver==="feito")===!!i.feito);
    if(!vis.length) box.append(el("p","empty", ver==="falta" ? "Tudo pronto! 🎉" : "Nenhum item marcado ainda."));
    const l = el("div","lista");
    listasDa(v).forEach(n => {
      const its = vis.filter(i=>(i.lista||"")===n).sort((a,b)=>(a.ordem||0)-(b.ordem||0) || porNome(a,b)); if(!its.length) return;
      const da = todos.filter(i=>(i.lista||"")===n);
      const g = el("div","grp"); g.append(el("span",null,icLista(n)+(n||GERAL)), el("span","num",da.filter(i=>i.feito).length+"/"+da.length)); l.append(g);
      its.forEach(i=>l.append(linha(v,i,pode)));
    });
    box.append(l);
    if(pode && p.feitos){
      const a = el("div","actions"); a.style.marginTop="16px";
      a.append(V.armar(V.btn("Desmarcar tudo","sm"),"Desmarcar tudo","Confirmar",()=>{ itensDa(v).filter(i=>i.feito).forEach(i=>db.put("checklist",Object.assign({},i,{feito:false}),true)); V.emit("change",{c:"checklist"}); V.agendarSync(); }));
      box.append(a);
    }
  }
});

/* ============ Catálogo ============ */
function editarItem(it, preset){
  V.editor(it ? "Item do catálogo" : "Novo item do catálogo", [
    {k:"nome", label:"Item", ph:"Ex.: Lanterna", big:true, autofocus:true},
    {k:"categorias", type:"multichips", label:"Categorias (nenhuma, uma ou várias)", opts:()=>categorias().map(c=>[c.id,esc(rotulo(c))])},
    {k:"notas", type:"textarea", label:"Observações", help:"Vão junto quando o item é colocado em uma viagem."}
  ], it || preset || {}, {
    validar: o => !o.nome ? "Escreva o nome do item." : db.all("itens").some(i=>i.id!==(it&&it.id) && igual(i.nome,o.nome)) ? "Já existe um item no catálogo com esse nome." : null,
    onSave(o){ const vivas = new Set(categorias().map(c=>c.id)); db.put("itens", Object.assign({}, it||{}, o, {categorias:o.categorias.filter(id=>vivas.has(id))})); V.toast("Item salvo"); },
    onDelete: it ? () => { db.remove("itens", it.id); V.toast("Item excluído do catálogo. As viagens não mudam."); } : null
  });
}
function editarCategoria(c){
  V.editor(c ? "Categoria" : "Nova categoria", [
    {k:"nome", label:"Nome da categoria", ph:"Ex.: Pescaria", big:true, autofocus:true},
    {k:"icone", label:"Ícone (um emoji, opcional)", ph:"🎣"}
  ], c || {}, {
    validar: o => !o.nome ? "Dê um nome para a categoria." : categorias().some(x=>x.id!==(c&&c.id) && igual(x.nome,o.nome)) ? "Já existe uma categoria com esse nome." : null,
    onSave(o){ const d = db.put("categorias", Object.assign({}, c||{ordem:categorias().reduce((m,x)=>Math.max(m,x.ordem||0),0)+10}, o)); filtroCat = d.id; store.set("itensFiltro",filtroCat); V.toast("Categoria salva"); },
    onDelete: c ? () => { filtroCat=""; store.set("itensFiltro",""); db.remove("categorias", c.id); V.toast("Categoria excluída. Os itens continuam no catálogo."); } : null
  });
}
let filtroCat = store.get("itensFiltro",""), buscaCat = "";
V.modulo({id:"itens", titulo:"Catálogo de itens", icone:"itens", menu:"mais", ordem:36, desc:"Itens pré-cadastrados e categorias do checklist",
  render(box){
    const pode = podeCatalogo(); const todos = db.all("itens").sort(porNome);
    if(filtroCat && filtroCat!==SEM && !db.get("categorias",filtroCat)) filtroCat="";
    box.append(V.cabecalho("Catálogo de itens", pode ? [V.btn("+ Categoria","sm",()=>editarCategoria(null)), V.btn("+ Item","primary sm",()=>editarItem(null,{categorias:filtroCat && filtroCat!==SEM ? [filtroCat] : []}))] : []));
    if(!pode){ box.append(el("p","hint","O catálogo de itens só aparece para quem tem acesso ao app.")); return; }
    const usar = f => { filtroCat=f; store.set("itensFiltro",f); V.render(); };
    const i = el("input","busca"); i.type="search"; i.id="itBusca"; i.placeholder="Buscar item…"; i.setAttribute("aria-label","Buscar item"); i.value=buscaCat; box.append(i);
    const fs = el("div","filters"); fs.append(chip("Todos ("+todos.length+")", !filtroCat, ()=>usar("")));
    categorias().forEach(c => fs.append(chip(rotulo(c)+" ("+todos.filter(x=>doFiltro(x,c.id)).length+")", filtroCat===c.id, ()=>usar(c.id))));
    fs.append(chip("Sem categoria ("+todos.filter(x=>doFiltro(x,SEM)).length+")", filtroCat===SEM, ()=>usar(SEM)));
    box.append(fs);
    const cat = filtroCat && filtroCat!==SEM ? db.get("categorias",filtroCat) : null;
    if(cat){ const e=el("button","linkbtn","Editar categoria “"+cat.nome+"”"); e.type="button"; e.onclick=()=>editarCategoria(cat); box.append(e); }
    const l = el("div","lista"); l.style.marginTop="8px"; box.append(l);
    const draw = () => {
      l.innerHTML = ""; const vis = todos.filter(x=>doFiltro(x,filtroCat) && V.normTxt(x.nome).includes(V.normTxt(buscaCat.trim())));
      vis.forEach(x => { const b=el("button","escolha"); b.type="button"; const cs=catsDe(x).map(rotulo).join(" · "); b.innerHTML="<b>"+esc(x.nome)+"</b><small>"+esc(cs||"Sem categoria")+"</small>"; b.onclick=()=>editarItem(x); l.append(b); });
      if(!vis.length) l.append(el("p","hint", todos.length ? "Nenhum item aqui." : "Nenhum item cadastrado ainda."));
    };
    i.oninput = () => { buscaCat=i.value; draw(); }; draw();
  }
});
})();
