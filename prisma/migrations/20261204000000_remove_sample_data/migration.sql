-- Remove the sample ideas and sample team members created by the old seed script.
-- Only rows owned by the seeded "sample+...@majorform.co" users are deleted;
-- ideas created by real people are untouched. Votes, comments, refs and
-- activity on those ideas are removed by ON DELETE CASCADE.
DELETE FROM "Idea"
WHERE "createdById" IN (SELECT "id" FROM "User" WHERE "email" LIKE 'sample+%@majorform.co');

DELETE FROM "User" WHERE "email" LIKE 'sample+%@majorform.co';
