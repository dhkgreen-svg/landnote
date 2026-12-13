-- AI 자가 진화 엔진: 듀얼 모드(PARK / GOLF) 텔레메트리 큐, AI 제안서, 구장 마스터 OTA, 무료 AI 스캔권
-- Generated for ParkOn (PARKY APP)

create table if not exists public.ai_telemetry_queue (
  id text primary key,
  sport_type text not null check (sport_type in ('PARK', 'GOLF')),
  event_type text not null check (event_type in (
    'COURSE_SPEC_CHANGE',
    'HOLE_STRATEGY_STATS',
    'FIELD_CONDITION_REPORT',
    'OCR_CORRECTION'
  )),
  course_id text not null,
  course_name text not null,
  member_code text,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'PENDING' check (status in ('PENDING', 'REFINED', 'APPLIED', 'REJECTED')),
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_telemetry_queue_status_sport
  on public.ai_telemetry_queue (status, sport_type, course_id, created_at desc);

create table if not exists public.ai_fleet_proposals (
  id text primary key,
  sport_type text not null check (sport_type in ('PARK', 'GOLF')),
  event_type text not null,
  course_id text not null,
  course_name text not null,
  confidence_score integer not null default 70 check (confidence_score >= 0 and confidence_score <= 100),
  ai_summary text not null,
  recommended_updates jsonb not null default '{}'::jsonb,
  source_telemetry_ids text[] not null default '{}',
  contributor_codes text[] not null default '{}',
  status text not null default 'PENDING_REVIEW' check (status in ('PENDING_REVIEW', 'APPROVED', 'REJECTED')),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.courses_master (
  course_id text primary key,
  course_name text not null,
  sport_type text not null default 'PARK' check (sport_type in ('PARK', 'GOLF')),
  total_courses integer,
  holes_metadata jsonb not null default '[]'::jsonb,
  tee_box_specs jsonb not null default '{}'::jsonb,
  smart_caddy_tips jsonb not null default '{}'::jsonb,
  today_condition jsonb,
  ota_version integer not null default 1,
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_scan_credits (
  member_code text primary key,
  credits integer not null default 0,
  notifications jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
