-- Viagens: tabelas, regras do banco e armazenamento de arquivos.
-- Fica no mesmo projeto Supabase do Caixa da Família, Marcenaria, Airbnb e Tarefas, com tabelas próprias (trips_*).
-- Cole tudo no SQL Editor do Supabase e clique em "Run". Pode rodar mais de uma vez.
--
-- Acesso:
--   trips_equipe   = quem pode usar o app e criar viagens (mesmo modelo de "Quem tem acesso" dos outros apps).
--                    Todas as viagens são comuns à equipe: quem está aqui vê e edita todas.
--   trips_membros  = convidados de fora da equipe, só para uma viagem (papel "editar" ou "ver").
--   Documentos sem viagem (passaporte, RG...) também são comuns à equipe.
-- Todas as tabelas de conteúdo têm viagem_id, então despesas, reservas, atividades e documentos ficam presos à viagem.

-- ============ Tabelas ============
create table if not exists public.trips_equipe (
  email text primary key,
  admin boolean not null default false,
  adicionado_em timestamptz default now()
);

create table if not exists public.trips_viagens (
  id text primary key,
  dono text not null,                 -- e-mail de quem criou (não muda)
  nome text not null default '',
  destino text default '',
  cidades jsonb default '[]',         -- ["Lisboa","Porto"]
  paises jsonb default '[]',          -- ["Portugal"]
  data_ida date,
  data_volta date,
  viajantes int default 1,
  pessoas jsonb default '[]',         -- nomes dos viajantes, usados na divisão de despesas
  moeda text default 'BRL',           -- moeda principal
  moedas jsonb default '[]',          -- moedas secundárias
  orcamento numeric(14,2) default 0,
  fuso text default '',               -- fuso horário principal do destino (ex.: Europe/Lisbon)
  lat double precision, lng double precision,
  capa text default '',               -- cor do cartão
  notas text default '',
  arquivada boolean not null default false,
  extra jsonb default '{}',           -- espaço para as próximas fases
  criado_por text, atualizado_por text,
  criado_em timestamptz default now(),
  atualizado_em timestamptz default now(),
  excluido boolean not null default false
);

create table if not exists public.trips_membros (
  id text primary key,                -- viagem_id || ':' || email
  viagem_id text not null references public.trips_viagens(id) on delete cascade,
  email text not null,
  papel text not null default 'editar' check (papel in ('editar','ver')),
  criado_por text, atualizado_por text,
  criado_em timestamptz default now(),
  atualizado_em timestamptz default now(),
  excluido boolean not null default false
);
create unique index if not exists trips_membros_uniq on public.trips_membros (viagem_id, email);

create table if not exists public.trips_atividades (
  id text primary key,
  viagem_id text not null references public.trips_viagens(id) on delete cascade,
  data date,                          -- dia do roteiro (vazio = ainda sem dia)
  ordem double precision default 0,
  hora_ini text default '',           -- "HH:MM" no horário local do destino
  hora_fim text default '',
  duracao_min int,
  fuso text default '',
  nome text default '',
  descricao text default '',
  categoria text default 'passeio',   -- passeio, alimentacao, transporte, compras, descanso, hospedagem, outros
  endereco text default '',
  lat double precision, lng double precision,
  custo numeric(14,2),
  moeda text default '',
  notas text default '',
  links jsonb default '[]',           -- [{"titulo":"Ingressos","url":"https://..."}]
  concluida boolean not null default false,
  reserva_id text,
  extra jsonb default '{}',
  criado_por text, atualizado_por text,
  criado_em timestamptz default now(),
  atualizado_em timestamptz default now(),
  excluido boolean not null default false
);

create table if not exists public.trips_reservas (
  id text primary key,
  viagem_id text not null references public.trips_viagens(id) on delete cascade,
  tipo text default 'hotel',          -- hotel, airbnb, pousada, hostel, hospedagem, restaurante, passeio, atracao, voo, carro, transporte, outro
  nome text default '',
  endereco text default '',
  lat double precision, lng double precision,
  contato text default '',
  data_ini date, hora_ini text default '',  -- check-in / início
  data_fim date, hora_fim text default '',  -- check-out / fim
  fuso text default '',
  valor numeric(14,2),
  moeda text default '',
  forma_pagamento text default '',
  status text default 'reservada' check (status in ('cotacao','reservada','paga','cancelada')),
  codigo text default '',
  link text default '',
  notas text default '',
  extra jsonb default '{}',           -- detalhes de transporte (voo, locadora...) na fase 2
  criado_por text, atualizado_por text,
  criado_em timestamptz default now(),
  atualizado_em timestamptz default now(),
  excluido boolean not null default false
);

create table if not exists public.trips_despesas (
  id text primary key,
  viagem_id text not null references public.trips_viagens(id) on delete cascade,
  data date,
  descricao text default '',
  categoria text default 'outros',    -- passagens, hospedagem, alimentacao, transporte, combustivel, pedagios, passeios, ingressos, compras, seguro, documentacao, outros
  valor numeric(14,2) not null default 0,
  moeda text default 'BRL',
  cotacao numeric(18,8) default 1,    -- quanto 1 unidade da moeda vale na moeda principal, no momento do lançamento
  valor_principal numeric(14,2),      -- valor * cotacao
  realizada boolean not null default true,  -- false = prevista
  paga boolean not null default true,       -- false = pendente
  meio text default '',               -- dinheiro, credito, debito, pix, outro
  pagou text default '',              -- quem pagou (nome do viajante)
  divisao jsonb default '[]',         -- nomes entre os quais a despesa é dividida em partes iguais
  atividade_id text,                  -- despesa gerada por uma atividade do roteiro
  reserva_id text,                    -- despesa gerada por uma reserva
  notas text default '',
  extra jsonb default '{}',
  criado_por text, atualizado_por text,
  criado_em timestamptz default now(),
  atualizado_em timestamptz default now(),
  excluido boolean not null default false
);

create table if not exists public.trips_locais (
  id text primary key,
  viagem_id text not null references public.trips_viagens(id) on delete cascade,
  nome text default '',
  categoria text default 'atracao',   -- hospedagem, restaurante, atracao, compras, transporte, outro
  endereco text default '',
  lat double precision, lng double precision,
  notas text default '',
  link text default '',
  extra jsonb default '{}',
  criado_por text, atualizado_por text,
  criado_em timestamptz default now(),
  atualizado_em timestamptz default now(),
  excluido boolean not null default false
);

create table if not exists public.trips_documentos (
  id text primary key,
  viagem_id text references public.trips_viagens(id) on delete cascade,  -- vazio = documento sem viagem (vale para todas)
  dono text not null,
  nome text default '',
  categoria text default 'outro',     -- passaporte, identidade, visto, seguro, passagem, embarque, reserva, ingresso, outro
  pessoa text default '',
  numero text default '',
  validade date,
  link text default '',
  notas text default '',
  importante boolean not null default false,  -- guardado offline e no acesso rápido
  arquivo text default '',            -- caminho no bucket "trips"
  arquivo_nome text default '', arquivo_tipo text default '', arquivo_tam bigint,
  atividade_id text, reserva_id text, despesa_id text,
  extra jsonb default '{}',
  criado_por text, atualizado_por text,
  criado_em timestamptz default now(),
  atualizado_em timestamptz default now(),
  excluido boolean not null default false
);

create table if not exists public.trips_config (
  id text primary key,                -- "u:<email>" para preferências de cada pessoa
  valor jsonb,
  atualizado_em timestamptz default now()
);

do $$ declare t text; begin
  foreach t in array array['trips_viagens','trips_membros','trips_atividades','trips_reservas','trips_despesas','trips_locais','trips_documentos','trips_config'] loop
    execute format('create index if not exists %I on public.%I (atualizado_em)', t||'_atualizado_idx', t);
  end loop;
  foreach t in array array['trips_membros','trips_atividades','trips_reservas','trips_despesas','trips_locais','trips_documentos'] loop
    execute format('create index if not exists %I on public.%I (viagem_id)', t||'_viagem_idx', t);
  end loop;
end $$;
create index if not exists trips_membros_email_idx on public.trips_membros (email);

-- Quem é administrador do Caixa da Família, da Marcenaria, do Airbnb ou das Tarefas começa como administrador das Viagens.
do $$ begin
  if to_regclass('public.familia') is not null then
    insert into public.trips_equipe (email, admin) select lower(email), true from public.familia where admin on conflict (email) do nothing;
  end if;
  if to_regclass('public.marc_equipe') is not null then
    insert into public.trips_equipe (email, admin) select lower(email), true from public.marc_equipe where admin on conflict (email) do nothing;
  end if;
  if to_regclass('public.airbnb_equipe') is not null then
    insert into public.trips_equipe (email, admin) select lower(email), true from public.airbnb_equipe where admin on conflict (email) do nothing;
  end if;
  if to_regclass('public.tar_equipe') is not null then
    insert into public.trips_equipe (email, admin) select lower(email), true from public.tar_equipe where admin on conflict (email) do nothing;
  end if;
end $$;

-- ============ Carimbos do servidor ============
-- Horário de alteração e autor vêm sempre do servidor (a sincronização e o "quem adicionou" dependem disso).
create or replace function public.trips_carimbo() returns trigger
language plpgsql set search_path = public as $$
declare eu text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  new.atualizado_em := clock_timestamp();
  if tg_table_name <> 'trips_config' then
    new.atualizado_por := nullif(eu,'');
    if tg_op = 'INSERT' then
      new.criado_por := coalesce(nullif(eu,''), new.criado_por);
    else
      new.criado_por := old.criado_por;
      new.criado_em := old.criado_em;
    end if;
  end if;
  if tg_table_name = 'trips_viagens' then
    if tg_op = 'UPDATE' then new.dono := old.dono; else new.dono := lower(new.dono); end if;
  end if;
  if tg_table_name = 'trips_documentos' and tg_op = 'UPDATE' then new.dono := old.dono; end if;
  if tg_table_name = 'trips_membros' then new.email := lower(new.email); end if;
  return new;
end $$;

do $$ declare t text; begin
  foreach t in array array['trips_viagens','trips_membros','trips_atividades','trips_reservas','trips_despesas','trips_locais','trips_documentos','trips_config'] loop
    execute format('drop trigger if exists %I on public.%I', t||'_carimbo', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.trips_carimbo()', t||'_carimbo', t);
  end loop;
end $$;

-- ============ Funções de acesso ============
create or replace function public.trips_eu() returns text
language sql stable set search_path = public as $$ select lower(coalesce(auth.jwt() ->> 'email','')) $$;

create or replace function public.eh_trips() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.trips_equipe where email = public.trips_eu());
$$;
create or replace function public.eh_trips_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.trips_equipe where email = public.trips_eu() and admin);
$$;
create or replace function public.trips_dono(v text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.trips_viagens where id = v and dono = public.trips_eu());
$$;
-- Viagem que existe e quem pergunta é da equipe (o "existe" impede criar viagem em nome de outra pessoa).
create or replace function public.trips_da_equipe(v text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_trips() and exists (select 1 from public.trips_viagens where id = v);
$$;
create or replace function public.trips_pode_ver(v text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.trips_da_equipe(v) or public.trips_dono(v) or exists (
    select 1 from public.trips_membros m where m.viagem_id = v and m.email = public.trips_eu() and not m.excluido);
$$;
create or replace function public.trips_pode_editar(v text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.trips_da_equipe(v) or public.trips_dono(v) or exists (
    select 1 from public.trips_membros m where m.viagem_id = v and m.email = public.trips_eu() and m.papel = 'editar' and not m.excluido);
$$;
-- Caminho de arquivo: "<viagem_id>/..." ou "u-<id do usuário>/..." (documentos sem viagem, comuns à equipe).
create or replace function public.trips_arquivo_ver(caminho text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when split_part(caminho,'/',1) like 'u-%' then public.eh_trips() or split_part(caminho,'/',1) = 'u-' || auth.uid()::text
              else public.trips_pode_ver(split_part(caminho,'/',1)) end;
$$;
create or replace function public.trips_arquivo_editar(caminho text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when split_part(caminho,'/',1) like 'u-%' then public.eh_trips() or split_part(caminho,'/',1) = 'u-' || auth.uid()::text
              else public.trips_pode_editar(split_part(caminho,'/',1)) end;
$$;
revoke execute on function public.eh_trips(), public.eh_trips_admin(), public.trips_dono(text), public.trips_da_equipe(text), public.trips_pode_ver(text),
  public.trips_pode_editar(text), public.trips_arquivo_ver(text), public.trips_arquivo_editar(text) from public, anon;
grant execute on function public.trips_eu(), public.eh_trips(), public.eh_trips_admin(), public.trips_dono(text), public.trips_da_equipe(text), public.trips_pode_ver(text),
  public.trips_pode_editar(text), public.trips_arquivo_ver(text), public.trips_arquivo_editar(text) to authenticated;

-- ============ Regras (RLS) ============
grant usage on schema public to authenticated;

-- Quem tem acesso ao app
alter table public.trips_equipe enable row level security;
drop policy if exists trips_equipe_ver on public.trips_equipe;
create policy trips_equipe_ver on public.trips_equipe for select to authenticated using (public.eh_trips());
drop policy if exists trips_equipe_incluir on public.trips_equipe;
create policy trips_equipe_incluir on public.trips_equipe for insert to authenticated with check (public.eh_trips_admin());
drop policy if exists trips_equipe_alterar on public.trips_equipe;
create policy trips_equipe_alterar on public.trips_equipe for update to authenticated using (public.eh_trips_admin()) with check (public.eh_trips_admin());
drop policy if exists trips_equipe_remover on public.trips_equipe;
create policy trips_equipe_remover on public.trips_equipe for delete to authenticated using (public.eh_trips_admin() and email <> public.trips_eu());
grant select, insert, update, delete on public.trips_equipe to authenticated;

-- Viagens: a equipe vê, cria e altera todas; convidados veem (ou alteram) só a viagem deles.
alter table public.trips_viagens enable row level security;
drop policy if exists trips_viagens_ver on public.trips_viagens;
create policy trips_viagens_ver on public.trips_viagens for select to authenticated using (dono = public.trips_eu() or public.trips_pode_ver(id));
drop policy if exists trips_viagens_incluir on public.trips_viagens;
create policy trips_viagens_incluir on public.trips_viagens for insert to authenticated
  with check ((lower(dono) = public.trips_eu() and public.eh_trips()) or public.trips_pode_editar(id));
drop policy if exists trips_viagens_alterar on public.trips_viagens;
create policy trips_viagens_alterar on public.trips_viagens for update to authenticated using (public.trips_pode_editar(id)) with check (public.trips_pode_editar(id));
drop policy if exists trips_viagens_remover on public.trips_viagens;
create policy trips_viagens_remover on public.trips_viagens for delete to authenticated using (dono = public.trips_eu());
grant select, insert, update, delete on public.trips_viagens to authenticated;

-- Convidados: todos da viagem veem; só o dono convida, muda o papel ou remove.
alter table public.trips_membros enable row level security;
drop policy if exists trips_membros_ver on public.trips_membros;
create policy trips_membros_ver on public.trips_membros for select to authenticated using (public.trips_pode_ver(viagem_id));
drop policy if exists trips_membros_dono on public.trips_membros;
create policy trips_membros_dono on public.trips_membros for all to authenticated using (public.trips_dono(viagem_id)) with check (public.trips_dono(viagem_id));
grant select, insert, update, delete on public.trips_membros to authenticated;

-- Conteúdo da viagem
do $$ declare t text; begin
  foreach t in array array['trips_atividades','trips_reservas','trips_despesas','trips_locais'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t||'_ver', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.trips_pode_ver(viagem_id))', t||'_ver', t);
    execute format('drop policy if exists %I on public.%I', t||'_editar', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.trips_pode_editar(viagem_id)) with check (public.trips_pode_editar(viagem_id))', t||'_editar', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Documentos: da viagem (como o resto) ou sem viagem (toda a equipe)
alter table public.trips_documentos enable row level security;
drop policy if exists trips_documentos_ver on public.trips_documentos;
create policy trips_documentos_ver on public.trips_documentos for select to authenticated
  using (case when viagem_id is null then public.eh_trips() or dono = public.trips_eu() else public.trips_pode_ver(viagem_id) end);
drop policy if exists trips_documentos_editar on public.trips_documentos;
create policy trips_documentos_editar on public.trips_documentos for all to authenticated
  using (case when viagem_id is null then public.eh_trips() or dono = public.trips_eu() else public.trips_pode_editar(viagem_id) end)
  with check (case when viagem_id is null then public.eh_trips() or lower(dono) = public.trips_eu() else public.trips_pode_editar(viagem_id) end);
grant select, insert, update, delete on public.trips_documentos to authenticated;

-- Preferências de cada pessoa
alter table public.trips_config enable row level security;
drop policy if exists trips_config_minha on public.trips_config;
create policy trips_config_minha on public.trips_config for all to authenticated
  using (id = 'u:' || public.trips_eu()) with check (id = 'u:' || public.trips_eu());
grant select, insert, update, delete on public.trips_config to authenticated;

-- ============ Arquivos (Storage) ============
insert into storage.buckets (id, name, public, file_size_limit)
values ('trips', 'trips', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = 26214400;

drop policy if exists trips_arquivos_ver on storage.objects;
create policy trips_arquivos_ver on storage.objects for select to authenticated
  using (bucket_id = 'trips' and public.trips_arquivo_ver(name));
drop policy if exists trips_arquivos_incluir on storage.objects;
create policy trips_arquivos_incluir on storage.objects for insert to authenticated
  with check (bucket_id = 'trips' and public.trips_arquivo_editar(name));
drop policy if exists trips_arquivos_alterar on storage.objects;
create policy trips_arquivos_alterar on storage.objects for update to authenticated
  using (bucket_id = 'trips' and public.trips_arquivo_editar(name)) with check (bucket_id = 'trips' and public.trips_arquivo_editar(name));
drop policy if exists trips_arquivos_remover on storage.objects;
create policy trips_arquivos_remover on storage.objects for delete to authenticated
  using (bucket_id = 'trips' and public.trips_arquivo_editar(name));

-- ============ Checklist ============
-- trips_categorias + trips_itens = catálogo de itens pré-cadastrados, comum a todos que têm acesso ao app (trips_equipe).
-- Cada item pode estar em nenhuma, uma ou várias categorias. trips_checklist = os itens de cada viagem (mesmo acesso da viagem).
create table if not exists public.trips_categorias (
  id text primary key,
  nome text not null default '',
  icone text default '',              -- emoji
  ordem double precision default 0,
  extra jsonb default '{}',
  criado_por text, atualizado_por text,
  criado_em timestamptz default now(),
  atualizado_em timestamptz default now(),
  excluido boolean not null default false
);

create table if not exists public.trips_itens (
  id text primary key,
  nome text not null default '',
  categorias jsonb not null default '[]',  -- ids de trips_categorias: [] ou ["cat-camping","cat-praia"]
  notas text default '',
  extra jsonb default '{}',
  criado_por text, atualizado_por text,
  criado_em timestamptz default now(),
  atualizado_em timestamptz default now(),
  excluido boolean not null default false
);

create table if not exists public.trips_checklist (
  id text primary key,
  viagem_id text not null references public.trips_viagens(id) on delete cascade,
  nome text not null default '',
  lista text default '',              -- nome da lista dentro da viagem (ex.: Camping); vazio = Geral
  qtd int default 1,
  feito boolean not null default false,
  item_id text,                       -- item do catálogo que deu origem (vazio = item só desta viagem)
  ordem double precision default 0,
  notas text default '',
  extra jsonb default '{}',
  criado_por text, atualizado_por text,
  criado_em timestamptz default now(),
  atualizado_em timestamptz default now(),
  excluido boolean not null default false
);
create index if not exists trips_checklist_viagem_idx on public.trips_checklist (viagem_id);

do $$ declare t text; begin
  foreach t in array array['trips_categorias','trips_itens','trips_checklist'] loop
    execute format('create index if not exists %I on public.%I (atualizado_em)', t||'_atualizado_idx', t);
    execute format('drop trigger if exists %I on public.%I', t||'_carimbo', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.trips_carimbo()', t||'_carimbo', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t||'_ver', t);
    execute format('drop policy if exists %I on public.%I', t||'_editar', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
  foreach t in array array['trips_categorias','trips_itens'] loop
    execute format('create policy %I on public.%I for all to authenticated using (public.eh_trips()) with check (public.eh_trips())', t||'_editar', t);
  end loop;
end $$;
create policy trips_checklist_ver on public.trips_checklist for select to authenticated using (public.trips_pode_ver(viagem_id));
create policy trips_checklist_editar on public.trips_checklist for all to authenticated
  using (public.trips_pode_editar(viagem_id)) with check (public.trips_pode_editar(viagem_id));

-- Catálogo inicial. Rodar de novo não desfaz edições nem traz de volta o que foi excluído no app.
insert into public.trips_categorias (id, nome, icone, ordem) values
  ('cat-antes','Antes de sair','🏠',10), ('cat-documentos','Documentos','🛂',20), ('cat-roupas','Roupas e acessórios','👕',30),
  ('cat-higiene','Higiene','🧴',40), ('cat-remedios','Medicamentos','💊',50), ('cat-eletronicos','Eletrônicos','🔌',60),
  ('cat-camping','Camping','⛺',70), ('cat-praia','Praia','🏖️',80), ('cat-frio','Frio e neve','❄️',90),
  ('cat-carro','Viagem de carro','🚗',100), ('cat-criancas','Crianças','🧸',110)
on conflict (id) do nothing;

insert into public.trips_itens (id, nome, categorias)
select 'item-'||x.slug, x.nome, coalesce((select jsonb_agg('cat-'||c) from unnest(string_to_array(nullif(x.cats,''),',')) c), '[]'::jsonb)
from (values
  ('checkin','Fazer check-in online','antes'), ('gas','Fechar gás e registros de água','antes'), ('janelas','Trancar portas e janelas','antes'),
  ('lixo','Tirar o lixo','antes'), ('plantas','Combinar quem cuida das plantas e pets','antes'), ('banco','Avisar o banco sobre a viagem','antes'),
  ('mapas','Baixar mapas offline','antes,carro'),
  ('passaporte','Passaporte','documentos'), ('identidade','RG ou CNH','documentos,carro'), ('seguro','Seguro viagem','documentos'),
  ('passagens','Passagens','documentos'), ('reservas','Comprovantes de reserva','documentos,camping'), ('cartoes','Cartões e dinheiro','documentos'),
  ('vacina','Certificado de vacinação','documentos,remedios'), ('crlv','Documento do carro','documentos,carro'),
  ('autorizacao','Documentos e autorização dos menores','documentos,criancas'),
  ('camisetas','Camisetas','roupas'), ('calcas','Calças e bermudas','roupas'), ('intimas','Roupas íntimas','roupas'), ('meias','Meias','roupas'),
  ('pijama','Pijama','roupas'), ('casaco','Casaco','roupas,camping,frio'), ('tenis','Tênis confortável','roupas'), ('chinelo','Chinelo','roupas,praia,camping'),
  ('oculos','Óculos de sol','roupas,praia'), ('bone','Boné ou chapéu','roupas,praia,camping'), ('capachuva','Capa de chuva','roupas,camping'),
  ('escova','Escova e pasta de dente','higiene'), ('shampoo','Shampoo e sabonete','higiene,camping'), ('desodorante','Desodorante','higiene'),
  ('protetor','Protetor solar','higiene,praia,camping'), ('repelente','Repelente','higiene,praia,camping'), ('papel','Papel higiênico','higiene,camping,carro'),
  ('lencos','Lenços umedecidos','higiene,criancas,camping'),
  ('usocontinuo','Remédios de uso contínuo','remedios'), ('analgesico','Remédio para dor e febre','remedios'), ('enjoo','Remédio para enjoo','remedios,carro'),
  ('socorros','Kit de primeiros socorros','remedios,camping,carro'),
  ('celular','Carregador de celular','eletronicos'), ('powerbank','Bateria externa','eletronicos,camping'), ('adaptador','Adaptador de tomada','eletronicos'),
  ('fones','Fones de ouvido','eletronicos'), ('camera','Câmera','eletronicos'), ('carveicular','Carregador veicular','eletronicos,carro'),
  ('barraca','Barraca','camping'), ('estacas','Estacas, cordas e martelo','camping'), ('lona','Lona','camping'), ('sacodormir','Saco de dormir','camping'),
  ('isolante','Isolante térmico ou colchonete','camping'), ('travesseiro','Travesseiro','camping'), ('lanterna','Lanterna e pilhas','camping,carro'),
  ('fogareiro','Fogareiro e gás','camping'), ('isqueiro','Isqueiro ou fósforos','camping'), ('panelas','Panelas','camping'),
  ('talheres','Pratos, copos e talheres','camping'), ('canivete','Canivete','camping'), ('cooler','Cooler e gelo','camping,praia,carro'),
  ('cadeiras','Cadeiras dobráveis','camping,praia'), ('sacolixo','Sacos de lixo','camping,carro'), ('agua','Galão de água','camping,carro'),
  ('banho','Roupa de banho','praia'), ('toalhapraia','Toalha de praia','praia'), ('guardasol','Guarda-sol','praia'), ('brinquedospraia','Brinquedos de praia','praia,criancas'),
  ('termica','Roupa térmica (segunda pele)','frio'), ('luvas','Luvas, gorro e cachecol','frio'), ('bota','Bota impermeável','frio,camping'), ('hidratante','Hidratante labial','frio,higiene'),
  ('pedagio','Tag ou dinheiro para pedágio','carro'), ('estepe','Conferir estepe, macaco e pneus','carro'), ('suporte','Suporte de celular','carro'),
  ('fraldas','Fraldas','criancas'), ('brinquedos','Brinquedos e livros','criancas'), ('cadeirinha','Cadeirinha do carro','criancas,carro'), ('mudas','Muda de roupa extra','criancas'),
  ('guardachuva','Guarda-chuva',''), ('garrafa','Garrafa de água',''), ('lanches','Lanches',''), ('sacola','Sacola para roupa suja','')
) as x(slug, nome, cats)
on conflict (id) do nothing;
