create extension if not exists pgcrypto;

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default timezone('utc', now()),
  reviewed_at timestamptz,
  reject_reason text,
  event_status text not null default 'scheduled'
    check (event_status in ('scheduled', 'cancelled', 'postponed', 'rescheduled', 'sold-out')),
  last_changed_at timestamptz,
  change_note text,
  submitter_email text,
  title text not null,
  date date not null,
  start_time time not null,
  end_time time not null,
  timezone text not null,
  venue_name text not null,
  address text not null,
  city text not null,
  region text not null default '',
  country_code text not null,
  latitude double precision not null,
  longitude double precision not null,
  artists jsonb not null,
  style text not null,
  description text not null,
  ticket_url text,
  price_min double precision,
  price_max double precision,
  currency text,
  age_restriction text
);

create index submissions_status_date_idx
  on public.submissions (status, date);

alter table public.submissions enable row level security;

comment on table public.submissions is
  'Private submissions; access is restricted to trusted Edge Functions using the service role.';
