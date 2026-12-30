-- AlterTable
ALTER TABLE "Idea" ADD COLUMN     "formats" "Format"[] DEFAULT ARRAY[]::"Format"[];

-- Reels and TikToks are both "Video" on an idea now; every idea starts with its one format.
UPDATE "Idea" SET "format" = 'video' WHERE "format" IN ('reel', 'tiktok');
UPDATE "Idea" SET "formats" = ARRAY["format"];
