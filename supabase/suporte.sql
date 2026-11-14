-- Suporte / comprovantes para liberar o download do app.
-- Só CRIA tabelas novas. Não mexe em nada que já existe. Pode rodar mais de uma vez.
create table if not exists public.support_tickets (
  id bigserial primary key,
  email text not null,
  nome text not null,
  status text not null default 'pendente' check (status in ('pendente', 'aprovado', 'recusado')),
  receipt_mime text,
  receipt_data text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by text
);
create index if not exists support_tickets_email_id on public.support_tickets (email, id desc);
create index if not exists support_tickets_status_updated on public.support_tickets (status, updated_at desc);

create table if not exists public.support_messages (
  id bigserial primary key,
  ticket_id bigint not null references public.support_tickets(id) on delete cascade,
  author text not null check (author in ('aluno', 'admin', 'sistema')),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists support_messages_ticket_id on public.support_messages (ticket_id, id);

alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
