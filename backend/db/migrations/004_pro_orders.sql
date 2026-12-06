CREATE TABLE IF NOT EXISTS pro_orders (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES pro_workspaces(id),
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'created',
  payment_id TEXT UNIQUE,
  created_at TEXT NOT NULL,
  paid_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_pro_orders_workspace
  ON pro_orders(workspace_id, created_at DESC);
