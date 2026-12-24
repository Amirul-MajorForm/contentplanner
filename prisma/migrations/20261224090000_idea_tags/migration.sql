-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "ideaTags" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "Idea" ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Little Farms' starting tags (no-op for any other brand, and if they already have tags).
UPDATE "Client" SET "ideaTags" = ARRAY['Events / Focus', 'Retail', 'Restaurant', 'Bakery']
WHERE "name" = 'Little Farms' AND "ideaTags" = ARRAY[]::TEXT[];
