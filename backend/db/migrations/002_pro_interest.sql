CREATE TABLE IF NOT EXISTS pro_interest (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  use_case TEXT NOT NULL CHECK (use_case IN ('shop', 'creator', 'agency', 'other')),
  requested_feature TEXT NOT NULL CHECK (requested_feature IN ('recipes', 'brand-kits', 'team-library', 'automation')),
  consent_version TEXT NOT NULL,
  created_at TEXT NOT NULL
);
