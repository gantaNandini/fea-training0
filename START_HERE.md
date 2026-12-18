# Fix: PowerPoint / PDF / Word uploads ("Vercel Blob: This store does not exist")

Documents will now upload to the same Cloudflare R2 storage as the videos.
No new keys are needed. The R2 keys already in Vercel are used.

## Steps (in Kiro, with the website repo open)
1. Copy `documents-to-r2.patch` into the repo root (next to package.json).
2. Open Kiro chat and paste the text in `KIRO_PROMPT.md`.
3. When Kiro says tests pass, deploy to the live site (your usual `vercel --prod`).
4. Hard-refresh the course editor (Ctrl+F5), then upload the 12 module files.

## What changes (6 files + 1 test)
- upload route + upload helper: lesson documents go to R2 (folder `files/`)
- lesson download route: signed, short-lived download link for enrolled students
- course editor: passes "private" so documents use R2
- Old Blob uploads (if any exist) still work. Syllabus upload is not changed.
