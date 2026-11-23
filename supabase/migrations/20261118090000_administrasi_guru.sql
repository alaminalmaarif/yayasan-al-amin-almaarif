-- Modul Administrasi Guru: seluruh akses data dilakukan melalui Edge Function
-- yang memverifikasi sesi PIN. Tidak mengubah tabel/policy aplikasi lama.
create extension if not exists pgcrypto;

create table if not exists public.ag_pin_sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.ag_teachers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ag_academic_years (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.ag_rpph (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid references public.ag_teachers(id) on delete set null,
  teacher_name text not null,
  class_name text not null check (class_name in ('A','B')),
  semester text not null check (semester in ('1','2')),
  academic_year text not null,
  month_no integer not null check (month_no between 1 and 12),
  week_no integer not null check (week_no between 1 and 6),
  plan_date date not null,
  theme text not null default '',
  subtheme text not null default '',
  learning_steps text not null default '',
  learning_media text not null default '',
  objectives text not null default '',
  status text not null default 'draft' check (status in ('draft','saved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (teacher_name,class_name,semester,academic_year,plan_date)
);
create index if not exists ag_rpph_filter_idx on public.ag_rpph(teacher_name,class_name,semester,academic_year,month_no,week_no);

create table if not exists public.ag_journals (
  id uuid primary key default gen_random_uuid(),
  rpph_id uuid references public.ag_rpph(id) on delete set null,
  teacher_name text not null,
  class_name text not null check (class_name in ('A','B')),
  semester text not null check (semester in ('1','2')),
  academic_year text not null,
  month_no integer not null check (month_no between 1 and 12),
  week_no integer not null check (week_no between 1 and 6),
  journal_date date not null,
  theme text not null default '',
  subtheme text not null default '',
  implementation text not null default '',
  achievement text not null default '',
  obstacles text not null default '',
  follow_up text not null default '',
  follow_up_when text not null default 'Sesuai kebutuhan',
  follow_up_date date,
  follow_up_done boolean not null default false,
  status text not null default 'draft' check (status in ('draft','saved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (teacher_name,class_name,semester,academic_year,journal_date)
);
create index if not exists ag_journal_filter_idx on public.ag_journals(teacher_name,class_name,semester,academic_year,month_no,week_no);

create table if not exists public.ag_student_documents (
  id uuid primary key default gen_random_uuid(),
  document_type text not null check (document_type in ('portofolio','raport')),
  student_name text not null,
  class_name text not null check (class_name in ('A','B')),
  semester text not null check (semester in ('1','2')),
  academic_year text not null,
  file_name text not null,
  drive_file_id text not null,
  drive_url text not null,
  created_at timestamptz not null default now()
);
create index if not exists ag_docs_filter_idx on public.ag_student_documents(document_type,student_name,class_name,semester,academic_year);

-- Tabel baru hanya dapat dibaca/ditulis oleh service role melalui Edge Function.
do $$ declare t text; begin
  foreach t in array array['ag_pin_sessions','ag_teachers','ag_academic_years','ag_rpph','ag_journals','ag_student_documents'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('drop policy if exists %I on public.%I',t||'_deny_anon',t);
    execute format('create policy %I on public.%I for all to anon, authenticated using (false) with check (false)',t||'_deny_anon',t);
  end loop;
end $$;

insert into public.ag_academic_years(name) values
('2026/2027'),('2027/2028'),('2028/2029'),('2029/2030'),('2030/2031')
on conflict (name) do nothing;
