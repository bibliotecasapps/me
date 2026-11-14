-- Kraken AI · Comunidade e Mentoria
-- Rode UMA vez no Supabase: SQL Editor → New query → cole tudo → Run.
-- Pode rodar de novo sem problema (não apaga nada).

create table if not exists public.chat_messages (
  id bigserial primary key,
  room text not null check (room in ('geral', 'mentoria')),
  email text not null,
  display_name text not null,
  body text not null check (char_length(body) between 1 and 1000),
  staff boolean not null default false,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists chat_messages_room_id on public.chat_messages (room, id desc);
create index if not exists chat_messages_email_id on public.chat_messages (email, id desc);

create table if not exists public.member_profiles (
  email text primary key,
  display_name text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.mentoria_access (
  email text primary key,
  granted_by text,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz
);

-- Só o servidor (chave service_role) acessa estas tabelas.
alter table public.chat_messages enable row level security;
alter table public.member_profiles enable row level security;
alter table public.mentoria_access enable row level security;
