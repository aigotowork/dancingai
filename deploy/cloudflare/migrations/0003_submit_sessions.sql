CREATE TABLE IF NOT EXISTS acl_submit_sessions (
  digest TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES acl_projects(id),
  origin TEXT NOT NULL, issuer TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS acl_submit_sessions_project ON acl_submit_sessions(project);
CREATE INDEX IF NOT EXISTS acl_submit_sessions_expires ON acl_submit_sessions(expires);
