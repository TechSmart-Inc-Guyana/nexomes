-- NexOmes database schema. Paste into the Supabase SQL Editor and run; safe to re-run.

-- Property assessment requests from the assessment form on the public site.
-- Only the server APIs (secret key) can read or write: the form posts to /submit-assessment.
create table if not exists public.assessment_requests (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  reference     text not null check (char_length(reference) <= 40),
  name          text not null check (char_length(name) between 1 and 200),
  phone         text not null check (char_length(phone) <= 40),
  email         text not null check (char_length(email) <= 320),
  relationship  text check (char_length(relationship) <= 100),
  timeline      text check (char_length(timeline) <= 100),
  address       text not null check (char_length(address) between 1 and 300),
  city          text check (char_length(city) <= 120),
  state         text check (char_length(state) <= 40),
  zip           text check (char_length(zip) <= 10),
  place_id      text check (char_length(place_id) <= 300),
  property_type text check (char_length(property_type) <= 100),
  units         int check (units between 0 and 10000),
  beds          numeric(5,1) check (beds between 0 and 1000),
  baths         numeric(5,1) check (baths between 0 and 1000),
  occupancy     text check (char_length(occupancy) <= 100),
  distress      text[] not null check (cardinality(distress) between 1 and 10),
  condition     text check (char_length(condition) <= 100),
  notes         text check (char_length(notes) <= 4000)
);

create index if not exists assessment_requests_created_at_idx on public.assessment_requests (created_at desc);

-- Admin workflow: requests start open and are closed from the admin portal
alter table public.assessment_requests add column if not exists status text not null default 'open';
alter table public.assessment_requests add column if not exists closed_at timestamptz;
alter table public.assessment_requests drop constraint if exists assessment_requests_status_check;
alter table public.assessment_requests add constraint assessment_requests_status_check check (status in ('open', 'closed'));
-- Archived requests are hidden from the working lists but keep their status
alter table public.assessment_requests add column if not exists archived_at timestamptz;

-- Booked call: the slot the owner picked, and the Google Calendar event made for it
alter table public.assessment_requests add column if not exists call_at timestamptz;
alter table public.assessment_requests add column if not exists calendar_event_id text check (char_length(calendar_event_id) <= 1024);

-- No policies: nobody can read or write through the public API. The browser used to
-- insert directly; the form now goes through /submit-assessment.
alter table public.assessment_requests enable row level security;
drop policy if exists "Public can submit assessment requests" on public.assessment_requests;


-- ---------------------------------------------------------------------------------------------
-- NexOmes Team (/team/): staff sign-in, jobs, checklists, clock in/out, photos.
-- Only the server API (/team-api, secret key) can read or write. Safe to re-run.
-- ---------------------------------------------------------------------------------------------

-- People who can sign in. Only a manager can add a row; there is no self sign-up.
create table if not exists public.team_staff (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  name          text not null check (char_length(name) between 1 and 120),
  phone         text not null unique check (phone ~ '^[0-9]{10}$'),      -- US number, digits only
  pin_hash      text not null check (char_length(pin_hash) <= 300),      -- scrypt; the PIN itself is never stored
  role          text not null default 'staff' check (role in ('staff', 'manager')),
  team          text not null default 'cleaning' check (team in ('cleaning', 'property', 'office', 'rehab')),
  hourly_rate   numeric(8,2) check (hourly_rate between 0 and 1000),
  lang          text not null default 'en' check (lang in ('en', 'es')),
  active        boolean not null default true,
  failed_logins int not null default 0,
  locked_until  timestamptz,
  notice_ack_at timestamptz                                              -- accepted the location notice
);

-- A piece of work at a place. starts_at null = a standing job (for example the office) that is always listed.
create table if not exists public.team_jobs (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  title       text not null check (char_length(title) between 1 and 160),
  address     text check (char_length(address) <= 300),
  kind        text not null default 'cleaning' check (kind in ('cleaning', 'property', 'office', 'rehab')),
  starts_at   timestamptz,
  ends_at     timestamptz,
  notes       text check (char_length(notes) <= 4000),
  checklist   jsonb not null default '[]'::jsonb,                        -- the items: [{id, en, es}]; ticks are in team_checks
  status      text not null default 'scheduled' check (status in ('scheduled', 'in_progress', 'done', 'cancelled')),
  created_by  uuid references public.team_staff (id) on delete set null
);
create index if not exists team_jobs_starts_at_idx on public.team_jobs (starts_at);

-- Who is assigned to which job. Staff see only their own jobs.
create table if not exists public.team_job_staff (
  job_id   uuid not null references public.team_jobs (id) on delete cascade,
  staff_id uuid not null references public.team_staff (id) on delete cascade,
  primary key (job_id, staff_id)
);
create index if not exists team_job_staff_staff_idx on public.team_job_staff (staff_id);

-- One row per clock-in. Location is recorded at clock-in and clock-out only.
create table if not exists public.team_shifts (
  id            uuid primary key default gen_random_uuid(),
  staff_id      uuid not null references public.team_staff (id) on delete restrict,
  job_id        uuid references public.team_jobs (id) on delete set null,
  clock_in_at   timestamptz not null default now(),
  in_lat        double precision check (in_lat between -90 and 90),
  in_lng        double precision check (in_lng between -180 and 180),
  in_acc        real check (in_acc >= 0),
  in_no_loc     text check (char_length(in_no_loc) <= 300),              -- why there is no location, when there is none
  clock_out_at  timestamptz,
  out_lat       double precision check (out_lat between -90 and 90),
  out_lng       double precision check (out_lng between -180 and 180),
  out_acc       real check (out_acc >= 0),
  out_no_loc    text check (char_length(out_no_loc) <= 300),
  break_min     int not null default 0 check (break_min between 0 and 600),
  note          text check (char_length(note) <= 1000),
  edited_by     uuid references public.team_staff (id) on delete set null,
  edited_at     timestamptz,
  edit_reason   text check (char_length(edit_reason) <= 500),
  check (clock_out_at is null or clock_out_at > clock_in_at)
);
create index if not exists team_shifts_staff_in_idx on public.team_shifts (staff_id, clock_in_at desc);
create index if not exists team_shifts_in_idx on public.team_shifts (clock_in_at);
-- A person can have only one open shift
create unique index if not exists team_shifts_one_open_idx on public.team_shifts (staff_id) where clock_out_at is null;

-- Ticked checklist items. One row per tick, so two people ticking at once never overwrite each other.
create table if not exists public.team_checks (
  job_id   uuid not null references public.team_jobs (id) on delete cascade,
  item_id  text not null check (char_length(item_id) <= 40),
  staff_id uuid references public.team_staff (id) on delete set null,
  done_at  timestamptz not null default now(),
  primary key (job_id, item_id)
);

-- Photos live in the private storage bucket "team-photos"; this is the index of them.
create table if not exists public.team_photos (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  job_id     uuid not null references public.team_jobs (id) on delete cascade,
  staff_id   uuid references public.team_staff (id) on delete set null,
  shift_id   uuid references public.team_shifts (id) on delete set null,
  kind       text not null default 'after' check (kind in ('before', 'after', 'issue')),
  path       text not null unique check (char_length(path) <= 300),
  lat        double precision check (lat between -90 and 90),
  lng        double precision check (lng between -180 and 180),
  note       text check (char_length(note) <= 500)
);
create index if not exists team_photos_job_idx on public.team_photos (job_id, created_at);

-- No policies: nothing is reachable through the public API
alter table public.team_staff     enable row level security;
alter table public.team_jobs      enable row level security;
alter table public.team_job_staff enable row level security;
alter table public.team_shifts    enable row level security;
alter table public.team_checks    enable row level security;
alter table public.team_photos    enable row level security;

-- New Supabase projects no longer give the API roles data access to new tables automatically.
-- The staff app's server uses the secret key (service_role); nothing else gets access.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.team_staff, public.team_jobs, public.team_job_staff, public.team_shifts, public.team_checks, public.team_photos to service_role;
