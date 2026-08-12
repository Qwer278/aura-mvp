-- ============================================================================
-- Aura — Supabase Database Schema
-- Proactive, context-aware AI companion.
--
-- Run this in the Supabase SQL Editor (or `psql`) against your project.
-- Requires the `vector` extension for pgvector (enabled by default in Supabase).
-- ============================================================================

create extension if not exists vector;

-- Retire the removed Souvenir Wall from existing projects as well.
drop table if exists public.souvenirs cascade;

-- ----------------------------------------------------------------------------
-- PROFILES
-- One row per authenticated user (1:1 with auth.users).
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  username    text unique,
  display_name text,
  avatar_url  text,
  timezone    text default 'UTC',
  bio         text,                              -- short self-description Aura learns from
  diamonds    integer not null default 0,        -- Diamond Economy balance
  onboarded   boolean not null default false,    -- onboarding completed
  daily_streak integer not null default 0,       -- consecutive daily-claim streak
  last_daily_claim timestamptz,                  -- when they last claimed the daily reward
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- COMPANIONS
-- The AI persona a user talks to. Its runtime behavior is generated privately
-- from the selected `personality_traits` tags and language preference.
-- ----------------------------------------------------------------------------
create table if not exists public.companions (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references public.profiles (id) on delete cascade,
  name               text not null default 'Aura',
  system_prompt      text not null,
  personality        text,                            -- retained for legacy deployments
  personality_traits jsonb not null default '{}'::jsonb, -- selected personality tags
  language           text not null default 'english', -- 'english' | 'hindi' | 'hinglish'
  temperature        numeric default 0.7,
  current_mood       text default 'Happy 😊',          -- EPIC 3: dynamic mood meter
  is_active          boolean default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index if not exists companions_user_id_idx on public.companions (user_id);

-- ----------------------------------------------------------------------------
-- MESSAGES
-- Full conversation history. `role` mirrors the LLM message roles.
-- ----------------------------------------------------------------------------
create table if not exists public.messages (
  id            uuid primary key default gen_random_uuid(),
  companion_id  uuid not null references public.companions (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  role          text not null check (role in ('system', 'user', 'assistant')),
  content       text not null,
  created_at    timestamptz not null default now()
);

create index if not exists messages_companion_id_created_idx
  on public.messages (companion_id, created_at);

-- ----------------------------------------------------------------------------
-- MEMORIES
-- Long-term, semantic memory for RAG. `embedding` is a pgvector column sized
-- for Google Gemini `text-embedding-004` (768 dims). Change the dimension if you
-- use a different embedding model.
-- ----------------------------------------------------------------------------
create table if not exists public.memories (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  companion_id    uuid references public.companions (id) on delete cascade,
  content         text not null,                 -- the remembered fact/observation
  source          text default 'chat',           -- 'chat' | 'proactive' | 'profile' | 'manual'
  metadata        jsonb default '{}'::jsonb,     -- e.g. {"importance": 3, "topic": "work"}
  embedding       vector(768),                   -- Google Gemini text-embedding-004
  importance      int default 1,                 -- 1..5, used to weight retrieval
  last_accessed_at timestamptz not null default now(),
  created_at      timestamptz not null default now()
);

-- HNSW index for fast approximate cosine similarity search.
create index if not exists memories_embedding_hnsw
  on public.memories
  using hnsw (embedding vector_cosine_ops);

create index if not exists memories_user_id_idx on public.memories (user_id);

-- ----------------------------------------------------------------------------
-- DIAMOND TRANSACTIONS
-- Ledger for the Diamond Economy. Positive amount = credit, negative = debit.
-- ----------------------------------------------------------------------------
create table if not exists public.diamond_transactions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  amount        integer not null,                 -- +credit / -debit
  reason        text not null,
  balance_after integer,                          -- running balance after this txn
  created_at    timestamptz not null default now()
);

create index if not exists diamond_transactions_user_id_idx
  on public.diamond_transactions (user_id, created_at);

-- ----------------------------------------------------------------------------
-- IDEMPOTENT COLUMN ADDITIONS (for projects where the tables already exist)
-- ----------------------------------------------------------------------------
alter table public.profiles add column if not exists diamonds integer not null default 0;
alter table public.profiles add column if not exists onboarded boolean not null default false;
alter table public.profiles add column if not exists daily_streak integer not null default 0;
alter table public.profiles add column if not exists last_daily_claim timestamptz;
alter table public.companions add column if not exists personality_traits jsonb not null default '{}'::jsonb;
alter table public.companions add column if not exists language text not null default 'english';
alter table public.companions add column if not exists current_mood text default 'Happy 😊';

-- ----------------------------------------------------------------------------
-- ROW LEVEL SECURITY
-- Users can only read/write their own rows. Auth context = auth.uid().
-- ----------------------------------------------------------------------------
alter table public.profiles   enable row level security;
alter table public.companions enable row level security;
alter table public.messages   enable row level security;
alter table public.memories   enable row level security;
alter table public.diamond_transactions enable row level security;

-- PROFILES
create policy "Profiles are viewable by their owner"
  on public.profiles for select using (auth.uid() = id);
create policy "Users can insert their own profile"
  on public.profiles for insert with check (auth.uid() = id);
create policy "Users can update their own profile"
  on public.profiles for update using (auth.uid() = id);

-- COMPANIONS
create policy "Companions are viewable by their owner"
  on public.companions for select using (auth.uid() = user_id);
create policy "Users can create companions"
  on public.companions for insert with check (auth.uid() = user_id);
create policy "Users can update their own companions"
  on public.companions for update using (auth.uid() = user_id);
create policy "Users can delete their own companions"
  on public.companions for delete using (auth.uid() = user_id);

-- MESSAGES
create policy "Messages are viewable by their owner"
  on public.messages for select using (auth.uid() = user_id);
create policy "Users can insert messages"
  on public.messages for insert with check (auth.uid() = user_id);
create policy "Users can delete their own messages"
  on public.messages for delete using (auth.uid() = user_id);

-- MEMORIES
create policy "Memories are viewable by their owner"
  on public.memories for select using (auth.uid() = user_id);
create policy "Users can insert memories"
  on public.memories for insert with check (auth.uid() = user_id);
create policy "Users can update their own memories"
  on public.memories for update using (auth.uid() = user_id);
create policy "Users can delete their own memories"
  on public.memories for delete using (auth.uid() = user_id);

-- DIAMOND TRANSACTIONS
create policy "Users can view their own diamond transactions"
  on public.diamond_transactions for select using (auth.uid() = user_id);
create policy "Users can insert diamond transactions"
  on public.diamond_transactions for insert with check (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- TRIGGERS: auto-create a profile on new auth user
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, username, display_name, timezone, bio)
  values (
    new.id,
    split_part(coalesce(new.email, 'user'), '@', 1),
    coalesce(new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email, 'user'), '@', 1)),
    'UTC',
    null
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- TRIGGERS: keep updated_at fresh
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at   on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists companions_set_updated_at on public.companions;
create trigger companions_set_updated_at
  before update on public.companions
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- HELPER: search memories by vector similarity (cosine) for a user.
-- Usage:
--   select * from public.search_memories('user-id', 'query text', 8);
-- ----------------------------------------------------------------------------
create or replace function public.search_memories(
  p_user_id uuid,
  p_query_embedding vector(768),
  p_match_count int default 8,
  p_importance int default 1
)
returns table (
  id uuid,
  content text,
  source text,
  metadata jsonb,
  importance int,
  similarity real
)
language plpgsql
stable
as $$
begin
  return query
  select
    m.id,
    m.content,
    m.source,
    m.metadata,
    m.importance,
    1 - (m.embedding <=> p_query_embedding) as similarity   -- cosine similarity
  from public.memories m
  where m.user_id = p_user_id
    and m.importance >= p_importance
    and m.embedding is not null
  order by m.embedding <=> p_query_embedding asc            -- ascending distance = nearest
  limit p_match_count;
end;
$$;
