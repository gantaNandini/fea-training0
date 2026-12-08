import Link from 'next/link'
import { Card, PageHeader } from '@/components/admin/ui'
import { CorporateTrainingEditor } from '@/components/admin/CorporateTrainingEditor'
import { db } from '@/lib/db'
import { CORPORATE_TRAINING_KEY, parseStoredContent } from '@/lib/corporate-training'

export const metadata = { title: 'Corporate training page' }
export const dynamic = 'force-dynamic'

export default async function CorporateTrainingAdminPage() {
  const row = await db.siteSetting.findUnique({ where: { key: CORPORATE_TRAINING_KEY } })
  const content = parseStoredContent(row?.value)
  return (
    <>
      <PageHeader
        title="Corporate training page"
        actions={<Link href="/corporate-training" target="_blank" className="rounded-md bg-adm-accent px-3 py-2 text-sm font-semibold text-white">View page</Link>}
      />
      <Card title="Edit the text and pictures">
        <p className="mb-5 max-w-2xl text-sm text-slate-600">
          Change the words and upload your own pictures here. Click <strong>Save page</strong> at the bottom, then open the page to check it.
          Pictures: JPG, PNG or WebP, up to 5 MB. A wide picture works best for the main picture and a clear, square-ish one for each topic.
        </p>
        <CorporateTrainingEditor initial={content} />
      </Card>
    </>
  )
}
