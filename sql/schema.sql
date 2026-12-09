-- Run once in Neon SQL Editor
CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public_rooms (
  id TEXT PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS public_rooms_created_at_idx ON public_rooms (created_at);
