/**
 * Replaces the biography of trainer "Dr. Joel Daniel" with the text in scripts/trainer-bio.joel-daniel.txt.
 *
 *   pnpm tsx scripts/set-trainer-bio.ts            # dry run: shows what it found, writes nothing
 *   pnpm tsx scripts/set-trainer-bio.ts --apply    # saves the biography (only if exactly one trainer matches)
 *
 * Run it from the project folder. It reads DATABASE_URL from .env and prints only the database host
 * (never the password). It changes InstructorProfile.bio only; the title and links stay as they are.
 * In the text, **Heading** on its own line is a heading and lines starting with "- " are bullets.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'

const apply = process.argv.includes('--apply')
const db = new PrismaClient()
const bio = readFileSync(join(process.cwd(), 'scripts', 'trainer-bio.joel-daniel.txt'), 'utf8').replace(/\r\n?/g, '\n').trim()

function dbHost(): string {
  try {
    return new URL(process.env.DATABASE_URL ?? '').host || '(unknown)'
  } catch {
    return '(could not read DATABASE_URL)'
  }
}

async function main() {
  console.log(`Database host: ${dbHost()}`)
  console.log(apply ? 'Mode: APPLY (will write)' : 'Mode: dry run (writes nothing)')
  console.log(`New biography: ${bio.length} characters`)
  if (bio.length < 200 || bio.length > 8000) {
    console.log('The text file looks wrong (expected between 200 and 8000 characters). Nothing written.')
    return
  }

  const matches = await db.user.findMany({
    where: { role: 'INSTRUCTOR', name: { contains: 'Joel Daniel', mode: 'insensitive' } },
    select: { id: true, name: true, email: true, instructorProfile: { select: { bio: true } } },
  })
  if (matches.length === 0) {
    console.log('No INSTRUCTOR user with "Joel Daniel" in the name was found. Nothing written.')
    return
  }
  for (const m of matches) {
    const old = m.instructorProfile?.bio ?? ''
    console.log(`- ${m.id} | ${m.name} | ${m.email} | current biography: ${old.length} characters`)
    console.log(`  now: ${old.slice(0, 90).replace(/\s+/g, ' ')}...`)
  }
  if (matches.length > 1) {
    console.log('More than one match. Nothing written. Tell me which one is right.')
    return
  }
  if (!apply) {
    console.log('\nDry run only. Run again with --apply to replace the biography.')
    return
  }

  const user = matches[0]!
  await db.instructorProfile.upsert({
    where: { userId: user.id },
    update: { bio },
    create: { userId: user.id, bio },
  })
  const saved = await db.instructorProfile.findUnique({ where: { userId: user.id }, select: { bio: true } })
  console.log(`\nSaved. The biography is now ${saved?.bio?.length ?? 0} characters.`)
  console.log('Course pages refresh within about an hour, or sooner after the next deploy.')
}

main()
  .catch((e) => {
    console.error('Failed:', e instanceof Error ? e.message : e)
    process.exitCode = 1
  })
  .finally(() => db.$disconnect())
