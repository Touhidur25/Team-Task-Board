-- =====================================================
-- Team Task Board: Supabase schema (Auth + RLS + Storage + Realtime)
-- Supabase Dashboard > SQL Editor এ পুরোটা paste করে run করো
-- FINAL version: Phase 3 (boards select), 7 (avatar read), 8 (invite/members policies), comments length check সহ
-- =====================================================

create type board_role as enum ('owner', 'editor', 'viewer');

-- ---------- TABLES ----------
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  created_at timestamptz not null default now()
);

create table boards (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  owner_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  cover_url text,
  created_at timestamptz not null default now()
);

create table board_members (
  board_id uuid not null references boards(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  role board_role not null default 'editor',
  primary key (board_id, user_id)
);

create table columns (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references boards(id) on delete cascade,
  title text not null,
  position double precision not null default 0,
  created_at timestamptz not null default now()
);

-- board_id এখানে ইচ্ছা করে রাখা হয়েছে (denormalize):
-- RLS সহজ হয় এবং Realtime এ board_id দিয়ে filter করা যায়
create table tasks (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references boards(id) on delete cascade,
  column_id uuid not null references columns(id) on delete cascade,
  title text not null,
  description text,
  assignee_id uuid references profiles(id) on delete set null,
  position double precision not null default 0,
  due_date date,
  created_by uuid default auth.uid() references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table comments (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references boards(id) on delete cascade,
  task_id uuid not null references tasks(id) on delete cascade,
  user_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);

create table attachments (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references boards(id) on delete cascade,
  task_id uuid not null references tasks(id) on delete cascade,
  file_path text not null,   -- format: board_id/task_id/filename
  file_name text not null,
  uploaded_by uuid not null default auth.uid() references profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index on tasks (board_id, column_id, position);
create index on columns (board_id, position);
create index on comments (task_id, created_at);
create index on board_members (user_id);

-- ---------- HELPER FUNCTIONS ----------
create or replace function is_board_member(b_id uuid)
returns boolean language sql security definer stable
set search_path = public as $$
  select exists (
    select 1 from board_members
    where board_id = b_id and user_id = auth.uid()
  );
$$;

create or replace function can_edit_board(b_id uuid)
returns boolean language sql security definer stable
set search_path = public as $$
  select exists (
    select 1 from board_members
    where board_id = b_id and user_id = auth.uid()
      and role in ('owner', 'editor')
  );
$$;

create or replace function is_board_owner(b_id uuid)
returns boolean language sql security definer stable
set search_path = public as $$
  select exists (
    select 1 from board_members
    where board_id = b_id and user_id = auth.uid() and role = 'owner'
  );
$$;

-- ---------- TRIGGERS ----------
-- নতুন user signup করলে profile নিজে নিজে তৈরি হবে
create or replace function handle_new_user()
returns trigger language plpgsql security definer
set search_path = public as $$
begin
  insert into profiles (id, email, full_name)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name');
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function handle_new_user();

-- board বানালে creator নিজে owner member হবে
create or replace function handle_new_board()
returns trigger language plpgsql security definer
set search_path = public as $$
begin
  insert into board_members (board_id, user_id, role)
  values (new.id, new.owner_id, 'owner');
  return new;
end;
$$;

create trigger on_board_created
after insert on boards
for each row execute function handle_new_board();

-- ---------- INVITE (email দিয়ে member add) ----------
create or replace function invite_member(b_id uuid, member_email text, member_role board_role default 'editor')
returns void language plpgsql security definer
set search_path = public as $$
declare target uuid;
begin
  if not is_board_owner(b_id) then
    raise exception 'শুধু owner invite করতে পারে';
  end if;
  if member_role = 'owner' then
    raise exception 'Owner role দেওয়া যাবে না';
  end if;

  select id into target from profiles where lower(email) = lower(member_email);
  if target is null then
    raise exception 'এই email এ কোনো user পাওয়া যায়নি';
  end if;

  if exists (select 1 from board_members
             where board_id = b_id and user_id = target and role = 'owner') then
    raise exception 'Owner এর role বদলানো যাবে না';
  end if;

  insert into board_members (board_id, user_id, role)
  values (b_id, target, member_role)
  on conflict (board_id, user_id) do update set role = excluded.role;
end;
$$;

-- ---------- ROW LEVEL SECURITY ----------
alter table profiles enable row level security;
alter table boards enable row level security;
alter table board_members enable row level security;
alter table columns enable row level security;
alter table tasks enable row level security;
alter table comments enable row level security;
alter table attachments enable row level security;

-- profiles: নিজেরটা বা যাদের সাথে একই board এ আছো তাদেরটা দেখা যাবে
create policy "profiles select" on profiles for select to authenticated
using (
  id = auth.uid()
  or exists (
    select 1 from board_members me
    join board_members other on other.board_id = me.board_id
    where me.user_id = auth.uid() and other.user_id = profiles.id
  )
);
create policy "profiles update own" on profiles for update to authenticated
using (id = auth.uid()) with check (id = auth.uid());

-- boards
create policy "boards select" on boards for select to authenticated
using (owner_id = auth.uid() or is_board_member(id));
create policy "boards insert" on boards for insert to authenticated
with check (owner_id = auth.uid());
create policy "boards update" on boards for update to authenticated
using (is_board_owner(id));
create policy "boards delete" on boards for delete to authenticated
using (is_board_owner(id));

-- board_members (insert শুধু trigger/invite_member function দিয়ে হবে)
create policy "members select" on board_members for select to authenticated
using (is_board_member(board_id));
create policy "members update" on board_members for update to authenticated
using (is_board_owner(board_id) and role <> 'owner')
with check (role <> 'owner');
create policy "members delete" on board_members for delete to authenticated
using ((is_board_owner(board_id) or user_id = auth.uid()) and role <> 'owner');

-- columns
create policy "columns select" on columns for select to authenticated
using (is_board_member(board_id));
create policy "columns write" on columns for all to authenticated
using (can_edit_board(board_id)) with check (can_edit_board(board_id));

-- tasks
create policy "tasks select" on tasks for select to authenticated
using (is_board_member(board_id));
create policy "tasks write" on tasks for all to authenticated
using (can_edit_board(board_id)) with check (can_edit_board(board_id));

-- comments (viewer ও comment করতে পারবে চাইলে; না চাইলে can_edit_board করো)
create policy "comments select" on comments for select to authenticated
using (is_board_member(board_id));
create policy "comments insert" on comments for insert to authenticated
with check (is_board_member(board_id) and user_id = auth.uid());
create policy "comments delete own" on comments for delete to authenticated
using (user_id = auth.uid());

-- attachments
create policy "attachments select" on attachments for select to authenticated
using (is_board_member(board_id));
create policy "attachments insert" on attachments for insert to authenticated
with check (can_edit_board(board_id) and uploaded_by = auth.uid());
create policy "attachments delete" on attachments for delete to authenticated
using (can_edit_board(board_id));

-- ---------- STORAGE ----------
-- private bucket; path: <board_id>/<task_id>/<filename>
insert into storage.buckets (id, name, public)
values ('attachments', 'attachments', false)
on conflict (id) do nothing;

create policy "attachments read" on storage.objects for select to authenticated
using (
  bucket_id = 'attachments'
  and is_board_member(((storage.foldername(name))[1])::uuid)
);
create policy "attachments upload" on storage.objects for insert to authenticated
with check (
  bucket_id = 'attachments'
  and can_edit_board(((storage.foldername(name))[1])::uuid)
);
create policy "attachments remove" on storage.objects for delete to authenticated
using (
  bucket_id = 'attachments'
  and can_edit_board(((storage.foldername(name))[1])::uuid)
);

-- avatar এর জন্য আলাদা public bucket
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

create policy "avatar upload own" on storage.objects for insert to authenticated
with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatar update own" on storage.objects for update to authenticated
using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatar read own" on storage.objects for select to authenticated
using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- REALTIME ----------
alter publication supabase_realtime add table tasks, columns, comments, board_members;
-- delete event এও board_id যেন আসে (filter কাজ করার জন্য)
alter table tasks replica identity full;
alter table columns replica identity full;
alter table comments replica identity full;