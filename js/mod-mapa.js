/* Módulo: Mapa interativo (Leaflet + OpenStreetMap; rotas pelo OSRM) */
(function(){
"use strict";
const V = window.V;
const {el,esc,db,store} = V;
const T = V.trip;

const GRUPOS = {
  hospedagem:{nome:"Hospedagens",ic:"🏨",cor:"#8a4fc7"}, restaurante:{nome:"Restaurantes",ic:"🍽️",cor:"#c25a12"},
  atracao:{nome:"Atrações e passeios",ic:"🏛️",cor:"#2f6fd0"}, transporte:{nome:"Transporte",ic:"🚉",cor:"#0f8a9c"},
  compras:{nome:"Compras",ic:"🛍️",cor:"#b8326a"}, outro:{nome:"Outros",ic:"⭐",cor:"#a15c00"}
};
const daAtiv = {passeio:"atracao",alimentacao:"restaurante",transporte:"transporte",compras:"compras",hospedagem:"hospedagem",descanso:"outro",outros:"outro"};
const daRes = {hosp:"hospedagem",rest:"restaurante",pass:"atracao",transp:"transporte",outro:"outro"};

function pontos(v){
  const out = [];
  db.doTrip("atividades", v.id).filter(V.temCoord).forEach(a => out.push({t:"a", id:a.id, o:a, nome:a.nome, g:daAtiv[a.categoria]||"outro", ic:(V.CAT_ATIV[a.categoria]||V.CAT_ATIV.outros).ic, sub:(a.data?"Dia "+(T.dias(v).indexOf(a.data)+1)+(a.hora_ini?" · "+a.hora_ini:""):"Roteiro"), data:a.data, lat:+a.lat, lng:+a.lng, endereco:a.endereco, done:a.concluida}));
  db.doTrip("reservas", v.id).filter(r=>V.temCoord(r) && r.status!=="cancelada").forEach(r => { const t=V.TIPO_RES[r.tipo]||V.TIPO_RES.outro; out.push({t:"r", id:r.id, o:r, nome:r.nome, g:daRes[t.grupo]||"outro", ic:t.ic, sub:t.nome+(r.data_ini?" · "+V.dataCurta(r.data_ini):""), lat:+r.lat, lng:+r.lng, endereco:r.endereco}); });
  db.doTrip("locais", v.id).filter(V.temCoord).forEach(l => { const c=V.CAT_LOCAL[l.categoria]||V.CAT_LOCAL.outro; out.push({t:"l", id:l.id, o:l, nome:l.nome, g:GRUPOS[l.categoria]?l.categoria:"outro", ic:c.ic, sub:c.nome, lat:+l.lat, lng:+l.lng, endereco:l.endereco}); });
  return out;
}

/* ---- Editor de ponto avulso ---- */
V.editarLocal = (v, l, preset) => {
  const novo = !l; const pode = db.podeEditar(v);
  const base = l ? Object.assign({},l) : Object.assign({categoria:"atracao", salvarComo:"local"}, preset||{});
  const dias = T.dias(v);
  V.editor(novo ? "Novo ponto no mapa" : "Ponto no mapa", [
    novo ? {k:"salvarComo", type:"chips", label:"Salvar como", opts:[["local","Ponto de interesse"],["ativ","Atividade do roteiro"]], def:"local"} : null,
    {k:"nome", label:"Nome", big:true, autofocus:true},
    {k:"categoria", type:"chips", label:"Categoria", opts:Object.entries(V.CAT_LOCAL).map(([k,c])=>[k,c.ic+" "+c.nome]), def:"atracao", show:o=>o.salvarComo!=="ativ"},
    {k:"data", type:"select", label:"Dia", opts:[["","Sem dia definido"]].concat(dias.map((d,i)=>[d,"Dia "+(i+1)+" · "+V.dataBR(d)])), show:o=>o.salvarComo==="ativ"},
    {k:"local", type:"place", label:"Endereço / localização", perto:()=>v},
    {k:"link", type:"url", label:"Link", ph:"https://…", show:o=>o.salvarComo!=="ativ"},
    {k:"notas", type:"textarea", label:"Observações"}
  ], base, {
    somenteLeitura: !pode,
    validar: o => !o.nome ? "Dê um nome." : (o.lat==null ? "Marque a localização (Buscar ou link do mapa)." : null),
    botoes: novo ? [] : [V.btn("Transformar em atividade","",()=>{ V.fecharJanelas(); V.editarAtividade(v, null, {nome:l.nome, endereco:l.endereco, lat:l.lat, lng:l.lng, notas:l.notas, links: l.link?[{titulo:"Site",url:l.link}]:[], categoria:{restaurante:"alimentacao",compras:"compras",transporte:"transporte",hospedagem:"hospedagem"}[l.categoria]||"passeio"}); })],
    async onSave(o){
      if(o.salvarComo==="ativ"){
        const cat = {restaurante:"alimentacao",compras:"compras",transporte:"transporte",hospedagem:"hospedagem"}[o.categoria]||"passeio";
        const a = db.put("atividades",{viagem_id:v.id, nome:o.nome, categoria:cat, data:o.data||null, ordem:V.ativ.proximaOrdem(v.id,o.data||""), endereco:o.endereco, lat:o.lat, lng:o.lng, notas:o.notas, moeda:v.moeda, links:[], concluida:false});
        V.toast("Atividade adicionada ao roteiro"); return;
      }
      delete o.salvarComo; delete o.data;
      db.put("locais", Object.assign({}, l||{viagem_id:v.id}, o)); V.toast("Ponto salvo");
    },
    onDelete: novo ? null : () => { db.remove("locais", l.id); V.toast("Ponto removido"); }
  });
};
function abrirPonto(v,p){ if(p.t==="a") V.editarAtividade(v,p.o); else if(p.t==="r") V.editarReserva(v,p.o); else V.editarLocal(v,p.o); }

/* ---- Estado do módulo ---- */
let mapa = null, camadas = null, rotaLayer = null, euLayer = null, vista = null, modoAdd = false;
let filtros = store.get("mapaFiltros", Object.keys(GRUPOS));
function salvarVista(){ if(mapa){ const c=mapa.getCenter(); vista={lat:c.lat,lng:c.lng,z:mapa.getZoom(),vid:T.id()}; } }

function icone(p, numero){
  const g = GRUPOS[p.g]||GRUPOS.outro;
  return L.divIcon({className:"pin-wrap", html:"<div class='pin"+(p.done?" done":"")+"' style='--pc:"+g.cor+"'><span>"+(numero!=null?"<b>"+numero+"</b>":p.ic)+"</span></div>", iconSize:[34,40], iconAnchor:[17,38], popupAnchor:[0,-34]});
}
function popup(v,p){
  const d = el("div","popup");
  d.append(el("b",null,p.nome||"Sem nome")); d.append(el("small",null,p.sub||"")); if(p.endereco) d.append(el("small",null,p.endereco));
  const n = V.linksNavegacao(p); const a = el("div","pacts");
  const ab = el("button","btn sm","Abrir"); ab.type="button"; ab.onclick=()=>abrirPonto(v,p); a.append(ab);
  [["Google Maps",n.google],["Waze",n.waze]].forEach(([t,u]) => { const x=el("a","btn sm",t); x.href=u; x.target="_blank"; x.rel="noopener"; a.append(x); });
  d.append(a);
  return d;
}

async function rotaReal(coords){
  const url = "https://router.project-osrm.org/route/v1/driving/"+coords.map(c=>c.lng+","+c.lat).join(";")+"?overview=full&geometries=geojson&steps=false";
  const r = await fetch(url); if(!r.ok) throw new Error("rota"); const j = await r.json();
  if(!j.routes || !j.routes[0]) throw new Error("sem rota");
  return j.routes[0];
}

V.modulo({id:"mapa", titulo:"Mapa", icone:"mapa", menu:"principal", ordem:30, precisaViagem:true,
  destroy(){ salvarVista(); if(mapa){ mapa.remove(); mapa=null; } modoAdd=false; },
  render(box){
    const v = T.atual(); const pode = db.podeEditar(v);
    salvarVista(); if(mapa){ mapa.remove(); mapa=null; }
    if(!window.L){ box.append(V.vazio("O mapa não carregou. Verifique a internet e abra de novo.")); return; }
    const todos = pontos(v); const dias = T.dias(v);
    let dia = store.get("mapaDia", ""); if(dia && !dias.includes(dia)) dia = "";
    const topo = el("div","maptop");
    const sel = el("select","sel"); sel.setAttribute("aria-label","Dia do roteiro"); sel.append(new Option("Todos os pontos","")); dias.forEach((d,i)=>sel.append(new Option("Roteiro do dia "+(i+1)+" · "+V.dataBR(d).slice(0,5), d))); sel.value = dia;
    sel.onchange = () => { store.set("mapaDia", sel.value); V.render(); };
    topo.append(sel);
    const bts = el("div","mapbtns");
    if(pode){ const add = V.btn(modoAdd?"Toque no mapa…":"+ Ponto","sm"+(modoAdd?" primary":""),()=>{ modoAdd=!modoAdd; V.render(); }); bts.append(add); }
    bts.append(V.btn("📍 Perto de mim","sm",()=>pertoDeMim()));
    topo.append(bts); box.append(topo);
    const fb = el("div","filters mapf");
    Object.entries(GRUPOS).forEach(([k,g]) => { const n = todos.filter(p=>p.g===k).length; const b=el("button","chip sm",g.ic+" "+g.nome+(n?" ("+n+")":"")); b.type="button"; b.setAttribute("aria-pressed",String(filtros.includes(k)));
      b.onclick=()=>{ filtros = filtros.includes(k) ? filtros.filter(x=>x!==k) : filtros.concat(k); store.set("mapaFiltros",filtros); V.render(); }; fb.append(b); });
    box.append(fb);
    const mbox = el("div","mapa"); box.append(mbox);
    const info = el("div","mapinfo"); box.append(info);

    mapa = L.map(mbox, {zoomControl:true, tap:true});
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {maxZoom:19, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(mapa);
    camadas = L.layerGroup().addTo(mapa);
    let vis = todos.filter(p => filtros.includes(p.g));
    let seq = [];
    if(dia){
      seq = V.ativ.doDia(v.id, dia).filter(V.temCoord).map(a => todos.find(p=>p.t==="a" && p.id===a.id)).filter(Boolean);
      const ids = new Set(seq.map(p=>p.id));
      vis = vis.filter(p => p.t!=="a" || ids.has(p.id));
      seq.forEach(p => { if(!vis.includes(p)) vis.push(p); });
    }
    vis.forEach(p => { const i = seq.indexOf(p); L.marker([p.lat,p.lng], {icon:icone(p, i>=0 ? i+1 : null), title:p.nome}).bindPopup(()=>popup(v,p)).addTo(camadas); });
    if(dia && seq.length>1){
      rotaLayer = L.polyline(seq.map(p=>[p.lat,p.lng]), {color:"#5b4bdb", weight:4, opacity:.75, dashArray:"6 8"}).addTo(mapa);
      let km = 0; for(let i=1;i<seq.length;i++) km += V.deslocamento(seq[i-1],seq[i]).km;
      info.innerHTML = ""; info.append(el("p",null,"Roteiro do dia: "+V.plural(seq.length,"ponto")+" · ~"+V.kmTxt(km)+" no total (estimativa)."));
      const legs = el("ol","legs"); for(let i=1;i<seq.length;i++){ const d=V.deslocamento(seq[i-1],seq[i]); legs.append(el("li",null,seq[i-1].nome+" → "+seq[i].nome+": ~"+V.kmTxt(d.km)+" · "+V.durTxt(d.pe)+" a pé · "+V.durTxt(d.carro)+" de carro")); }
      info.append(legs);
      const acts = el("div","actions");
      acts.append(V.btn("Traçar rota pelas ruas","sm",async (e)=>{ const b=e.target; b.disabled=true; b.textContent="Calculando…";
        try{ const r = await rotaReal(seq); if(rotaLayer) mapa.removeLayer(rotaLayer); rotaLayer = L.geoJSON(r.geometry,{style:{color:"#5b4bdb",weight:5,opacity:.85}}).addTo(mapa);
          info.querySelector("p").textContent = "Rota de carro pelas ruas: "+V.kmTxt(r.distance/1000)+" · "+V.durTxt(r.duration/60)+" ao volante (sem trânsito)."; b.textContent="Rota traçada"; }
        catch(x){ b.disabled=false; b.textContent="Traçar rota pelas ruas"; V.toast("Não foi possível calcular a rota agora (precisa de internet)."); } }));
      const n = V.linksNavegacao(seq[seq.length-1]);
      const gm = el("a","btn sm","Abrir rota no Google Maps"); gm.target="_blank"; gm.rel="noopener";
      gm.href = "https://www.google.com/maps/dir/"+seq.map(p=>p.lat+","+p.lng).join("/"); acts.append(gm);
      info.append(acts);
    } else if(!todos.length){
      info.append(el("p","hint","Nenhum ponto com localização ainda. Preencha o endereço (Buscar) nas atividades, reservas ou toque em “+ Ponto”."));
    } else info.append(el("p","hint",V.plural(vis.length,"ponto")+" no mapa. Toque em um ícone para ver detalhes, abrir no Google Maps ou no Waze."));

    // Enquadramento
    const foco = store.get("mapaFoco", null); store.del("mapaFoco");
    const pf = foco && todos.find(p => p.t===foco.t && p.id===foco.id);
    if(pf){ mapa.setView([pf.lat,pf.lng], 16); setTimeout(()=>camadas.eachLayer(m=>{ const ll=m.getLatLng && m.getLatLng(); if(ll && ll.lat===pf.lat && ll.lng===pf.lng) m.openPopup(); }),300); }
    else if(vista && vista.vid===v.id && !dia){ mapa.setView([vista.lat,vista.lng], vista.z); }
    else if((dia?seq:vis).length){ const b = L.latLngBounds((dia&&seq.length?seq:vis).map(p=>[p.lat,p.lng])); mapa.fitBounds(b.pad(0.15), {maxZoom:15}); }
    else if(V.temCoord(v)){ mapa.setView([+v.lat,+v.lng], 12); }
    else mapa.setView([-15.8,-47.9], 3);
    setTimeout(()=>mapa && mapa.invalidateSize(), 60);

    mapa.on("click", async e => {
      if(!modoAdd) return; modoAdd=false;
      const lat=e.latlng.lat, lng=e.latlng.lng; let endereco="";
      try{ const r = await fetch("https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=pt-BR&lat="+lat+"&lon="+lng); const j = await r.json(); endereco = (j.display_name||"").split(",").slice(0,4).join(","); var nome = j.name||""; }catch(x){}
      V.editarLocal(v, null, {lat, lng, endereco, nome: typeof nome==="string"?nome:"", data: dia||""});
      V.render();
    });

    function pertoDeMim(){
      if(!navigator.geolocation){ V.toast("Localização indisponível neste aparelho"); return; }
      V.toast("Buscando sua localização…");
      navigator.geolocation.getCurrentPosition(pos => {
        if(!mapa) return;
        const eu = {lat:pos.coords.latitude, lng:pos.coords.longitude};
        if(euLayer) mapa.removeLayer(euLayer);
        euLayer = L.circleMarker([eu.lat,eu.lng],{radius:9,color:"#fff",weight:3,fillColor:"#1a73e8",fillOpacity:1}).addTo(mapa).bindPopup("Você está aqui");
        const perto = todos.map(p=>Object.assign({d:V.distKm(eu,p)},p)).sort((a,b)=>a.d-b.d).slice(0,10);
        mapa.setView([eu.lat,eu.lng], 14);
        info.innerHTML = ""; info.append(el("h3",null,"Perto de você"));
        if(!perto.length) info.append(el("p","hint","Nenhum ponto cadastrado."));
        perto.forEach(p => { const b=el("button","near"); b.type="button"; b.innerHTML="<span>"+p.ic+"</span><b>"+esc(p.nome)+"</b><small>"+esc(V.kmTxt(p.d))+" · ~"+esc(V.durTxt(p.d*1.3/4.8*60))+" a pé</small>"; b.onclick=()=>{ mapa.setView([p.lat,p.lng],16); }; info.append(b); });
      }, () => V.toast("Não foi possível obter sua localização"), {enableHighAccuracy:true, timeout:12000});
    }
  }
});
})();
