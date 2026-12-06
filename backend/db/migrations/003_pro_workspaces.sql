CREATE TABLE pro_workspaces(id TEXT PRIMARY KEY, owner_id TEXT NOT NULL UNIQUE REFERENCES users(id), name TEXT NOT NULL);
CREATE TABLE pro_members(workspace_id TEXT NOT NULL REFERENCES pro_workspaces(id), user_id TEXT NOT NULL REFERENCES users(id), role TEXT NOT NULL CHECK(role IN ('owner','member')), PRIMARY KEY(workspace_id,user_id));
CREATE TABLE pro_assets(id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES pro_workspaces(id), kind TEXT NOT NULL CHECK(kind IN ('recipe','brand')), name TEXT NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE pro_invites(id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES pro_workspaces(id), email TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, expires_at INTEGER NOT NULL, accepted_at INTEGER);
CREATE TABLE pro_billing(workspace_id TEXT PRIMARY KEY REFERENCES pro_workspaces(id), subscription_id TEXT UNIQUE, status TEXT NOT NULL DEFAULT 'none', current_end INTEGER NOT NULL DEFAULT 0, cancel_scheduled INTEGER NOT NULL DEFAULT 0);
CREATE TABLE pro_webhook_events(id TEXT PRIMARY KEY, received_at TEXT NOT NULL);
