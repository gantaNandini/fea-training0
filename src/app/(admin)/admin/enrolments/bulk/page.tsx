import { Card, PageHeader } from '@/components/admin/ui'
import { BulkEnrolForm } from '@/components/admin/BulkEnrolForm'
import { db } from '@/lib/db'

export const metadata = { title: 'Add many students' }

export default async function BulkEnrolPage() {
  const courses = await db.course.findMany({ orderBy: { title: 'asc' }, select: { id: true, title: true, status: true } })
  return (
    <>
      <PageHeader title="Add many students" />
      <Card title="Create accounts and enrol">
        <BulkEnrolForm courses={courses.map((c) => ({ id: c.id, title: c.title, status: c.status }))} />
      </Card>
    </>
  )
}
