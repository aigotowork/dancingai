-- Optional account-managed recovery; project authorization still uses the verifier in acl_projects.
CREATE TABLE IF NOT EXISTS acl_project_submit_tokens (
  project TEXT PRIMARY KEY REFERENCES acl_projects(id),
  sealed TEXT NOT NULL
);
