import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()

async function main() {
  const r = await db.instructorProfile.findFirst({ select: { bio: true } })
  const b = r?.bio ?? ''
  console.log('LENGTH:', b.length)
  console.log('HAS_NEWLINES:', b.includes('\n'))
  console.log('FIRST_400:', JSON.stringify(b.slice(0, 400)))
}

main()
  .catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1 })
  .finally(() => db.$disconnect())
