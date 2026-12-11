-- Recording link for a finished webinar (shown free to everyone on the event page).
ALTER TABLE "Event" ADD COLUMN IF NOT EXISTS "recordingUrl" TEXT;
