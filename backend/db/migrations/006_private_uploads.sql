-- Existing private_files bytes stay intact. A completed upload has a matching
-- private_files entry for ordering, with the actual contents in private storage.
CREATE TABLE private_uploads (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  size INTEGER NOT NULL CHECK (size BETWEEN 1 AND 104857600),
  mime TEXT NOT NULL,
  expires_at INTEGER
);
CREATE INDEX private_uploads_owner ON private_uploads(owner, expires_at);
CREATE INDEX private_uploads_expiry ON private_uploads(expires_at) WHERE expires_at IS NOT NULL;
