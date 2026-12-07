-- CreateTable
CREATE TABLE "Carousel" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "ideaId" TEXT,
    "title" TEXT NOT NULL DEFAULT 'Untitled carousel',
    "topic" TEXT NOT NULL DEFAULT '',
    "format" TEXT NOT NULL DEFAULT 'notes',
    "slideCount" INTEGER NOT NULL DEFAULT 7,
    "aspect" TEXT NOT NULL DEFAULT '4:5',
    "accent" TEXT NOT NULL DEFAULT '#e11d48',
    "pointers" JSONB,
    "slides" JSONB NOT NULL DEFAULT '[]',
    "caption" TEXT NOT NULL DEFAULT '',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Carousel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CarouselPhoto" (
    "id" TEXT NOT NULL,
    "carouselId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "uploaded" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CarouselPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Carousel_clientId_updatedAt_idx" ON "Carousel"("clientId", "updatedAt");

-- CreateIndex
CREATE INDEX "CarouselPhoto_carouselId_idx" ON "CarouselPhoto"("carouselId");

-- AddForeignKey
ALTER TABLE "Carousel" ADD CONSTRAINT "Carousel_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Carousel" ADD CONSTRAINT "Carousel_ideaId_fkey" FOREIGN KEY ("ideaId") REFERENCES "Idea"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CarouselPhoto" ADD CONSTRAINT "CarouselPhoto_carouselId_fkey" FOREIGN KEY ("carouselId") REFERENCES "Carousel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

