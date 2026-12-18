CREATE TABLE IF NOT EXISTS cloud_projects (
  slug TEXT PRIMARY KEY,
  owner_hash TEXT NOT NULL,
  owner_label TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  location_label TEXT NOT NULL DEFAULT '',
  building_type TEXT NOT NULL DEFAULT 'family_house',
  gross_area_m2 REAL NOT NULL DEFAULT 0,
  total_eur REAL NOT NULL DEFAULT 0,
  is_public INTEGER NOT NULL DEFAULT 1,
  presentation_mode INTEGER NOT NULL DEFAULT 0,
  sender_note TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cloud_projects_owner
  ON cloud_projects (owner_hash, updated_at DESC);
