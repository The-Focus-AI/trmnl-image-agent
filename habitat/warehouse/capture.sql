-- Read a validated batch in its private staging directory. Only the SHA-256
-- batch ID is substituted. Original post JSON and image bytes stay in the lake.
CREATE TEMP TABLE acquisition AS
SELECT '$BATCH_ID' AS batchId, current_timestamp AS ingestedAt, *
FROM read_json('observations.json', format='array', columns={
  id:'VARCHAR', sourceId:'VARCHAR', url:'VARCHAR', title:'VARCHAR',
  text:'VARCHAR', fetchedAt:'TIMESTAMPTZ', nativeId:'VARCHAR',
  publishedAt:'TIMESTAMPTZ', subjectId:'VARCHAR', recordHash:'VARCHAR',
  rawArtifactId:'VARCHAR', mediaErrors:'INTEGER',
  media:'STRUCT(artifactId VARCHAR, position INTEGER, mimeType VARCHAR, byteLength BIGINT)[]'
});

COPY (SELECT * EXCLUDE(media) FROM acquisition)
TO 'observations.parquet' (FORMAT PARQUET, COMPRESSION ZSTD);

COPY (
  SELECT batchId, id AS observationId, recordHash, rawArtifactId, unnest(photo)
  FROM acquisition, unnest(media) AS photos(photo)
) TO 'photo_occurrences.parquet' (FORMAT PARQUET, COMPRESSION ZSTD);

COPY (
  SELECT '$BATCH_ID' AS batchId, current_timestamp AS ingestedAt, *
  FROM read_json('checks.json', format='array', columns={
    sourceId:'VARCHAR', status:'VARCHAR', count:'INTEGER', detail:'VARCHAR'
  })
) TO 'checks.parquet' (FORMAT PARQUET, COMPRESSION ZSTD);

SELECT (SELECT count(*) FROM 'observations.parquet') AS observations,
       (SELECT count(*) FROM 'checks.parquet') AS checks,
       (SELECT count(*) FROM 'photo_occurrences.parquet') AS photos;
