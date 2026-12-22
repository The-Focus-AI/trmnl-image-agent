-- Rebuild only from the batches selected by their committed manifests.
-- Version 1 observations have no original or photo metadata.
BEGIN TRANSACTION;
CREATE SCHEMA IF NOT EXISTS bronze;
CREATE SCHEMA IF NOT EXISTS silver;
CREATE SCHEMA IF NOT EXISTS gold;
CREATE OR REPLACE TABLE observations AS
SELECT * FROM read_parquet($OBSERVATIONS, union_by_name=true);
CREATE OR REPLACE TABLE source_checks AS
SELECT * FROM read_parquet($CHECKS);
CREATE OR REPLACE VIEW bronze.observations AS SELECT * FROM main.observations;
CREATE OR REPLACE VIEW bronze.source_checks AS SELECT * FROM main.source_checks;
CREATE OR REPLACE TABLE bronze.photo_occurrences AS
SELECT * FROM read_parquet($PHOTOS);

CREATE OR REPLACE VIEW silver.observations AS
SELECT * FROM bronze.observations
QUALIFY row_number() OVER (
  PARTITION BY id ORDER BY fetchedAt DESC, ingestedAt DESC, batchId DESC
) = 1;

-- Edits to a caption produce distinct evidence records for the graph. The
-- latest post by shortcode is also available for counting and editorial use.
CREATE OR REPLACE VIEW silver.instagram_posts AS
SELECT * FROM silver.observations
WHERE nativeId IS NOT NULL AND regexp_matches(url, '^https://(www[.])?instagram[.]com/')
QUALIFY row_number() OVER (
  PARTITION BY nativeId ORDER BY fetchedAt DESC, ingestedAt DESC, batchId DESC, id DESC
) = 1;

-- One binary can appear in multiple posts, batches or carousel positions.
CREATE OR REPLACE VIEW silver.photos AS
SELECT DISTINCT artifactId, mimeType, byteLength FROM bronze.photo_occurrences;

-- Join on the exact fetch as well as the post, so a replacement or removed
-- photo never leaks from an older capture into the current post.
CREATE OR REPLACE VIEW gold.photo_lineage AS
SELECT o.batchId, o.recordHash, o.id AS observationId, o.sourceId, o.nativeId,
       o.url, o.fetchedAt, o.rawArtifactId, p.position, a.artifactId, a.mimeType, a.byteLength
FROM silver.observations o
JOIN bronze.photo_occurrences p
  ON p.batchId = o.batchId AND p.observationId = o.id AND p.recordHash = o.recordHash
  AND p.rawArtifactId = o.rawArtifactId
JOIN silver.photos a ON a.artifactId = p.artifactId;

CREATE OR REPLACE VIEW gold.observations AS
WITH galleries AS (
  SELECT observationId, list(struct_pack(
    artifactId := artifactId, "position" := "position", mimeType := mimeType, byteLength := byteLength
  ) ORDER BY position) AS media
  FROM gold.photo_lineage GROUP BY observationId
)
SELECT o.*, CASE WHEN o.rawArtifactId IS NOT NULL THEN coalesce(g.media, []) END AS media
FROM silver.observations o LEFT JOIN galleries g ON g.observationId = o.id;

-- Keep existing local SQL and the pre-migration warehouse readable.
CREATE OR REPLACE VIEW effective_observations AS SELECT * FROM silver.observations;
COMMIT;

SELECT id, sourceId, url, title, text, nativeId, subjectId, batchId, recordHash,
       rawArtifactId, media, mediaErrors,
       strftime(fetchedAt, '%Y-%m-%dT%H:%M:%S.%gZ') AS fetchedAt,
       strftime(publishedAt, '%Y-%m-%dT%H:%M:%S.%gZ') AS publishedAt
FROM gold.observations ORDER BY id;
