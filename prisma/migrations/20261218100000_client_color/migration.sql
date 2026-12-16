-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "color" TEXT;


-- Give every existing client its own colour, in the order they were added.
WITH ordered AS (
  SELECT id, (row_number() OVER (ORDER BY "createdAt") - 1) % 10 AS i FROM "Client"
)
UPDATE "Client" c SET "color" = (ARRAY['#2563EB','#7C3AED','#059669','#DB2777','#EA580C','#0E7490','#4F46E5','#B45309','#BE123C','#4D7C0F'])[o.i + 1]
FROM ordered o WHERE c.id = o.id;
