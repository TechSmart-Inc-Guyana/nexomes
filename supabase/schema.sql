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

-- NexOmes Cleaning requests from the form at /cleaning/. Only the server API (secret key)
-- can read or write: the form posts to /submit-cleaning.
create table if not exists public.cleaning_requests (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  reference     text not null check (char_length(reference) <= 40),
  status        text not null default 'pending' check (status in ('pending', 'confirmed', 'done', 'cancelled')),
  service       text not null check (service in ('str', 'standard', 'deep', 'moveout', 'post')),
  town          text check (char_length(town) <= 80),
  bedrooms      text check (char_length(bedrooms) <= 40),
  sqft          int check (sqft between 0 and 100000),
  laundry_loads int not null default 0 check (laundry_loads between 0 and 10),
  pets          boolean not null default false,
  inside_oven   boolean not null default false,
  inside_fridge boolean not null default false,
  estimate      int check (estimate between 0 and 100000),
  checkout_at   timestamptz,
  checkin_at    timestamptz,
  clean_date    date,
  clean_window  text check (clean_window in ('am', 'mid', 'pm', 'sun')),
  name          text not null check (char_length(name) between 1 and 200),
  email         text not null check (char_length(email) <= 320),
  phone         text check (char_length(phone) <= 40),
  address       text check (char_length(address) <= 300),
  notes         text check (char_length(notes) <= 4000),
  source        text check (char_length(source) <= 200),
  calendar_event_id text check (char_length(calendar_event_id) <= 1024)
);

create index if not exists cleaning_requests_created_at_idx on public.cleaning_requests (created_at desc);

-- No policies: nobody can read or write through the public API.
alter table public.cleaning_requests enable row level security;
