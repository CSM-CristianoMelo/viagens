# Viagens

Planejamento de viagens. App web instalável (PWA) no mesmo formato do Caixa da Família, Tarefas e Airbnb: funciona sem internet, sincroniza pelo Supabase e usa o mesmo login.

## Fase 1 (pronta)
- **Viagens**: criar, editar, duplicar (com nova data, tudo anda junto), arquivar (histórico), excluir, exportar/importar (.json). Destino, cidades, países, datas, viajantes, moeda principal e secundárias, orçamento, fuso horário. Resumo com duração e contagem regressiva.
- **Roteiro**: dias da viagem, várias atividades por dia, início/término/duração, atividades sem horário, categoria, endereço com localização, custo, links (ingressos e reservas), observações, anexos, concluída. Arrastar e soltar (⋮⋮) para reordenar, ordenar por horário, copiar para outros dias, intervalos, conflitos de horário, distância e tempo de deslocamento estimados, linha do tempo. Check-in/check-out e voos das reservas aparecem no dia, sem duplicar.
- **Mapa**: OpenStreetMap com ícones por tipo (hospedagem, restaurante, atração, transporte, compras), filtros, roteiro do dia numerado com rota (estimativa ou pelas ruas via OSRM), adicionar ponto tocando no mapa, abrir no Google Maps/Waze, pontos perto de mim. Pedaços do mapa já vistos ficam guardados para usar sem internet.
- **Gastos**: previstas/realizadas, pagas/pendentes, data, categoria, várias moedas com conversão automática (Frankfurter/BCE) e cotação guardada em cada lançamento, meio de pagamento, quem pagou, divisão entre viajantes, saldo do orçamento e %, previsto × realizado, por categoria/dia/pessoa/meio, acertos entre viajantes, exportação Excel e PDF. Reservas e atividades com custo geram o lançamento sozinhas (vinculado, sem digitar duas vezes).
- **Reservas**: hotéis, Airbnb, pousadas, restaurantes, passeios, atrações, voos, carros e transporte; check-in/out, valor, forma de pagamento, status (cotação, reservada, paga, cancelada), código, link, comprovantes e vouchers; lista cronológica.
- **Documentos**: passaportes, vistos, seguros, passagens, cartões de embarque, comprovantes, ingressos (PDF, fotos e outros, até 25 MB); por categoria; da viagem ou sem viagem (passaporte, RG…); validade; acesso rápido e cópia offline dos importantes.
- **Painel**: próxima viagem, contagem regressiva, destino e período, relógio do destino, próximas atividades e reservas, orçamento, gasto, saldo, % usado, atividades concluídas, pendências e atalhos.
- Pesquisa global, tema claro/escuro, viagens comuns a todos que têm acesso ao app, convite por e-mail para uma viagem só (editar ou só ver), "quem adicionou" em cada registro.

## Checklist
- **Checklist da viagem**: itens agrupados em listas livres (Camping, Documentos…), quantidade, observações, marcar como pronto, percentual concluído, filtro do que falta. Duplicar a viagem leva o checklist desmarcado.
- **Catálogo de itens**: itens pré-cadastrados comuns a quem tem acesso ao app. Cada item pode estar em nenhuma, uma ou várias categorias; itens e categorias são editáveis. Na viagem, filtra por categoria, seleciona vários e adiciona de uma vez.

## Arquitetura (preparada para as fases 2 e 3)
- `index.html`: estilos e esqueleto. `js/util.js` (datas, fusos, moedas), `js/data.js` (dados locais, login, sincronização, arquivos, câmbio), `js/dominio.js` (regras: categorias, orçamento, divisão, vínculos), `js/ui.js` (navegação, janelas, formulários).
- Cada tela é um módulo (`js/mod-*.js`) que se registra com `V.modulo({id, titulo, icone, menu, render})`. Para uma fase nova: criar `js/mod-novo.js`, incluir no `index.html` e no `sw.js`; nova tabela: acrescentar em `COLS` (data.js) e no `supabase.sql`. Toda tabela tem `extra jsonb` para campos futuros.
- Versão: a cada publicação aumente juntos `APP_VERSION` (js/main.js), `v` (version.json) e `VERSAO` (sw.js).

## Banco (Supabase)
`supabase.sql`: tabelas `trips_*` no mesmo projeto dos outros apps, regras de acesso (RLS) e o bucket de arquivos `trips`.
- `trips_equipe`: quem usa o app (Ajustes → Quem tem acesso). Vê e edita todas as viagens; só quem criou a viagem a exclui no app. Documentos sem viagem (passaporte, RG…) também são comuns.
- `trips_membros`: convidados de fora da equipe, só para uma viagem.
- `trips_categorias` e `trips_itens`: catálogo do checklist (`itens.categorias` guarda os ids das categorias). `trips_checklist`: itens de cada viagem.
- O servidor carimba `atualizado_em`, `criado_por` e `atualizado_por`.
