-- A brief the client sent themselves counts as approved by them.
UPDATE "Idea"
SET "clientDecision" = 'approved', "clientDecidedAt" = "createdAt", "clientDecidedById" = "createdById"
WHERE "fromClient" = true AND "clientDecision" IS NULL;
