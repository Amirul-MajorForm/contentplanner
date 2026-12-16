-- CreateTable
CREATE TABLE "ShotChange" (
    "id" TEXT NOT NULL,
    "shotId" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "before" TEXT,
    "after" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShotChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ShotChange_shotId_createdAt_idx" ON "ShotChange"("shotId", "createdAt");

-- AddForeignKey
ALTER TABLE "ShotChange" ADD CONSTRAINT "ShotChange_shotId_fkey" FOREIGN KEY ("shotId") REFERENCES "Shot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShotChange" ADD CONSTRAINT "ShotChange_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

