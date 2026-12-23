/* Viagens · início do app. Ao publicar: aumente APP_VERSION aqui, "v" em version.json e VERSAO em sw.js. */
(function(){
"use strict";
const V = window.V;
V.APP_VERSION = 4;
V.iniciarUI();
V.iniciarSW();
if(V.HAS_SYNC){
  if(V.S.session) V.sync();
  else V.silentLogin().then(ok => { if(ok){ V.sync(); V.render(); } else V.showLogin(""); });
}else{
  V.banner("Sincronização ainda não configurada: por enquanto os dados ficam só neste aparelho.");
}
// Atualiza contagens e relógios quando o dia ou a hora mudam
let ultimo = new Date().getHours();
setInterval(() => { const h = new Date().getHours(); if(h!==ultimo){ ultimo=h; V.render(); } }, 60000);
})();
