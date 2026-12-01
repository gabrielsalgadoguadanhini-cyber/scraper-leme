-- 002_colunas_coletor.sql — colunas que o coletor passa a preencher.
-- Seguro rodar mais de uma vez; não apaga nada. Rode no SQL Editor do Supabase ANTES da próxima coleta.
alter table public.produtos add column if not exists imagem_url  text;
alter table public.produtos add column if not exists imagem_fonte text; -- crédito: mercado ou 'Open Food Facts (CC BY-SA)'
alter table public.produtos add column if not exists gtin        text;
alter table public.produtos add column if not exists marca       text;
alter table public.produtos add column if not exists disponivel  boolean;
alter table public.produtos add column if not exists coletado_em timestamptz;

create index if not exists produtos_mercado_idx on public.produtos (mercado);
create index if not exists produtos_gtin_idx on public.produtos (gtin);

-- Segurança: o app só pode LER. Escrita apenas pelo coletor (service_role ignora RLS).
alter table public.produtos enable row level security;
drop policy if exists leitura_publica on public.produtos;
create policy leitura_publica on public.produtos for select using (true);
-- (sem políticas de insert/update/delete: a chave pública do app não consegue alterar preços)
