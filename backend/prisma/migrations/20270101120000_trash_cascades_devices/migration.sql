-- Recycle bin for notebooks and sections
ALTER TABLE "Notebook" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "Section" ADD COLUMN "deletedAt" TIMESTAMP(3);

-- Tell two devices with the same name apart
ALTER TABLE "AuthSession" ADD COLUMN "deviceId" TEXT;

-- The app now decides what counts as an edit
ALTER TABLE "Page" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;

-- Every stored document gets its own history id
ALTER TABLE "PageDocState" ADD COLUMN "epoch" TEXT NOT NULL DEFAULT gen_random_uuid()::text;
ALTER TABLE "PageDocState" ALTER COLUMN "epoch" DROP DEFAULT;

-- Deleting a parent removes everything inside it
ALTER TABLE "Notebook" DROP CONSTRAINT "Notebook_ownerId_fkey";
ALTER TABLE "Notebook" ADD CONSTRAINT "Notebook_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Section" DROP CONSTRAINT "Section_notebookId_fkey";
ALTER TABLE "Section" ADD CONSTRAINT "Section_notebookId_fkey" FOREIGN KEY ("notebookId") REFERENCES "Notebook"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Page" DROP CONSTRAINT "Page_sectionId_fkey";
ALTER TABLE "Page" ADD CONSTRAINT "Page_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PageDocState" DROP CONSTRAINT "PageDocState_pageId_fkey";
ALTER TABLE "PageDocState" ADD CONSTRAINT "PageDocState_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "Page"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PageLink" DROP CONSTRAINT "PageLink_sourcePageId_fkey";
ALTER TABLE "PageLink" ADD CONSTRAINT "PageLink_sourcePageId_fkey" FOREIGN KEY ("sourcePageId") REFERENCES "Page"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PageLink" DROP CONSTRAINT "PageLink_targetPageId_fkey";
ALTER TABLE "PageLink" ADD CONSTRAINT "PageLink_targetPageId_fkey" FOREIGN KEY ("targetPageId") REFERENCES "Page"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "QuickNote" DROP CONSTRAINT "QuickNote_ownerId_fkey";
ALTER TABLE "QuickNote" ADD CONSTRAINT "QuickNote_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Task" DROP CONSTRAINT "Task_ownerId_fkey";
ALTER TABLE "Task" ADD CONSTRAINT "Task_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Task" DROP CONSTRAINT "Task_parentTaskId_fkey";
ALTER TABLE "Task" ADD CONSTRAINT "Task_parentTaskId_fkey" FOREIGN KEY ("parentTaskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;
