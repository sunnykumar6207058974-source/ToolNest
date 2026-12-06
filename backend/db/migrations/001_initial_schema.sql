CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  plan_tier TEXT NOT NULL DEFAULT 'free' CHECK (plan_tier IN ('free')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  user_agent TEXT,
  ip_address TEXT,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS saved_presets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tool_id TEXT NOT NULL CHECK (tool_id IN ('image-compressor', 'image-resizer')),
  name TEXT NOT NULL,
  schema_version INTEGER NOT NULL DEFAULT 1,
  settings_json TEXT NOT NULL,
  last_used_at TEXT,
  use_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_saved_presets_user_tool
  ON saved_presets(user_id, tool_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_saved_presets_recent
  ON saved_presets(user_id, last_used_at DESC);

CREATE TABLE IF NOT EXISTS workspace_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tool_id TEXT NOT NULL CHECK (
    tool_id IN (
      'pdf-merger',
      'pdf-compressor',
      'image-compressor',
      'image-resizer',
      'word-counter'
    )
  ),
  action TEXT NOT NULL,
  item_count INTEGER NOT NULL DEFAULT 1 CHECK (item_count >= 1 AND item_count <= 200),
  summary_json TEXT NOT NULL,
  preset_id TEXT REFERENCES saved_presets(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_workspace_history_user_created
  ON workspace_history(user_id, created_at DESC);
