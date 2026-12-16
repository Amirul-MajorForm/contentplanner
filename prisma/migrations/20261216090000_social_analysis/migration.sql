-- CreateTable
CREATE TABLE "SocialAnalysis" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "handle" TEXT,
    "fileName" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "digest" JSONB,
    "digestedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SocialAnalysis_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SocialAnalysis_strategyId_idx" ON "SocialAnalysis"("strategyId");

-- AddForeignKey
ALTER TABLE "SocialAnalysis" ADD CONSTRAINT "SocialAnalysis_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

