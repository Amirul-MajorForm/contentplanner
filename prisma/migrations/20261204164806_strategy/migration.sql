-- CreateEnum
CREATE TYPE "EvidenceClass" AS ENUM ('observed', 'reported', 'inferred', 'unvalidated');

-- CreateEnum
CREATE TYPE "Confidence" AS ENUM ('low', 'medium', 'high');

-- CreateEnum
CREATE TYPE "Validation" AS ENUM ('pending', 'confirmed', 'disputed', 'rejected');

-- CreateEnum
CREATE TYPE "PremiseStatus" AS ENUM ('drafted', 'needs_work', 'ready', 'sent', 'rejected');

-- CreateTable
CREATE TABLE "Strategy" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "answers" JSONB NOT NULL DEFAULT '{}',
    "audience" JSONB,
    "audienceApprovedAt" TIMESTAMP(3),
    "positioning" JSONB,
    "positioningChoice" INTEGER,
    "positioningApprovedAt" TIMESTAMP(3),
    "pillars" JSONB,
    "pillarsApprovedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Strategy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Evidence" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "code" INTEGER NOT NULL,
    "statement" TEXT NOT NULL,
    "classification" "EvidenceClass" NOT NULL,
    "source" TEXT,
    "confidence" "Confidence" NOT NULL DEFAULT 'medium',
    "validation" "Validation" NOT NULL DEFAULT 'pending',
    "questionId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Evidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StrategyVersion" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StrategyVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Premise" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "strategyVersion" INTEGER NOT NULL,
    "status" "PremiseStatus" NOT NULL DEFAULT 'drafted',
    "title" TEXT NOT NULL,
    "premise" TEXT NOT NULL,
    "pillar" TEXT NOT NULL,
    "objective" TEXT NOT NULL,
    "mechanism" TEXT NOT NULL,
    "structure" TEXT NOT NULL,
    "format" "Format" NOT NULL,
    "audiencePayoff" TEXT NOT NULL,
    "whyClient" TEXT NOT NULL,
    "evidenceCodes" INTEGER[],
    "craft" JSONB,
    "critique" JSONB,
    "score" INTEGER,
    "history" JSONB NOT NULL DEFAULT '[]',
    "ideaId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Premise_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Strategy_clientId_key" ON "Strategy"("clientId");

-- CreateIndex
CREATE INDEX "Evidence_strategyId_questionId_idx" ON "Evidence"("strategyId", "questionId");

-- CreateIndex
CREATE UNIQUE INDEX "Evidence_strategyId_code_key" ON "Evidence"("strategyId", "code");

-- CreateIndex
CREATE INDEX "StrategyVersion_strategyId_version_idx" ON "StrategyVersion"("strategyId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "Premise_ideaId_key" ON "Premise"("ideaId");

-- CreateIndex
CREATE INDEX "Premise_clientId_status_idx" ON "Premise"("clientId", "status");

-- AddForeignKey
ALTER TABLE "Strategy" ADD CONSTRAINT "Strategy_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evidence" ADD CONSTRAINT "Evidence_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyVersion" ADD CONSTRAINT "StrategyVersion_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyVersion" ADD CONSTRAINT "StrategyVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Premise" ADD CONSTRAINT "Premise_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Premise" ADD CONSTRAINT "Premise_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Premise" ADD CONSTRAINT "Premise_ideaId_fkey" FOREIGN KEY ("ideaId") REFERENCES "Idea"("id") ON DELETE SET NULL ON UPDATE CASCADE;
