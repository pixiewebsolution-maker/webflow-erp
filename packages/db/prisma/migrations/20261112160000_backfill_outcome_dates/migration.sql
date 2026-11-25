-- Leads added straight into a Won or Lost stage were missing their won/lost date, so the
-- dashboard left them out. They count from when they entered that stage.
UPDATE "Lead" l
SET "wonAt" = l."stageEnteredAt"
FROM "Stage" s
WHERE s."id" = l."stageId" AND s."kind" = 'WON' AND l."wonAt" IS NULL;

UPDATE "Lead" l
SET "lostAt" = l."stageEnteredAt"
FROM "Stage" s
WHERE s."id" = l."stageId" AND s."kind" = 'LOST' AND l."lostAt" IS NULL;
