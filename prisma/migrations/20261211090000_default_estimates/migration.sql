-- Suggested time estimates (minutes) for common recurring work, for a typical
-- small-business client. Only fills tasks and job-template tasks that have NO
-- estimate yet; anything already entered is never changed. Matched on the
-- project/template name and the task title, first matching rule wins.
-- Anchors: Xero SA (1–3 h/week bookkeeping for small businesses), Sage SA
-- (VAT201 prep and submission 20–45 min excluding data capture), CA ANZ
-- (up to ~2 h per client per year on provisional tax admin).

CREATE TEMP TABLE estimate_rules (rank INT, project TEXT, title TEXT, minutes INT) ON COMMIT DROP;
INSERT INTO estimate_rules VALUES
  -- Beneficial ownership (any project)
  (10, '%', '%identif%beneficial%', 30),
  (11, '%', '%mandate%', 20),
  (12, '%', '%beneficial interest register%', 20),
  (13, '%', '%disclosure%', 20),
  (14, '%', '%share register%', 20),
  (15, '%', '%beneficial owner%', 30),
  -- Monthly bookkeeping
  (100, '%bookkeeping%', '%bank statement%', 10),
  (101, '%bookkeeping%', '%supplier invoice%', 10),
  (102, '%bookkeeping%', '%sales invoice%', 10),
  (103, '%bookkeeping%', '%request%', 15),
  (104, '%bookkeeping%', '%captur%', 180),
  (105, '%bookkeeping%', '%reconcil%', 60),
  (106, '%bookkeeping%', '%review%', 45),
  (107, '%bookkeeping%', '%close%', 45),
  (108, '%bookkeeping%', '%management account%', 20),
  (109, '%bookkeeping%', '%send%', 20),
  -- VAT201
  (200, '%vat%', '%obtain%', 15),
  (201, '%vat%', '%report%', 15),
  (202, '%vat%', '%reconcil%', 60),
  (203, '%vat%', '%review%', 20),
  (204, '%vat%', '%submit%', 20),
  (205, '%vat%', '%efiling%', 20),
  (206, '%vat%', '%payment%', 15),
  (207, '%vat%', '%prepare%', 30),
  -- Annual financial statements
  (300, '%financial statement%', '%trial balance%', 15),
  (301, '%financial statement%', '%fixed asset%', 30),
  (302, '%financial statement%', '%loan%', 15),
  (303, '%financial statement%', '%stock%', 30),
  (304, '%financial statement%', '%request%', 30),
  (305, '%financial statement%', '%adjust%', 240),
  (306, '%financial statement%', '%draft%', 240),
  (307, '%financial statement%', '%review%', 60),
  (308, '%financial statement%', '%sign%', 30),
  (309, '%financial statement%', '%itr14%', 120),
  (310, 'afs%', '%trial balance%', 15),
  (311, 'afs%', '%request%', 30),
  (312, 'afs%', '%adjust%', 240),
  (313, 'afs%', '%draft%', 240),
  (314, 'afs%', '%review%', 60),
  (315, 'afs%', '%sign%', 30),
  (316, 'afs%', '%itr14%', 120),
  -- CIPC annual return
  (400, '%cipc%', '%anniversary%', 10),
  (401, '%cipc%', '%turnover%', 10),
  (402, '%cipc%', '%confirmation%', 10),
  (403, '%cipc%', '%file%', 20),
  (404, '%cipc%', '%annual return%', 20),
  (405, '%cipc%', '%pay%', 10),
  (406, '%cipc%', '%send%', 10),
  -- IRP6 provisional tax
  (500, '%irp6%', '%request%', 15),
  (501, '%irp6%', '%obtain%', 15),
  (502, '%irp6%', '%management account%', 15),
  (503, '%irp6%', '%calculat%', 60),
  (504, '%irp6%', '%estimat%', 60),
  (505, '%irp6%', '%review%', 20),
  (506, '%irp6%', '%submit%', 20),
  (507, '%irp6%', '%efiling%', 20),
  (508, '%irp6%', '%payment%', 15),
  (509, '%irp6%', '%prepare%', 30),
  (510, '%irp6%', '%send%', 15),
  (520, '%provisional%', '%request%', 15),
  (521, '%provisional%', '%calculat%', 60),
  (522, '%provisional%', '%review%', 20),
  (523, '%provisional%', '%submit%', 20),
  (524, '%provisional%', '%prepare%', 30);

-- Open tasks and subtasks in projects.
UPDATE "Task" t SET "estimateMinutes" = m.minutes
FROM (
  SELECT DISTINCT ON (t2.id) t2.id, r.minutes
  FROM "Task" t2
  JOIN "Project" p ON p.id = t2."projectId"
  JOIN estimate_rules r ON p.name ILIKE r.project AND t2.title ILIKE r.title
  WHERE t2."estimateMinutes" IS NULL AND t2.status <> 'DONE'
  ORDER BY t2.id, r.rank
) m
WHERE t.id = m.id;

-- Job templates, so future projects start with estimates.
UPDATE "TemplateTask" tt SET "estimateMinutes" = m.minutes
FROM (
  SELECT DISTINCT ON (tt2.id) tt2.id, r.minutes
  FROM "TemplateTask" tt2
  JOIN "ProjectTemplate" pt ON pt.id = tt2."templateId"
  JOIN estimate_rules r ON (pt.name ILIKE r.project OR coalesce(pt."namePattern", '') ILIKE r.project) AND tt2.title ILIKE r.title
  WHERE tt2."estimateMinutes" IS NULL
  ORDER BY tt2.id, r.rank
) m
WHERE tt.id = m.id;
