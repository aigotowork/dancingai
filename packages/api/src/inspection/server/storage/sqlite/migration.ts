import type Database from "better-sqlite3";
import { ServerServiceError } from "../../domain/service-failure.js";

/** Forward-only schema 4; JSON payloads retain canonical records, columns enforce ownership. */
export const SQLITE_SCHEMA_VERSION = 4;
export const SQLITE_MIGRATION = `
CREATE TABLE foundation_meta(id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL, import_digest TEXT, import_mapping_digest TEXT);
CREATE TABLE foundation_projects(project_id TEXT PRIMARY KEY, id TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)), CHECK(project_id=id));
CREATE TABLE foundation_reviews(project_id TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)), PRIMARY KEY(project_id,id), FOREIGN KEY(project_id) REFERENCES foundation_projects(project_id));
CREATE TABLE foundation_bindings(project_id TEXT NOT NULL, id TEXT NOT NULL, review_id TEXT, data TEXT NOT NULL CHECK(json_valid(data)), PRIMARY KEY(project_id,id), FOREIGN KEY(project_id) REFERENCES foundation_projects(project_id), FOREIGN KEY(project_id,review_id) REFERENCES foundation_reviews(project_id,id));
CREATE TABLE foundation_credentials(project_id TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)), PRIMARY KEY(project_id,id), FOREIGN KEY(project_id) REFERENCES foundation_projects(project_id));
CREATE TABLE foundation_tickets(project_id TEXT NOT NULL, id TEXT NOT NULL, credential_id TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)), PRIMARY KEY(project_id,id), FOREIGN KEY(project_id,credential_id) REFERENCES foundation_credentials(project_id,id));
CREATE TABLE foundation_mutations(project_id TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)), PRIMARY KEY(project_id,id), FOREIGN KEY(project_id) REFERENCES foundation_projects(project_id));
CREATE TABLE foundation_activities(project_id TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)), PRIMARY KEY(project_id,id), FOREIGN KEY(project_id) REFERENCES foundation_projects(project_id));
CREATE TABLE foundation_issues(project_id TEXT NOT NULL, runtime_id TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)), PRIMARY KEY(project_id,runtime_id,id), FOREIGN KEY(project_id,runtime_id) REFERENCES foundation_bindings(project_id,id));
CREATE TABLE foundation_timeline(project_id TEXT NOT NULL, runtime_id TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)), PRIMARY KEY(project_id,runtime_id,id), FOREIGN KEY(project_id,runtime_id) REFERENCES foundation_bindings(project_id,id));
CREATE TABLE foundation_resolution_mutations(project_id TEXT NOT NULL, runtime_id TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)), PRIMARY KEY(project_id,runtime_id,id), FOREIGN KEY(project_id,runtime_id) REFERENCES foundation_bindings(project_id,id));
CREATE INDEX foundation_review_order ON foundation_reviews(project_id,json_extract(data,'$.createdAt'),id);
CREATE INDEX foundation_binding_review ON foundation_bindings(project_id,review_id,id);
CREATE UNIQUE INDEX foundation_credential_digest ON foundation_credentials(json_extract(data,'$.digest'));
CREATE UNIQUE INDEX foundation_ticket_digest ON foundation_tickets(json_extract(data,'$.digest'));
CREATE INDEX foundation_issue_order ON foundation_issues(project_id,json_extract(data,'$.createdAt'),runtime_id,id);
CREATE INDEX foundation_timeline_order ON foundation_timeline(project_id,json_extract(data,'$.occurredAt'),runtime_id,id);
INSERT INTO foundation_meta(id,version) VALUES(1,2);
`;

/** Version 1 tickets were exclusively durable; preserve their consumed state and attenuation. */
export const SQLITE_MIGRATE_1_TO_2 = `
CREATE TABLE foundation_bindings_new(project_id TEXT NOT NULL, id TEXT NOT NULL, review_id TEXT, data TEXT NOT NULL CHECK(json_valid(data)), PRIMARY KEY(project_id,id), FOREIGN KEY(project_id) REFERENCES foundation_projects(project_id), FOREIGN KEY(project_id,review_id) REFERENCES foundation_reviews(project_id,id));
INSERT INTO foundation_bindings_new SELECT * FROM foundation_bindings;
DROP TABLE foundation_bindings;
ALTER TABLE foundation_bindings_new RENAME TO foundation_bindings;
CREATE INDEX foundation_binding_review ON foundation_bindings(project_id,review_id,id);
UPDATE foundation_tickets SET data=json_set(data,'$.profile','durable-v1');
UPDATE foundation_meta SET version=2 WHERE id=1;
`;

/** Add operations to the same authority. Generated columns enforce immutable scoped relationships. */
export const SQLITE_MIGRATE_2_TO_3 = `
CREATE TABLE foundation_assets(project_id TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)), runtime_session_id TEXT GENERATED ALWAYS AS (json_extract(data,'$.runtimeSessionId')) STORED, PRIMARY KEY(project_id,id), FOREIGN KEY(project_id,runtime_session_id) REFERENCES foundation_bindings(project_id,id));
CREATE UNIQUE INDEX foundation_asset_reference ON foundation_assets(project_id,runtime_session_id,json_extract(data,'$.issueId'),json_extract(data,'$.referenceId'));
CREATE TABLE foundation_destinations(project_id TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)), PRIMARY KEY(project_id,id), FOREIGN KEY(project_id) REFERENCES foundation_projects(project_id));
CREATE TABLE foundation_deliveries(project_id TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)), event_id TEXT GENERATED ALWAYS AS (json_extract(data,'$.eventId')) STORED, destination_id TEXT GENERATED ALWAYS AS (json_extract(data,'$.destinationId')) STORED, PRIMARY KEY(project_id,id), FOREIGN KEY(project_id,event_id) REFERENCES foundation_activities(project_id,id), FOREIGN KEY(project_id,destination_id) REFERENCES foundation_destinations(project_id,id));
CREATE UNIQUE INDEX foundation_delivery_event ON foundation_deliveries(project_id,event_id,destination_id);
CREATE INDEX foundation_delivery_due ON foundation_deliveries(project_id,json_extract(data,'$.status'),json_extract(data,'$.nextAttemptAt'));
UPDATE foundation_meta SET version=3 WHERE id=1;
`;

/** Keep resolution replay identities after their active binding is replaced by a purge tombstone. */
export const SQLITE_MIGRATE_3_TO_4 = `
CREATE TABLE foundation_retention(project_id TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)), PRIMARY KEY(project_id,id), FOREIGN KEY(project_id) REFERENCES foundation_projects(project_id));
CREATE TABLE foundation_resolution_mutations_new(project_id TEXT NOT NULL, runtime_id TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)), PRIMARY KEY(project_id,runtime_id,id), FOREIGN KEY(project_id) REFERENCES foundation_projects(project_id));
INSERT INTO foundation_resolution_mutations_new SELECT * FROM foundation_resolution_mutations;
DROP TABLE foundation_resolution_mutations;
ALTER TABLE foundation_resolution_mutations_new RENAME TO foundation_resolution_mutations;
UPDATE foundation_meta SET version=4 WHERE id=1;
`;


/** Caller owns an isolated transaction and checks foreign keys before committing. */
export function upgradeSqliteSchema(db: Database.Database): number {
  const meta = db.prepare("SELECT id,version FROM foundation_meta LIMIT 2").all() as { id: number; version: number }[];
  const version = meta[0]?.version;
  if (meta.length !== 1 || meta[0]?.id !== 1 || version === undefined ||
      !Number.isInteger(version) || version < 1 || version > SQLITE_SCHEMA_VERSION)
    throw new ServerServiceError("corrupt-storage", "Unsupported SQLite schema version");
  if (version === 1) db.exec(SQLITE_MIGRATE_1_TO_2);
  if (version <= 2) db.exec(SQLITE_MIGRATE_2_TO_3);
  if (version <= 3) db.exec(SQLITE_MIGRATE_3_TO_4);
  return version;
}
