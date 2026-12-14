-- Optional description and a list of topics for each course section.
ALTER TABLE "Section" ADD COLUMN IF NOT EXISTS "description" TEXT;
ALTER TABLE "Section" ADD COLUMN IF NOT EXISTS "topics" TEXT[] DEFAULT ARRAY[]::TEXT[];
