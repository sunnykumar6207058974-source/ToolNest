CREATE TABLE private_files (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  content BLOB NOT NULL
);
CREATE INDEX private_files_owner ON private_files(owner);
