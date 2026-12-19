/* Módulo: Conversor de moedas com taxa própria.
   A taxa vem de um exemplo real: "enviei R$ 1.000 pelo Wise e chegaram ARS 360.100". Assim a conversão já inclui
   todas as taxas do serviço. As taxas ficam na viagem (extra.taxas) e valem para todos que participam dela.
   Sem taxa própria, usa a cotação de mercado (Frankfurter), avisando que não inclui taxas. */
(function(){
"use strict";
const V = window.V;
const {el,esc,db,store} = V;
const T = V.trip;

/* ============ Taxas próprias ============ */
// taxas[moeda] = {base:"BRL", pago:1000, recebido:360100, fonte:"Wise", data:"2026-12-19"}
const taxas = v => v ? Object.assign({}, (v.extra && v.extra.taxas) || {}) : store.get("taxas",{});
function gravarTaxa(v, moeda, t){
  if(v){
    const extra = Object.assign({}, v.extra||{}); const tx = Object.assign({}, extra.taxas||{});
    if(t) tx[moeda] = t; else delete tx[moeda];
    extra.taxas = tx; db.put("viagens", Object.assign({}, v, {extra}));
  }else{
    const tx = store.get("taxas",{}); if(t) tx[moeda] = t; else delete tx[moeda]; store.set("taxas",tx); V.render();
  }
}
const principal = v => (v && v.moeda) || "BRL";
// Taxa própria da moeda estrangeira em relação à moeda principal: {porBase: estrangeira por 1 principal, t}
function propria(v, moeda){
  const t = taxas(v)[moeda];
  if(!t || t.base!==principal(v) || !(t.pago>0) || !(t.recebido>0)) return null;
  return {porBase: t.recebido/t.pago, t};
}
// Para as despesas: quanto vale 1 unidade da moeda em moeda principal, já com as taxas (ou null)
V.taxaPropria = (v, moeda) => { const p = propria(v, moeda); return p ? 1/p.porBase : null; };

/* ============ Calculadora ============ */
function avaliar(e){
  const t = (e||"").match(/\d+\.?\d*|\.\d+|[+\-*/]/g) || [];
  while(t.length && /[+\-*/]/.test(t[t.length-1])) t.pop();
  if(!t.length) return 0;
  const a = [Number(t[0])];
  for(let i=1;i<t.length;i+=2){ const op=t[i], n=Number(t[i+1]);
    if(op==="*") a[a.length-1]*=n; else if(op==="/") a[a.length-1] = n===0 ? NaN : a[a.length-1]/n; else a.push(op, n); }
  let r = a[0]; for(let i=1;i<a.length;i+=2) r = a[i]==="+" ? r+a[i+1] : r-a[i+1];
  return isFinite(r) ? r : NaN;
}
const limpo = n => { if(!isFinite(n)) return "0"; const s = String(Math.round(n*1e8)/1e8); return s.includes("e") ? n.toFixed(2) : s; };
// "1234.5*3" → "1.234,5 × 3"
function mostrar(e){
  if(!e) return "0";
  return e.replace(/\d*\.?\d*/g, num => {
    if(!num) return "";
    const [i,d] = num.split("."); const ii = i ? Number(i).toLocaleString("pt-BR") : "0";
    return d===undefined ? ii : ii+","+d;
  }).replace(/\*/g," × ").replace(/\//g," ÷ ").replace(/\+/g," + ").replace(/-/g," − ");
}
const bandeira = c => { if(!c || c.length<2) return "💱"; const A=0x1F1E6; return String.fromCodePoint(A+c.charCodeAt(0)-65, A+c.charCodeAt(1)-65); };
const nomeMoeda = c => (V.MOEDA_MAP[c]||[c,c])[1];

let expr = "", ativo = "est", novo = false; // ativo: "est" (estrangeira) ou "base"
function tecla(k){
  const ultimoNum = () => (expr.match(/(\d*\.?\d*)$/)||["",""])[1];
  if(/^\d$/.test(k)){
    if(novo){ expr=""; novo=false; }
    const u = ultimoNum(); if(u==="0") expr = expr.slice(0,-1);
    if(u.replace(".","").length>=12) return;
    expr += k;
  }else if(k===","){
    if(novo){ expr=""; novo=false; }
    const u = ultimoNum(); if(u.includes(".")) return; expr += u ? "." : "0.";
  }else if("+-*/".includes(k)){
    novo = false;
    if(!expr) return;
    if(/[+\-*/]$/.test(expr)) expr = expr.slice(0,-1);
    else if(expr.endsWith(".")) expr = expr.slice(0,-1);
    expr += k;
  }else if(k==="C"){ expr=""; novo=false; }
  else if(k==="<"){ if(novo){ expr=""; novo=false; } else expr = expr.slice(0,-1); }
  else if(k==="%"){
    const u = ultimoNum(); if(!u) return;
    const antes = expr.slice(0, expr.length-u.length); const op = antes.slice(-1);
    const n = Number(u)/100 * ((op==="+"||op==="-") ? avaliar(antes) : 1);
    expr = antes + limpo(n);
  }else if(k==="="){ if(expr){ expr = limpo(avaliar(expr)); novo = true; } }
}

/* ============ Tela ============ */
function moedaAtual(v){
  const p = principal(v); const salvo = store.get("cambioMoeda:"+(v?v.id:"-"),null);
  if(salvo && salvo!==p) return salvo;
  const daViagem = v ? T.moedas(v).filter(m=>m!==p) : [];
  return daViagem[0] || Object.keys(taxas(v)).find(m=>m!==p) || (p==="USD"?"EUR":"USD");
}
const escolherMoedaAtual = (v,m) => { store.set("cambioMoeda:"+(v?v.id:"-"), m); expr=""; novo=false; V.render(); };

async function escolherMoeda(v){
  const p = principal(v); const tx = taxas(v);
  const lista = [...new Set((v ? T.moedas(v) : []).concat(Object.keys(tx)))].filter(m=>m!==p);
  const ops = lista.map(m => { const pr = propria(v,m);
    return {value:m, html:"<b>"+bandeira(m)+" "+esc(m)+" · "+esc(nomeMoeda(m))+"</b><small>"+(pr ? "Taxa própria: 1 "+esc(p)+" = "+esc(V.numBR(pr.porBase,4))+" "+esc(m) : "Sem taxa própria")+"</small>"}; });
  ops.push({value:"__outra", html:"<b>Outra moeda…</b>"});
  const r = await V.escolher("Converter "+p+" para", ops);
  if(r==="__outra"){
    const r2 = await V.escolher("Outra moeda", V.MOEDAS.filter(m=>m[0]!==p).map(m=>({value:m[0], html:"<b>"+bandeira(m[0])+" "+esc(m[0])+"</b><small>"+esc(m[1])+"</small>"})));
    if(r2) escolherMoedaAtual(v, r2);
  }else if(r) escolherMoedaAtual(v, r);
}

V.editarTaxa = (v, moeda) => {
  const p = principal(v); const atual = taxas(v)[moeda];
  const val = atual && atual.base===p ? atual : {pago:1000, recebido:null, fonte:"", data:V.today()};
  const pode = !v || db.podeEditar(v);
  const campos = [
    {node:el("p","hint","Faça uma simulação no Wise (ou no serviço que vai usar) e copie os valores. A taxa já sai com todas as tarifas incluídas.")},
    {row:[{k:"pago", type:"money", label:"Você envia ("+p+")"},{k:"recebido", type:"money", label:"Chega ("+moeda+")"}]},
    {node:el("div","hint taxaconta")},
    {row:[{k:"fonte", label:"Onde", ph:"Wise, Nomad, casa de câmbio…"},{k:"data", type:"date", label:"Data"}]}
  ];
  const conta = F => { const b = F.el.querySelector(".taxaconta"); if(!b) return; const a=F.get("pago"), c=F.get("recebido");
    b.textContent = a>0 && c>0 ? "1 "+p+" = "+V.numBR(c/a, c/a<10?4:2)+" "+moeda+"  ·  1 "+moeda+" = "+V.numBR(a/c,6)+" "+p : ""; };
  V.editor("Taxa própria · "+moeda, campos, val, {
    somenteLeitura: !pode,
    onChange: (k,F) => conta(F),
    validar: o => !(o.pago>0) ? "Informe quanto você envia." : !(o.recebido>0) ? "Informe quanto chega na moeda "+moeda+"." : null,
    onSave(o){ gravarTaxa(v, moeda, {base:p, pago:o.pago, recebido:o.recebido, fonte:o.fonte||"", data:o.data||V.today()}); V.toast("Taxa salva"); },
    onDelete: atual ? () => { gravarTaxa(v, moeda, null); V.toast("Taxa removida"); } : null
  });
};

V.modulo({id:"cambio", titulo:"Conversor de moedas", curto:"Câmbio", icone:"cambio", menu:"mais", ordem:35, desc:"Calculadora com a sua taxa real (Wise, cartão…)",
  render(box){
    const v = T.atual(); const p = principal(v); const m = moedaAtual(v);
    const pr = propria(v, m);
    let porBase = pr ? pr.porBase : null, mercado = null;
    if(!pr){ const u = V.fx.ultima(p, m); if(u) mercado = porBase = u.v;
      V.fx.taxa(p, m).then(t => { if(t && t!==mercado && box.dataset.mod==="cambio" && moedaAtual(T.atual())===m) V.render(); }); }

    const w = el("div","cambio"); box.append(w);
    const linha = (tipo, code) => {
      const r = el("div","cv-row"+(ativo===tipo?" on":""));
      const b = el("button","cv-moeda"); b.type="button";
      b.innerHTML = "<span class='cv-flag'>"+bandeira(code)+"</span><b>"+esc(code)+"</b>";
      b.setAttribute("aria-label", tipo==="est" ? "Trocar moeda ("+code+")" : "Moeda principal da viagem ("+code+")");
      if(tipo==="est") b.onclick = () => escolherMoeda(v); else b.onclick = () => { if(ativo!=="base") editarOutra(); };
      const val = el("button","cv-val num"); val.type="button"; val.dataset.tipo = tipo;
      val.onclick = () => { if(ativo!==tipo) editarOutra(); };
      r.append(b, val); return r;
    };
    const rEst = linha("est", m), rBase = linha("base", p);
    w.append(rEst, rBase);

    function converter(n){ if(!porBase || isNaN(n)) return null; return ativo==="est" ? n/porBase : n*porBase; }
    function atualizar(){
      const n = avaliar(expr); const c = converter(n);
      const ent = mostrar(expr), sai = c==null ? "—" : V.numBR(c, 2);
      const vEst = rEst.querySelector(".cv-val"), vBase = rBase.querySelector(".cv-val");
      const [a, b2] = ativo==="est" ? [vEst, vBase] : [vBase, vEst];
      a.textContent = ent; b2.textContent = sai;
      [a,b2].forEach(x => x.classList.toggle("longo", x.textContent.length>11));
      vEst.setAttribute("aria-label", "Valor em "+m+": "+vEst.textContent); vBase.setAttribute("aria-label", "Valor em "+p+": "+vBase.textContent);
    }
    const marcar = () => { rEst.classList.toggle("on", ativo==="est"); rBase.classList.toggle("on", ativo==="base"); atualizar(); };
    // ⇅: o mesmo número passa a ser da outra moeda (como nos apps de câmbio)
    function trocar(){ ativo = ativo==="est" ? "base" : "est"; if(expr && !novo) expr = limpo(avaliar(expr)); marcar(); }
    // Tocar no outro valor: passa a editar aquele lado, partindo do valor convertido
    function editarOutra(){ const c = converter(avaliar(expr)); ativo = ativo==="est" ? "base" : "est"; expr = c!=null && expr ? limpo(Math.round(c*100)/100) : ""; novo = true; marcar(); }

    const KEYS = [["C","C","fn"],["<","⌫","fn"],["swap","⇅","fn"],["/","÷","op"],
      ["7"],["8"],["9"],["*","×","op"],["4"],["5"],["6"],["-","−","op"],["1"],["2"],["3"],["+","+","op"],["%","%","fn"],["0"],[",",","],["=","=","op"]];
    const kp = el("div","cv-keys");
    KEYS.forEach(([k,t,c]) => { const b=el("button","cv-k"+(c?" "+c:""), t||k); b.type="button";
      b.setAttribute("aria-label", {C:"Limpar","<":"Apagar",swap:"Inverter","/":"Dividir","*":"Multiplicar","-":"Menos","+":"Mais","=":"Igual","%":"Porcentagem",",":"Vírgula"}[k]||k);
      b.onclick = () => { if(k==="swap") trocar(); else { tecla(k); atualizar(); } }; kp.append(b); });
    w.append(kp);

    const rod = el("div","cv-rod");
    const tx = el("div","cv-taxa");
    if(porBase){
      tx.append(el("b",null,"1 "+p+" = "+V.numBR(porBase, porBase<10?4:2)+" "+m));
      tx.append(el("small",null,"1 "+m+" = "+V.numBR(1/porBase, 1/porBase<1?4:2)+" "+p));
    }else tx.append(el("b",null,"Sem taxa para "+m));
    const lk = el("button","linkbtn"); lk.type="button";
    lk.textContent = pr ? "Taxa própria"+(pr.t.fonte?" · "+pr.t.fonte:"")+(pr.t.data?" · "+V.dataBR(pr.t.data):"") : mercado ? "Cotação de mercado (sem taxas) · definir taxa própria" : "Definir taxa própria";
    lk.onclick = () => V.editarTaxa(v, m);
    tx.append(lk);
    rod.append(tx); w.append(rod);

    // Tabela rápida para comparar preços
    if(porBase){
      const pref = porBase>=1;
      const bases = pref ? [1,5,10,20,50,100,200,500] : [1,2,5,10,20,50,100,200];
      const mult = Math.pow(10, Math.max(0, Math.floor(Math.log10(porBase))-1));
      const det = el("details","card cv-tab"); det.open = store.get("cambioTabela",false);
      det.addEventListener("toggle", () => store.set("cambioTabela", det.open));
      det.append(el("summary",null,"Tabela rápida "+m+" → "+p));
      const g = el("div","cv-grid");
      bases.map(n => n*mult).forEach(n => { g.append(el("span","num",V.numBR(n,0)+" "+m), el("span","num",V.money(n/porBase, p))); });
      det.append(g); w.append(det);
    }
    if(!v) w.append(el("p","hint","Sem viagem escolhida: as taxas ficam só neste aparelho."));
    atualizar();
  }
});
})();
