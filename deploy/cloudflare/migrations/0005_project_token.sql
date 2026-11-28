-- Keep the existing project verifier and project data. Replace the browser-session and vault stores.
CREATE TABLE IF NOT EXISTS acl_project_token_vault (
  project TEXT PRIMARY KEY REFERENCES acl_projects(id), sealed TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS acl_project_sessions (
  digest TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES acl_projects(id),
  origin TEXT NOT NULL, issuer TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS acl_project_sessions_project ON acl_project_sessions(project);
CREATE INDEX IF NOT EXISTS acl_project_sessions_expires ON acl_project_sessions(expires);
DROP TABLE acl_project_submit_tokens;
DROP TABLE acl_submit_sessions;
ALTER TABLE acl_projects DROP COLUMN submit;
ALTER TABLE acl_projects DROP COLUMN publish;
