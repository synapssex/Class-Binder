-- =====================================================================
-- Class Binder — database setup for Supabase
-- Paste this whole file into Supabase → SQL Editor → New query → Run.
-- Safe to run once on a fresh project.
-- =====================================================================

-- ---------- Settings (one row) ----------
create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  require_approval boolean not null default false
);
insert into public.settings (id) values (1) on conflict do nothing;

-- ---------- Profiles (one per signed-in person) ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  avatar_url text,
  role text not null default 'member' check (role in ('member', 'admin')),
  approved boolean not null default true,
  created_at timestamptz not null default now()
);

-- Helper checks used by the security rules below
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and approved);
$$;

-- Make a profile automatically when someone signs in for the first time
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name, avatar_url, approved)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url',
    not coalesce((select require_approval from public.settings where id = 1), false)
  );
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Members can't promote or approve themselves
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.role := old.role;
    new.approved := old.approved;
  end if;
  return new;
end $$;

drop trigger if exists guard_profile on public.profiles;
create trigger guard_profile before update on public.profiles
  for each row execute function public.guard_profile();

-- ---------- Classes and sections ----------
create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text default '',
  description text default '',
  color text default '#2346d6',
  position int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.sections (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  name text not null,
  position int not null default 0
);

-- ---------- Notes ----------
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  section_id uuid references public.sections (id) on delete set null,
  author_id uuid references public.profiles (id) on delete set null default auth.uid(),
  title text not null default 'Untitled',
  body text not null default '',
  tags text[] not null default '{}',
  status text not null default 'published' check (status in ('draft', 'published')),
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);
create index if not exists notes_class_idx on public.notes (class_id);
create index if not exists notes_author_idx on public.notes (author_id);

-- Keep updated_at fresh, and only admins can pin
create or replace function public.guard_note() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.updated_at := now();
    new.created_at := old.created_at;
    new.author_id := old.author_id;
    if auth.uid() is not null and not public.is_admin() then new.pinned := old.pinned; end if;
  else
    if auth.uid() is not null and not public.is_admin() then new.pinned := false; end if;
  end if;
  return new;
end $$;

drop trigger if exists guard_note on public.notes;
create trigger guard_note before insert or update on public.notes
  for each row execute function public.guard_note();

-- ---------- Attachments (images, videos, files) ----------
create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.notes (id) on delete cascade,
  path text not null,
  name text not null default 'file',
  mime text not null default 'application/octet-stream',
  size bigint not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists attachments_note_idx on public.attachments (note_id);

-- =====================================================================
-- Security rules (Row Level Security)
-- Only signed-in, approved classmates can read anything.
-- =====================================================================
alter table public.settings    enable row level security;
alter table public.profiles    enable row level security;
alter table public.classes     enable row level security;
alter table public.sections    enable row level security;
alter table public.notes       enable row level security;
alter table public.attachments enable row level security;

-- settings
create policy "settings readable" on public.settings for select to authenticated using (true);
create policy "settings admin edit" on public.settings for update to authenticated using (public.is_admin());

-- profiles
create policy "profiles readable" on public.profiles for select to authenticated using (true);
create policy "edit own profile" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy "admins edit profiles" on public.profiles for update to authenticated using (public.is_admin());

-- classes + sections: everyone reads, admins change
create policy "classes readable" on public.classes for select to authenticated using (public.is_member());
create policy "classes admin insert" on public.classes for insert to authenticated with check (public.is_admin());
create policy "classes admin update" on public.classes for update to authenticated using (public.is_admin());
create policy "classes admin delete" on public.classes for delete to authenticated using (public.is_admin());

create policy "sections readable" on public.sections for select to authenticated using (public.is_member());
create policy "sections admin insert" on public.sections for insert to authenticated with check (public.is_admin());
create policy "sections admin update" on public.sections for update to authenticated using (public.is_admin());
create policy "sections admin delete" on public.sections for delete to authenticated using (public.is_admin());

-- notes: published notes for all members; drafts only for their author
create policy "notes readable" on public.notes for select to authenticated
  using (public.is_member() and (status = 'published' or author_id = auth.uid()));
create policy "notes create own" on public.notes for insert to authenticated
  with check (public.is_member() and author_id = auth.uid());
create policy "notes edit own or admin" on public.notes for update to authenticated
  using (author_id = auth.uid() or public.is_admin())
  with check (author_id = auth.uid() or public.is_admin());
create policy "notes delete own or admin" on public.notes for delete to authenticated
  using (author_id = auth.uid() or public.is_admin());

-- attachments follow their note
create policy "attachments readable" on public.attachments for select to authenticated
  using (public.is_member() and exists (select 1 from public.notes n where n.id = note_id));
create policy "attachments add to own note" on public.attachments for insert to authenticated
  with check (exists (select 1 from public.notes n where n.id = note_id and (n.author_id = auth.uid() or public.is_admin())));
create policy "attachments delete own or admin" on public.attachments for delete to authenticated
  using (public.is_admin() or exists (select 1 from public.notes n where n.id = note_id and n.author_id = auth.uid()));

-- =====================================================================
-- File storage bucket (private; files are shown with short-lived links)
-- 50 MB per file is the Free plan maximum.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit)
values ('notes', 'notes', false, 52428800)
on conflict (id) do nothing;

create policy "members read files" on storage.objects for select to authenticated
  using (bucket_id = 'notes' and public.is_member());
create policy "members upload to own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'notes' and public.is_member() and (storage.foldername(name))[1] = auth.uid()::text);
create policy "delete own files or admin" on storage.objects for delete to authenticated
  using (bucket_id = 'notes' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- =====================================================================
-- Starter classes (rename any of these later in the Admin panel)
-- =====================================================================
insert into public.classes (name, code, description, color, position) values
  ('Hardware & Networking', 'Cisco', 'Cisco chapters, labs and network diagrams.', '#2346d6', 1),
  ('Database Development', 'CS217', 'SQL, ERDs, normalisation and past papers.', '#d6452f', 2),
  ('C++ Programming', 'CS260', 'OOP, code samples, labs and practice problems.', '#0f8a7e', 3),
  ('Research', 'CS218', 'Research methods, proposals and referencing.', '#c98418', 4),
  ('Technical Writing', 'LC302', 'Reports, proposals and the group project.', '#7a3fd1', 5),
  ('Human Resources', 'GE205', 'HR notes, case studies and exam prep.', '#c2387a', 6),
  ('Class 7', 'Rename me', 'Admin: rename this class in the Admin panel.', '#2f7fd8', 7),
  ('Class 8', 'Rename me', 'Admin: rename this class in the Admin panel.', '#5b6b2e', 8);

insert into public.sections (class_id, name, position)
select c.id, s.name, s.pos
from public.classes c
cross join (values ('Lecture notes', 1), ('Past papers', 2), ('Assignments', 3), ('Video guides', 4)) as s(name, pos);

-- =====================================================================
-- Admin requests: members can ask to become an admin; admins approve
-- =====================================================================
create table if not exists public.admin_requests (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  reason text not null default '' check (char_length(reason) <= 300),
  created_at timestamptz not null default now()
);
alter table public.admin_requests enable row level security;
create policy "request admin for yourself" on public.admin_requests for insert to authenticated
  with check (user_id = auth.uid() and public.is_member() and not public.is_admin());
create policy "see own request or all if admin" on public.admin_requests for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy "cancel own request or admin decides" on public.admin_requests for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- =====================================================================
-- Rich-text notes (Docs-style editor) and storage usage
-- =====================================================================
alter table public.notes add column if not exists body_format text not null default 'markdown';
alter table public.notes add column if not exists body_delta jsonb;
create or replace function public.storage_used() returns bigint
language sql stable security definer set search_path = public as $$
  select case when public.is_member() then coalesce(sum(size), 0)::bigint else 0 end from public.attachments;
$$;
grant execute on function public.storage_used() to authenticated;

-- =====================================================================
-- Group chat: a General room plus one room per class, live updates
-- =====================================================================
create table if not exists public.messages (
  id bigint generated always as identity primary key,
  room text not null default 'general' check (char_length(room) <= 64),
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists messages_room_idx on public.messages (room, created_at desc);
alter table public.messages enable row level security;
create policy "members read chat" on public.messages for select to authenticated using (public.is_member());
create policy "members send as themselves" on public.messages for insert to authenticated
  with check (public.is_member() and author_id = auth.uid());
create policy "delete own message or admin" on public.messages for delete to authenticated
  using (author_id = auth.uid() or public.is_admin());
-- Send new and deleted messages to open chat windows instantly
alter publication supabase_realtime add table public.messages;

-- =====================================================================
-- Profile photos: a public "avatars" bucket, 2 MB max, images only
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
create policy "upload own avatar" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and public.is_member() and (storage.foldername(name))[1] = auth.uid()::text);
create policy "see avatars" on storage.objects for select to authenticated using (bucket_id = 'avatars');
create policy "delete own avatar" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- Profile photo links may only point at our own avatar storage or Google's photo server
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.role := old.role;
    new.approved := old.approved;
  end if;
  if new.avatar_url is distinct from old.avatar_url and new.avatar_url is not null
     and new.avatar_url not like 'https://%.supabase.co/storage/v1/object/public/avatars/%'
     and new.avatar_url not like 'https://lh3.googleusercontent.com/%' then
    new.avatar_url := old.avatar_url;
  end if;
  return new;
end $$;

-- =====================================================================
-- Deadlines and exam dates (any member can add; author or admin removes)
-- =====================================================================
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  class_id uuid references public.classes (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  kind text not null default 'assignment' check (kind in ('assignment', 'exam', 'quiz', 'presentation', 'other')),
  due_at timestamptz not null,
  details text not null default '' check (char_length(details) <= 500),
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists events_due_idx on public.events (due_at);
alter table public.events enable row level security;
create policy "members read dates" on public.events for select to authenticated using (public.is_member());
create policy "members add dates" on public.events for insert to authenticated
  with check (public.is_member() and created_by = auth.uid());
create policy "author or admin edits dates" on public.events for update to authenticated
  using (created_by = auth.uid() or public.is_admin());
create policy "author or admin removes dates" on public.events for delete to authenticated
  using (created_by = auth.uid() or public.is_admin());

-- =====================================================================
-- Saved notes (each person sees only their own list)
-- =====================================================================
create table if not exists public.saved_notes (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  note_id uuid not null references public.notes (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, note_id)
);
alter table public.saved_notes enable row level security;
create policy "see own saved" on public.saved_notes for select to authenticated using (user_id = auth.uid());
create policy "save for yourself" on public.saved_notes for insert to authenticated
  with check (user_id = auth.uid() and public.is_member());
create policy "unsave your own" on public.saved_notes for delete to authenticated using (user_id = auth.uid());
