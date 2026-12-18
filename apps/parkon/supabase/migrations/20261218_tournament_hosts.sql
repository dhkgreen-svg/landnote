-- =========================================================================
-- TOURNAMENT HOSTS & CHRONICLE RELATIONAL SCHEMA (500 ~ 5,000+명 규모 대비)
-- =========================================================================

CREATE TABLE IF NOT EXISTS public.tournament_hosts (
  slug TEXT PRIMARY KEY,
  brand_name TEXT NOT NULL,
  subtitle TEXT,
  logo_url TEXT,
  youtube_url TEXT,
  website_url TEXT,
  theme_color TEXT NOT NULL DEFAULT 'emerald',
  plan_tier TEXT NOT NULL DEFAULT 'FREE',
  sponsors JSONB NOT NULL DEFAULT '[]'::jsonb,
  owner_pin_hash TEXT NOT NULL,
  staff_pin_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.host_tournaments (
  id TEXT PRIMARY KEY,
  host_slug TEXT NOT NULL REFERENCES public.tournament_hosts(slug) ON DELETE CASCADE,
  edition_label TEXT NOT NULL DEFAULT '공식 대회',
  title TEXT NOT NULL,
  held_at DATE NOT NULL DEFAULT CURRENT_DATE,
  course_name TEXT NOT NULL DEFAULT '파크골프장',
  total_participants INTEGER NOT NULL DEFAULT 0,
  winner_name TEXT NOT NULL DEFAULT '미정',
  winner_score INTEGER NOT NULL DEFAULT 0,
  source_type TEXT NOT NULL DEFAULT 'EXCEL',
  youtube_url TEXT,
  notes TEXT,
  photo_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_host_tournaments_slug_date
  ON public.host_tournaments (host_slug, held_at DESC);

CREATE TABLE IF NOT EXISTS public.host_tournament_entries (
  id TEXT PRIMARY KEY,
  tournament_id TEXT NOT NULL REFERENCES public.host_tournaments(id) ON DELETE CASCADE,
  rank INTEGER NOT NULL DEFAULT 0,
  player_name TEXT NOT NULL,
  division TEXT,
  gender TEXT,
  club_or_region TEXT,
  group_number TEXT,
  course_scores JSONB,
  total_score INTEGER NOT NULL,
  hole_in_one_count INTEGER NOT NULL DEFAULT 0,
  staff_name TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_host_entries_tournament_rank
  ON public.host_tournament_entries (tournament_id, rank ASC, total_score ASC);

CREATE INDEX IF NOT EXISTS idx_host_entries_player_search
  ON public.host_tournament_entries (tournament_id, player_name);
