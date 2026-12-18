In this repo there is a file `documents-to-r2.patch` in the root. Please:
1. Run `git apply --ignore-whitespace --check documents-to-r2.patch`. If it passes, run `git apply --ignore-whitespace documents-to-r2.patch`. If it fails, show me the error and stop.
2. Run `pnpm exec tsc --noEmit` and `pnpm exec vitest run tests/unit/r2-files.test.ts` and show me the result.
3. If both pass, run `git add -A` for only the changed files, commit with message "Upload lesson documents to Cloudflare R2", and delete `documents-to-r2.patch` from the folder.
4. Do NOT touch .env files or any secrets. Do NOT deploy; tell me when it is ready and I will deploy.
