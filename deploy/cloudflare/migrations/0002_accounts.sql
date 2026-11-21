-- Account and project ACL state for the shared API account store.
-- The singleton records the successful, atomic import of the legacy manifest.
CREATE TABLE IF NOT EXISTS acl_instance (
  singleton INTEGER PRIMARY KEY CHECK(singleton=1),
  server TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS acl_users (
  username TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK(role IN ('admin','user')),
  password TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS acl_sessions (
  digest TEXT PRIMARY KEY,
  username TEXT NOT NULL REFERENCES acl_users(username),
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS acl_sessions_user ON acl_sessions(username);
CREATE TABLE IF NOT EXISTS acl_projects (
  id TEXT PRIMARY KEY,
  storage_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  status TEXT NOT NULL,
  owner TEXT NOT NULL REFERENCES acl_users(username),
  origins TEXT NOT NULL,
  inspection INTEGER NOT NULL,
  submit TEXT NOT NULL,
  manage TEXT NOT NULL,
  publish TEXT
);
CREATE INDEX IF NOT EXISTS acl_projects_owner ON acl_projects(owner,id);
