BEGIN;
CREATE OR REPLACE TABLE bronze.civic_links AS
SELECT * FROM read_json('links.jsonl', format='newline_delimited', columns={
    board:'VARCHAR', date:'VARCHAR', kind:'VARCHAR', title:'VARCHAR', source:'VARCHAR',
    url:'VARCHAR', origin:'VARCHAR', issue:'VARCHAR', sha256:'VARCHAR', format:'VARCHAR',
    size:'BIGINT', fetched:'TIMESTAMPTZ', status:'VARCHAR', superseded:'BOOLEAN', dateNote:'VARCHAR'
});
CREATE OR REPLACE TABLE silver.civic_documents AS
SELECT * FROM read_json('documents.jsonl', format='newline_delimited', columns={
    sha256:'VARCHAR', board:'VARCHAR', date:'VARCHAR', kind:'VARCHAR', url:'VARCHAR',
    title:'VARCHAR', pages:'VARCHAR[]', ocr:'INTEGER[]', sparse:'INTEGER[]'
});
CREATE OR REPLACE TABLE silver.civic_actions AS
SELECT * FROM read_json('actions.jsonl', format='newline_delimited', columns={
    id:'VARCHAR', type:'VARCHAR', number:'VARCHAR', category:'VARCHAR', status:'VARCHAR',
    page:'INTEGER', quote:'VARCHAR', doc:'VARCHAR', day:'VARCHAR', board:'VARCHAR', kind:'VARCHAR'
});
CREATE OR REPLACE TABLE gold.reported_totals AS
SELECT * FROM read_json('totals.jsonl', format='newline_delimited', columns={
    period:'VARCHAR', department:'VARCHAR', category:'VARCHAR', count:'INTEGER', page:'INTEGER', doc:'VARCHAR'
});
CREATE OR REPLACE VIEW gold.case_history AS
SELECT a.*, d.url FROM silver.civic_actions a JOIN silver.civic_documents d ON a.doc=d.sha256
WHERE a.type='case';
CREATE OR REPLACE TABLE gold.service_schedules AS
SELECT * FROM read_json('schedules.jsonl', format='newline_delimited', columns={
    period:'VARCHAR', service:'VARCHAR', kind:'VARCHAR', value:'VARCHAR', page:'INTEGER',
    doc:'VARCHAR', quote:'VARCHAR'
});
CREATE OR REPLACE VIEW gold.board_coverage AS
SELECT l.board, count(distinct d.sha256) FILTER (WHERE d.kind='minutes') minutes_files,
    count(distinct nullif(l.date,'')) FILTER (WHERE l.kind='minutes' AND d.kind='minutes') minutes_dates,
    min(nullif(l.date,'')) FILTER (WHERE l.kind='minutes' AND d.kind='minutes') first_minutes,
    max(nullif(l.date,'')) FILTER (WHERE l.kind='minutes' AND d.kind='minutes') last_minutes,
    count(distinct d.sha256) FILTER (WHERE d.kind='agenda') agenda_files,
    count(*) FILTER (WHERE l.sha256 IS NULL) known_gaps
FROM bronze.civic_links l LEFT JOIN silver.civic_documents d ON l.sha256=d.sha256 AND l.board=d.board
WHERE l.kind IN ('minutes','agenda','packet') AND NOT coalesce(l.superseded,false)
GROUP BY l.board ORDER BY minutes_files DESC, l.board;
COMMIT;
COPY gold.board_coverage TO 'coverage.csv' (HEADER);
COPY (SELECT t.period, t.department, t.category, t.count, d.url, t.page
      FROM gold.reported_totals t JOIN silver.civic_documents d ON t.doc=d.sha256
      ORDER BY t.department, t.period DESC, t.count DESC, t.category) TO 'permit-totals.csv' (HEADER);
COPY (SELECT board,date,kind,issue,url FROM bronze.civic_links WHERE sha256 IS NULL
      ORDER BY board,date) TO 'missing-records.csv' (HEADER);
