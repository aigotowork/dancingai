CREATE TABLE feedback_documents (
  namespace TEXT NOT NULL COLLATE BINARY,
  address TEXT NOT NULL COLLATE BINARY,
  metadata_json TEXT NOT NULL CHECK(json_valid(metadata_json) AND json_type(metadata_json) = 'object'),
  content_json TEXT NOT NULL CHECK(json_valid(content_json) AND json_type(content_json) = 'text'),
  revision TEXT NOT NULL DEFAULT (lower(hex(randomblob(16)))),
  document_bytes INTEGER GENERATED ALWAYS AS (
    length(CAST(metadata_json AS BLOB)) + length(CAST(content_json AS BLOB))
  ) STORED CHECK(document_bytes <= 1000000),
  schema_name TEXT GENERATED ALWAYS AS (
    CASE WHEN json_type(metadata_json, '$.schema') = 'text' THEN json_extract(metadata_json, '$.schema') END
  ) VIRTUAL,
  PRIMARY KEY (namespace, address)
) STRICT;

CREATE INDEX feedback_documents_schema ON feedback_documents(namespace, schema_name, address);
