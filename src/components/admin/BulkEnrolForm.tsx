'use client'

import * as React from 'react'
import { toast } from 'sonner'
import { AInput, ATextarea, FieldRow, StatusBadge, btn } from './ui'
import { bulkEnrolStudents, type BulkStudentRow } from '@/app/(admin)/admin/bulk-students-action'

export interface BulkCourseOption {
  id: string
  title: string
  status: string
}

export function BulkEnrolForm({ courses }: { courses: BulkCourseOption[] }) {
  const [text, setText] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [showPw, setShowPw] = React.useState(false)
  const [picked, setPicked] = React.useState<Record<string, boolean>>({})
  const [pending, start] = React.useTransition()
  const [result, setResult] = React.useState<{ message: string; rows: BulkStudentRow[]; bad: string[] } | null>(null)

  const chosen = courses.filter((c) => picked[c.id])
  const lineCount = text.split(/\r?\n/).filter((l) => l.trim()).length

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (chosen.length === 0) { toast.error('Choose at least one course.'); return }
    const names = chosen.map((c) => c.title).join('\n- ')
    if (!window.confirm('Add ' + lineCount + ' line(s) and enrol them in:\n- ' + names + '\n\nContinue?')) return
    start(async () => {
      const res = await bulkEnrolStudents({ text, courseIds: chosen.map((c) => c.id), password })
      if (res.ok) {
        toast.success(res.message ?? 'Done')
        setResult({ message: res.message ?? 'Done', rows: res.rows, bad: res.bad })
      } else {
        toast.error(res.error)
      }
    })
  }

  return (
    <form onSubmit={submit} className="max-w-3xl" data-testid="bulk-enrol-form">
      <FieldRow label="Students" htmlFor="bulk-text" required help="One student per line: just the email, or the name and the email. Serial numbers at the start of a line are ignored. Up to 40 per time.">
        <ATextarea id="bulk-text" rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder={'natraj, kanandhanatraj@gmail.com\nrampradeep90@gmail.com'} />
      </FieldRow>

      <fieldset className="mb-4">
        <legend className="mb-1.5 block text-sm font-semibold text-adm-text">Courses to enrol them in <span className="text-red-600" aria-hidden="true">*</span></legend>
        <p className="mb-2 text-xs text-slate-500">Everyone in the box above gets every course you tick. Do one group at a time (for example, first the DBA-only students).</p>
        <div className="space-y-1.5 rounded-md border border-slate-200 p-3">
          {courses.map((c) => (
            <label key={c.id} className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4" checked={!!picked[c.id]} onChange={(e) => setPicked((p) => ({ ...p, [c.id]: e.target.checked }))} />
              <span>{c.title} <StatusBadge tone={c.status === 'PUBLISHED' ? 'green' : 'amber'}>{c.status.toLowerCase()}</StatusBadge></span>
            </label>
          ))}
        </div>
      </fieldset>

      <FieldRow label="Password for the NEW accounts" htmlFor="bulk-pw" help="Used only for emails that have no account yet. Students who already have an account keep their own password. At least 8 characters.">
        <div className="flex items-center gap-3">
          <AInput id="bulk-pw" type={showPw ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="max-w-xs" />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} /> Show</label>
        </div>
      </FieldRow>

      <button type="submit" className={btn('primary')} disabled={pending}>{pending ? 'Adding…' : 'Add students and enrol'}</button>

      {result ? (
        <div className="mt-6" data-testid="bulk-result">
          <p className="mb-2 text-sm font-semibold text-slate-800">{result.message}</p>
          <div className="overflow-x-auto rounded-md border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr><th className="px-3 py-2">Email</th><th className="px-3 py-2">Name</th><th className="px-3 py-2">Account</th><th className="px-3 py-2">Newly enrolled</th><th className="px-3 py-2">Already had</th></tr>
              </thead>
              <tbody>
                {result.rows.map((r) => (
                  <tr key={r.email} className="border-t border-slate-100">
                    <td className="px-3 py-2">{r.email}</td>
                    <td className="px-3 py-2">{r.name}</td>
                    <td className="px-3 py-2"><StatusBadge tone={r.status === 'created' ? 'green' : 'slate'}>{r.status === 'created' ? 'new' : 'existing'}</StatusBadge>{r.note ? <span className="ml-2 text-xs text-amber-700">{r.note}</span> : null}</td>
                    <td className="px-3 py-2">{r.enrolled}</td>
                    <td className="px-3 py-2">{r.alreadyEnrolled}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.bad.length > 0 ? <p className="mt-2 text-sm text-red-700">Skipped (no valid email): {result.bad.join(' | ')}</p> : null}
        </div>
      ) : null}
    </form>
  )
}
