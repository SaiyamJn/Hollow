-- Boards, sections, labels, My Day and a chosen order for tasks. Labels for quick notes.
ALTER TABLE "Task"
  ADD COLUMN "status" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "section" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "labels" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "myDay" TEXT,
  ADD COLUMN "order" DOUBLE PRECISION NOT NULL DEFAULT 0;

UPDATE "Task" SET "order" = EXTRACT(EPOCH FROM "createdAt");

ALTER TABLE "QuickNote" ADD COLUMN "labels" TEXT[] DEFAULT ARRAY[]::TEXT[];
