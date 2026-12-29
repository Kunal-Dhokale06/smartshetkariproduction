-- Non-destructive incremental migration: add plots table, crop plot columns, and persistent bill storage columns

-- CreateTable
CREATE TABLE IF NOT EXISTS "plots" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "plotNo" TEXT NOT NULL,
    "name" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plots_pkey" PRIMARY KEY ("id")
);

-- AlterTable: crops
ALTER TABLE "crops" ADD COLUMN IF NOT EXISTS "plotId" UUID;
ALTER TABLE "crops" ADD COLUMN IF NOT EXISTS "plotNo" TEXT;

-- AlterTable: bills (persistent image storage fallback when S3 is not configured)
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "imageData" BYTEA;
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "imageMimeType" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "plots_userId_idx" ON "plots"("userId");
CREATE UNIQUE INDEX IF NOT EXISTS "plots_userId_plotNo_key" ON "plots"("userId", "plotNo");
CREATE INDEX IF NOT EXISTS "crops_userId_plotId_idx" ON "crops"("userId", "plotId");

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "plots" ADD CONSTRAINT "plots_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "crops" ADD CONSTRAINT "crops_plotId_fkey" FOREIGN KEY ("plotId") REFERENCES "plots"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
