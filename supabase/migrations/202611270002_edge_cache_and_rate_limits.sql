create table public.edge_cache (
  key text primary key,
  value jsonb not null,
  expires_at timestamptz not null
);

alter table public.edge_cache enable row level security;
create index edge_cache_expires_at_idx on public.edge_cache (expires_at);

create table public.submission_rate_limits (
  bucket text primary key,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count >= 0)
);

alter table public.submission_rate_limits enable row level security;

create function public.consume_submission_rate_limit(
  p_bucket text,
  p_window_seconds integer default 3600,
  p_max_requests integer default 5
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  allowed boolean;
begin
  insert into public.submission_rate_limits (bucket, window_started_at, request_count)
  values (p_bucket, timezone('utc', now()), 1)
  on conflict (bucket) do update
    set window_started_at = case
      when public.submission_rate_limits.window_started_at
        <= timezone('utc', now()) - make_interval(secs => p_window_seconds)
        then timezone('utc', now())
      else public.submission_rate_limits.window_started_at
    end,
    request_count = case
      when public.submission_rate_limits.window_started_at
        <= timezone('utc', now()) - make_interval(secs => p_window_seconds)
        then 1
      else public.submission_rate_limits.request_count + 1
    end
  returning request_count <= p_max_requests into allowed;

  return allowed;
end;
$$;

revoke all on function public.consume_submission_rate_limit(text, integer, integer) from public;
grant execute on function public.consume_submission_rate_limit(text, integer, integer) to service_role;
