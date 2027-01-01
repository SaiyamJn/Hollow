-- When a quick note's text last changed
ALTER TABLE "QuickNote" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "QuickNote" SET "updatedAt" = "createdAt";
