-- Ledger cloud sync table (runs on the same Supabase project as Dobal / Dot ID)
-- Each signed-in Dot ID user can only read/write their own Ledger data via Row Level Security.

create table if not exists public.dot_ledger (
  user_id uuid primary key references auth.users (id) on delete cascade,
  state jsonb not null default '{}'::jsonb,
  updated_at bigint not null default 0
);

alter table public.dot_ledger enable row level security;

drop policy if exists "Users read own dot_ledger" on public.dot_ledger;
create policy "Users read own dot_ledger"
  on public.dot_ledger for select
  using (auth.uid() = user_id);

drop policy if exists "Users insert own dot_ledger" on public.dot_ledger;
create policy "Users insert own dot_ledger"
  on public.dot_ledger for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users update own dot_ledger" on public.dot_ledger;
create policy "Users update own dot_ledger"
  on public.dot_ledger for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own dot_ledger" on public.dot_ledger;
create policy "Users delete own dot_ledger"
  on public.dot_ledger for delete
  using (auth.uid() = user_id);
