'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, FileUp, ListPlus, Paperclip, Plus, Trash2, Video } from 'lucide-react'
import { MONTHS } from '@/lib/upcoming-months'
import { AInput, ASelect, ATextarea, Card, FieldRow, StatusBadge, btn } from './ui'
import { ImageField } from './ImageField'
import { Tabs } from './Tabs'
import { LessonQuizEditor, quizProblem, type QuizQuestionState } from './LessonQuizEditor'
import { saveCourse } from '@/app/(admin)/admin/actions'
import { uploadLessonFile, waitForStreamReady } from '@/lib/admin/upload-client'
import { displayFileName, isHostedFile, isR2Ref, isStreamRef } from '@/lib/lesson-file'

export interface LessonState { key: string; id?: string; title: string; type: 'VIDEO' | 'DOCUMENT' | 'QUIZ'; minutes: string; isFreePreview: boolean; videoUrl: string; fileUrl: string; quizQuestions: QuizQuestionState[]; quizDirty: boolean }
export interface SectionState { key: string; id?: string; title: string; description: string; topics: string; lessons: LessonState[] }
export interface CourseState {
  id?: string
  title: string; slug: string; subtitle: string; shortDescription: string; description: string
  level: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED'; language: string; status: 'DRAFT' | 'PUBLISHED' | 'UPCOMING'
  price: string; discountPrice: string; isFree: boolean; featured: boolean; featuredOrder: string
  thumbnail: string; previewVideoUrl: string; instructorId: string
  categoryIds: string[]; primaryCategoryId: string
  requirements: string; outcomes: string; tags: string; eligibility: string; syllabusUrl: string; durationHours: string; upcomingMonth: string; seoTitle: string; seoDescription: string
  sections: SectionState[]
}

let counter = 0
const k = () => `k${++counter}`
export const newLesson = (title = ''): LessonState => ({ key: k(), title, type: 'VIDEO', minutes: '10', isFreePreview: false, videoUrl: '', fileUrl: '', quizQuestions: [], quizDirty: false })
export const newSection = (title = ''): SectionState => ({ key: k(), title, description: '', topics: '', lessons: [] })

function move<T>(arr: T[], i: number, d: -1 | 1): T[] {
  const j = i + d
  if (j < 0 || j >= arr.length) return arr
  const out = [...arr]
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean)

export function CourseEditor({
  initial,
  categories,
  instructors,
}: {
  initial: CourseState
  categories: { id: string; name: string }[]
  instructors: { id: string; name: string }[]
}) {
  const router = useRouter()
  const [c, setC] = React.useState<CourseState>(initial)
  const [pending, start] = React.useTransition()
  const [bulk, setBulk] = React.useState<Record<string, string>>({})
  // Show / hide: lessons start closed so a long course is easy to scroll. Sections start open.
  const [openLessons, setOpenLessons] = React.useState<Record<string, boolean>>({})
  const [closedSections, setClosedSections] = React.useState<Record<string, boolean>>({})
  const [onlyMissing, setOnlyMissing] = React.useState(false)
  const set = <K extends keyof CourseState>(key: K, v: CourseState[K]) => setC((p) => ({ ...p, [key]: v }))
  const text = (key: keyof CourseState) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(key, e.target.value as never)

  const setSection = (si: number, fn: (s: SectionState) => SectionState) => setC((p) => ({ ...p, sections: p.sections.map((s, i) => (i === si ? fn(s) : s)) }))
  const setLesson = (si: number, li: number, patch: Partial<LessonState>) =>
    setSection(si, (s) => ({ ...s, lessons: s.lessons.map((l, i) => (i === li ? { ...l, ...patch } : l)) }))

  const [uploading, setUploading] = React.useState<Record<string, number>>({})
  const [processing, setProcessing] = React.useState<Record<string, boolean>>({})

  /** Any file type: video, audio, PDF, Word/Excel/PowerPoint, ANSYS Workbench archives, CAD, ZIP… */
  async function uploadAny(si: number, li: number, file: File | undefined, field: 'fileUrl' | 'videoUrl') {
    if (!file) return
    const k = `${si}-${li}`
    setUploading((u) => ({ ...u, [k]: 0 }))
    const res = await uploadLessonFile(file, (pct) => setUploading((u) => ({ ...u, [k]: pct })), { video: field === 'videoUrl', private: true })
    setUploading((u) => { const { [k]: _gone, ...rest } = u; return rest })
    if ('ref' in res) {
      setLesson(si, li, field === 'fileUrl' ? { fileUrl: res.ref } : { videoUrl: res.ref })
      toast.success(`${file.name} uploaded. Remember to save the course.`)
      if (field === 'videoUrl' && res.durationSeconds) setLesson(si, li, { minutes: String(Math.max(1, Math.ceil(res.durationSeconds / 60))) })
      if (isStreamRef(res.ref)) {
        // Cloudflare encodes the video for a few minutes; fill in the lesson length when it is ready
        setProcessing((p) => ({ ...p, [k]: true }))
        const done = await waitForStreamReady(res.ref)
        setProcessing((p) => { const { [k]: _gone, ...rest } = p; return rest })
        if ('error' in done) toast.error(done.error)
        else {
          if (done.durationSeconds) setLesson(si, li, { minutes: String(Math.max(1, Math.ceil(done.durationSeconds / 60))) })
          toast.success('Video is processed and ready to play.')
        }
      }
    } else toast.error(res.error)
  }

  const [sylBusy, setSylBusy] = React.useState(false)
  async function uploadSyllabus(file: File | undefined) {
    if (!file) return
    setSylBusy(true)
    const res = await uploadLessonFile(file)
    setSylBusy(false)
    if ('ref' in res) { set('syllabusUrl', res.ref); toast.success('Syllabus uploaded. Remember to save the course.') } else toast.error(res.error)
  }

  function submit(status?: CourseState['status']) {
    for (const [si, s] of c.sections.entries()) {
      for (const [li, l] of s.lessons.entries()) {
        const problem = quizProblem(l.quizQuestions)
        if (problem) { toast.error(`Section ${si + 1}, lesson ${li + 1} quiz: ${problem}.`); return }
        if (l.quizQuestions.length > 0 && l.type !== 'VIDEO') { toast.error(`Section ${si + 1}, lesson ${li + 1}: a quiz can only follow a video lesson.`); return }
      }
    }
    const payload = {
      id: c.id,
      title: c.title, slug: c.slug || null, subtitle: c.subtitle || null,
      shortDescription: c.shortDescription, description: c.description,
      level: c.level, language: c.language,
      price: Math.round(Number(c.price) || 0),
      discountPrice: c.discountPrice.trim() === '' ? null : Math.round(Number(c.discountPrice) || 0),
      isFree: c.isFree,
      thumbnail: c.thumbnail || null, previewVideoUrl: c.previewVideoUrl || null,
      status: status ?? c.status,
      featured: c.featured, featuredOrder: c.featured && c.featuredOrder ? Math.round(Number(c.featuredOrder)) : null,
      instructorId: c.instructorId,
      requirements: lines(c.requirements), outcomes: lines(c.outcomes),
      tags: c.tags.split(',').map((t) => t.trim()).filter(Boolean),
      eligibility: lines(c.eligibility),
      syllabusUrl: c.syllabusUrl || null,
      durationHours: c.durationHours.trim() === '' ? null : Math.max(0, Math.round(Number(c.durationHours) || 0)),
      upcomingMonth: c.upcomingMonth === '' ? null : Math.min(12, Math.max(1, Math.round(Number(c.upcomingMonth) || 1))),
      seoTitle: c.seoTitle || null, seoDescription: c.seoDescription || null,
      categoryIds: c.categoryIds, primaryCategoryId: c.primaryCategoryId || null,
      sections: c.sections.map((s) => ({
        id: s.id, title: s.title, description: s.description.trim() || null, topics: lines(s.topics),
        lessons: s.lessons.map((l) => ({
          id: l.id, title: l.title, type: l.type,
          durationSeconds: l.type === 'DOCUMENT' ? 0 : Math.max(0, Math.round((Number(l.minutes) || 0) * 60)),
          isFreePreview: l.isFreePreview,
          videoUrl: l.type === 'VIDEO' ? l.videoUrl || null : null,
          fileUrl: l.type === 'DOCUMENT' ? l.fileUrl || null : null,
          quiz: !l.quizDirty ? undefined : l.quizQuestions.length === 0 ? null : {
            questions: l.quizQuestions.map((q) => ({
              prompt: q.prompt, explanation: q.explanation || null,
              options: q.options.filter((o) => o.text.trim()).map((o) => ({ text: o.text, isCorrect: o.isCorrect })),
            })),
          },
        })),
      })),
    }
    start(async () => {
      const res = await saveCourse(payload)
      if (res.ok) {
        toast.success(res.message ?? 'Saved.')
        if (!c.id) router.push(`/admin/courses/${res.id}`)
        else router.refresh()
        if (status) set('status', status)
      } else toast.error(res.error)
    })
  }

  const totalLessons = c.sections.reduce((n, s) => n + s.lessons.length, 0)
  const totalMinutes = c.sections.reduce((n, s) => n + s.lessons.reduce((m, l) => m + (l.type === 'DOCUMENT' ? 0 : Number(l.minutes) || 0), 0), 0)

  const basic = (
    <div className="grid gap-x-6 md:grid-cols-2">
      <FieldRow label="Course title" htmlFor="c-title" required className="md:col-span-2"><AInput id="c-title" value={c.title} onChange={text('title')} /></FieldRow>
      <FieldRow label="Sub-title" htmlFor="c-sub" className="md:col-span-2"><AInput id="c-sub" value={c.subtitle} onChange={text('subtitle')} /></FieldRow>
      <FieldRow label="Short description" htmlFor="c-short" required className="md:col-span-2" help="Shown on course cards (10–500 characters)."><ATextarea id="c-short" rows={3} value={c.shortDescription} onChange={text('shortDescription')} /></FieldRow>
      <FieldRow label="Description (HTML allowed)" htmlFor="c-desc" required className="md:col-span-2" help="Use <p>, <h3>, <ul><li>, <strong>. Scripts are removed automatically."><ATextarea id="c-desc" rows={10} className="font-mono text-xs" value={c.description} onChange={text('description')} /></FieldRow>
      <FieldRow label="Level" htmlFor="c-level"><ASelect id="c-level" value={c.level} onChange={text('level')}><option value="BEGINNER">Beginner</option><option value="INTERMEDIATE">Intermediate</option><option value="ADVANCED">Advanced</option></ASelect></FieldRow>
      <FieldRow label="Language" htmlFor="c-lang"><AInput id="c-lang" value={c.language} onChange={text('language')} /></FieldRow>
      <FieldRow label="Status" htmlFor="c-status" help="Draft is hidden. Upcoming shows “Coming soon”. Published is on sale."><ASelect id="c-status" value={c.status} onChange={text('status')}><option value="DRAFT">Draft</option><option value="PUBLISHED">Published</option><option value="UPCOMING">Upcoming</option></ASelect></FieldRow>
      {c.status === 'UPCOMING' ? (
        <FieldRow label="Planned month" htmlFor="c-month" help="Which month tab this course appears under on the Upcoming courses page. Leave on &quot;Not set yet&quot; to show it under &quot;In progress&quot;.">
          <ASelect id="c-month" value={c.upcomingMonth} onChange={text('upcomingMonth')}>
            <option value="">Not set yet (In progress)</option>
            {MONTHS.map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}
          </ASelect>
        </FieldRow>
      ) : null}      <FieldRow label="Instructor" htmlFor="c-inst" required><ASelect id="c-inst" value={c.instructorId} onChange={text('instructorId')}><option value="">Select…</option>{instructors.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</ASelect></FieldRow>
      <FieldRow label="Custom URL slug" htmlFor="c-slug" help="Leave empty to generate from the title." className="md:col-span-2"><AInput id="c-slug" value={c.slug} onChange={text('slug')} /></FieldRow>
      <fieldset className="mb-4 md:col-span-2">
        <legend className="mb-1.5 text-sm font-semibold">Categories <span className="font-normal text-slate-500">(select all that apply, then choose the primary one)</span></legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {categories.map((cat) => {
            const on = c.categoryIds.includes(cat.id)
            return (
              <div key={cat.id} className="flex min-h-11 items-center justify-between gap-2 rounded-md border border-slate-200 px-3">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={on} onChange={(e) => setC((p) => ({ ...p, categoryIds: e.target.checked ? [...p.categoryIds, cat.id] : p.categoryIds.filter((x) => x !== cat.id), primaryCategoryId: !e.target.checked && p.primaryCategoryId === cat.id ? '' : p.primaryCategoryId || (e.target.checked ? cat.id : '') }))} /> {cat.name}</label>
                {on ? <label className="flex items-center gap-1 text-xs text-slate-600"><input type="radio" name="primary-cat" checked={c.primaryCategoryId === cat.id} onChange={() => set('primaryCategoryId', cat.id)} /> Primary</label> : null}
              </div>
            )
          })}
        </div>
      </fieldset>
      <FieldRow label="Thumbnail" htmlFor="c-thumb" className="md:col-span-2" help="Recommended 1280×720. Uploaded images are converted to WebP."><ImageField id="c-thumb" value={c.thumbnail} onChange={(v) => set('thumbnail', v)} /></FieldRow>
      <FieldRow label="Preview video URL (YouTube / Vimeo embed)" htmlFor="c-prev" className="md:col-span-2" help="Optional. Example: https://www.youtube.com/embed/VIDEO_ID"><AInput id="c-prev" value={c.previewVideoUrl} onChange={text('previewVideoUrl')} /></FieldRow>
    </div>
  )

  const pricing = (
    <div className="max-w-xl">
      <label className="mb-4 flex min-h-11 items-center gap-3 text-sm font-semibold"><input type="checkbox" className="h-5 w-5" checked={c.isFree} onChange={(e) => set('isFree', e.target.checked)} /> This course is free</label>
      {!c.isFree ? (
        <>
          <FieldRow label="Price (₹)" htmlFor="c-price" required><AInput id="c-price" type="number" min={0} value={c.price} onChange={text('price')} /></FieldRow>
          <FieldRow label="Discounted price (₹)" htmlFor="c-disc" help="Optional. Must be lower than the price."><AInput id="c-disc" type="number" min={0} value={c.discountPrice} onChange={text('discountPrice')} /></FieldRow>
        </>
      ) : null}
      <label className="mb-4 flex min-h-11 items-center gap-3 text-sm font-semibold"><input type="checkbox" className="h-5 w-5" checked={c.featured} onChange={(e) => set('featured', e.target.checked)} /> Feature on the home page</label>
      {c.featured ? <FieldRow label="Featured order" htmlFor="c-fo" help="1 appears first."><AInput id="c-fo" type="number" min={1} value={c.featuredOrder} onChange={text('featuredOrder')} /></FieldRow> : null}
    </div>
  )

  const curriculum = (
    <div>
      <p className="mb-3 text-sm text-slate-600">{c.sections.length} sections · {totalLessons} lessons · about {(totalMinutes / 60).toFixed(1)} hours</p>
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3" data-testid="lesson-toolbar">
        <button type="button" className={btn('outline', 'sm')} onClick={() => { const all: Record<string, boolean> = {}; c.sections.forEach((x) => x.lessons.forEach((y) => { all[y.key] = true })); setOpenLessons(all); setClosedSections({}) }}><ChevronDown className="h-4 w-4" aria-hidden="true" /> Show all lessons</button>
        <button type="button" className={btn('outline', 'sm')} onClick={() => setOpenLessons({})}><ChevronRight className="h-4 w-4" aria-hidden="true" /> Hide all lessons</button>
        <label className="flex min-h-9 items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-4 w-4" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} /> Show only lessons with no video or file yet</label>
      </div>
      {c.sections.map((s, si) => (
        <div key={s.key} className="mb-5 rounded-lg border border-slate-200">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 p-3">
            <button type="button" aria-expanded={!closedSections[s.key]} aria-label={closedSections[s.key] ? `Show lessons of section ${si + 1}` : `Hide lessons of section ${si + 1}`} className={btn('outline', 'sm')} onClick={() => setClosedSections((p) => ({ ...p, [s.key]: !p[s.key] }))}>{closedSections[s.key] ? <ChevronRight className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}</button>
            <span className="text-sm font-bold text-slate-500">Section {si + 1}</span>
            {closedSections[s.key] ? <span className="text-xs text-slate-500">({s.lessons.length} lessons hidden)</span> : null}
            <AInput aria-label={`Section ${si + 1} title`} className="min-w-48 flex-1 text-base font-bold" value={s.title} onChange={(e) => setSection(si, (x) => ({ ...x, title: e.target.value }))} placeholder="Section title" />
            <button type="button" aria-label="Move section up" className={btn('outline', 'sm')} onClick={() => set('sections', move(c.sections, si, -1))}><ArrowUp className="h-4 w-4" aria-hidden="true" /></button>
            <button type="button" aria-label="Move section down" className={btn('outline', 'sm')} onClick={() => set('sections', move(c.sections, si, 1))}><ArrowDown className="h-4 w-4" aria-hidden="true" /></button>
            <button type="button" aria-label="Delete section" className={btn('danger', 'sm')} onClick={() => { if (s.lessons.length === 0 || window.confirm(`Delete this section and its ${s.lessons.length} lessons?`)) set('sections', c.sections.filter((_, i) => i !== si)) }}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
          </div>
          <div className={`space-y-2 p-3${closedSections[s.key] ? ' hidden' : ''}`}>
            <div className="mb-3 grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-2" data-testid="section-details">
              <div>
                <label htmlFor={'sec-desc-' + s.key} className="mb-1 block text-sm font-bold text-slate-700">Section description</label>
                <ATextarea id={'sec-desc-' + s.key} rows={6} className="bg-white" value={s.description} onChange={(e) => setSection(si, (x) => ({ ...x, description: e.target.value }))} placeholder="A short paragraph about this section. Students see it when they open the section." />
                <p className="mt-1 text-xs text-slate-500">Optional. Up to 3000 characters.</p>
              </div>
              <div>
                <label htmlFor={'sec-topics-' + s.key} className="mb-1 block text-sm font-bold text-slate-700">Topics covered (one per line)</label>
                <ATextarea id={'sec-topics-' + s.key} rows={6} className="bg-white" value={s.topics} onChange={(e) => setSection(si, (x) => ({ ...x, topics: e.target.value }))} placeholder={'Introduction\nCrack geometry\nStress classification'} />
                <p className="mt-1 text-xs text-slate-500">Optional. Students see these as a numbered list, in this order. Do not type the numbers.</p>
              </div>
            </div>
            {s.lessons.length === 0 ? <p className="text-sm text-slate-500">No lessons yet.</p> : null}
            {s.lessons.map((l, li) => {
              const ukey = `${si}-${li}`
              const busyUpload = uploading[ukey] !== undefined
              const busyProcessing = !!processing[ukey]
              const videoStatus = busyUpload ? { tone: 'blue' as const, text: `Uploading… ${uploading[ukey]}%` }
                : busyProcessing ? { tone: 'blue' as const, text: 'Processing… a few minutes' }
                : isStreamRef(l.videoUrl) || isHostedFile(l.videoUrl) ? { tone: 'green' as const, text: 'Video uploaded ✓' }
                : l.videoUrl ? { tone: 'green' as const, text: 'Video link added ✓' }
                : { tone: 'amber' as const, text: 'No video yet' }
              const hasFile = !!l.fileUrl && !l.fileUrl.startsWith('placeholder:')
              const isOpen = !!openLessons[l.key]
              const missing = l.type === 'VIDEO' ? !l.videoUrl : l.type === 'DOCUMENT' ? !hasFile : false
              const quizCount = l.type === 'VIDEO' ? l.quizQuestions.length : 0
              const fileStatus = busyUpload ? { tone: 'blue' as const, text: `Uploading… ${uploading[ukey]}%` }
                : hasFile ? { tone: 'green' as const, text: 'File attached ✓' }
                : { tone: 'amber' as const, text: 'No file yet' }
              return (
                <div key={l.key} className={`overflow-hidden rounded-lg border border-slate-300 bg-white${onlyMissing && !missing ? ' hidden' : ''}`}>
                  <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 p-3">
                    {l.type !== 'QUIZ' ? (
                      <button type="button" aria-expanded={isOpen} aria-label={isOpen ? `Hide details of lesson ${li + 1}` : `Show details of lesson ${li + 1}`} className={btn('outline', 'sm')} onClick={() => setOpenLessons((p) => ({ ...p, [l.key]: !p[l.key] }))}>{isOpen ? <ChevronDown className="h-4 w-4" aria-hidden="true" /> : <ChevronRight className="h-4 w-4" aria-hidden="true" />}</button>
                    ) : null}
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-700 text-xs font-bold text-white" aria-hidden="true">{li + 1}</span>
                    <AInput aria-label={`Lesson ${li + 1} title`} className="min-w-48 flex-1 font-normal" value={l.title} onChange={(e) => setLesson(si, li, { title: e.target.value })} placeholder="Lesson title" />
                    {l.type !== 'QUIZ' ? (
                      <span className="[&>span]:px-3 [&>span]:py-1 [&>span]:text-sm [&>span]:font-bold" data-testid="lesson-status">
                        <StatusBadge tone={l.type === 'VIDEO' ? videoStatus.tone : fileStatus.tone}>{l.type === 'VIDEO' ? videoStatus.text : fileStatus.text}</StatusBadge>
                      </span>
                    ) : null}
                    {quizCount > 0 ? <span className="[&>span]:px-3 [&>span]:py-1 [&>span]:text-sm [&>span]:font-bold"><StatusBadge tone="blue">Quiz: {quizCount}</StatusBadge></span> : null}
                    <ASelect aria-label="Lesson type" className="w-32" value={l.type} onChange={(e) => setLesson(si, li, { type: e.target.value as LessonState['type'] })}><option value="VIDEO">Video</option><option value="DOCUMENT">Document / file</option><option value="QUIZ">Quiz</option></ASelect>
                    {l.type !== 'DOCUMENT' ? <span className="flex items-center gap-1 text-xs text-slate-500"><AInput aria-label="Duration in minutes" type="number" min={0} step="any" inputMode="decimal" className="w-20" value={l.minutes} onChange={(e) => setLesson(si, li, { minutes: e.target.value })} title="Duration (minutes)" />min</span> : null}
                    <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" className="h-4 w-4" checked={l.isFreePreview} onChange={(e) => setLesson(si, li, { isFreePreview: e.target.checked })} /> Free preview</label>
                    <button type="button" aria-label="Move lesson up" className={btn('outline', 'sm')} onClick={() => setSection(si, (x) => ({ ...x, lessons: move(x.lessons, li, -1) }))}><ArrowUp className="h-4 w-4" aria-hidden="true" /></button>
                    <button type="button" aria-label="Move lesson down" className={btn('outline', 'sm')} onClick={() => setSection(si, (x) => ({ ...x, lessons: move(x.lessons, li, 1) }))}><ArrowDown className="h-4 w-4" aria-hidden="true" /></button>
                    <button type="button" aria-label="Delete lesson" className={btn('danger', 'sm')} onClick={() => setSection(si, (x) => ({ ...x, lessons: x.lessons.filter((_, i) => i !== li) }))}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                  </div>
                  {l.type !== 'QUIZ' ? (
                    <div className={`space-y-3 p-3${isOpen ? '' : ' hidden'}`}>
                      {l.type === 'VIDEO' ? (
                        <div className="rounded-md border border-indigo-200 bg-indigo-50/50 p-3 text-sm" data-testid="lesson-video">
                          <div className="mb-2 flex flex-wrap items-center gap-2">
                            <Video className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                            <span className="text-base font-bold">Step 1 · Add the lesson video (or audio)</span>
                            <StatusBadge tone={videoStatus.tone}>{videoStatus.text}</StatusBadge>
                          </div>
                          <AInput aria-label="Video URL" value={isHostedFile(l.videoUrl) || isStreamRef(l.videoUrl) || isR2Ref(l.videoUrl) ? '' : l.videoUrl} onChange={(e) => setLesson(si, li, { videoUrl: e.target.value })} placeholder="Paste a YouTube / Vimeo link here…" />
                          <div className="mt-2 flex flex-wrap items-center gap-3">
                            <span className="text-xs font-semibold uppercase text-slate-500">or</span>
                            <label className={`${btn('outline', 'sm')} cursor-pointer bg-white`}><FileUp className="h-4 w-4" aria-hidden="true" /> Upload video / audio file<input type="file" accept="video/*,audio/*,.mp4,.mov,.webm,.mkv,.avi,.mp3,.wav,.m4a" className="sr-only" onChange={(e) => { void uploadAny(si, li, e.target.files?.[0], 'videoUrl'); e.target.value = '' }} /></label>
                            <span className="text-slate-500">{busyUpload ? `Uploading… ${uploading[ukey]}%` : busyProcessing ? 'Processing on Cloudflare… this takes a few minutes' : isStreamRef(l.videoUrl) ? 'Uploaded to Cloudflare Stream' : isR2Ref(l.videoUrl) ? `Uploaded to video storage: ${displayFileName(l.videoUrl)}` : isHostedFile(l.videoUrl) ? `Uploaded: ${displayFileName(l.videoUrl)}` : 'No uploaded file'}</span>
                          </div>
                        </div>
                      ) : null}
                      {l.type === 'DOCUMENT' ? (
                        <div className="rounded-md border border-indigo-200 bg-indigo-50/50 p-3 text-sm" data-testid="lesson-file">
                          <div className="mb-2 flex flex-wrap items-center gap-2">
                            <Paperclip className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                            <span className="font-bold">Attach the file</span>
                            <StatusBadge tone={fileStatus.tone}>{fileStatus.text}</StatusBadge>
                          </div>
                          <div className="flex flex-wrap items-center gap-3">
                            <label className={`${btn('outline', 'sm')} cursor-pointer bg-white`}><FileUp className="h-4 w-4" aria-hidden="true" /> Upload any file<input type="file" className="sr-only" onChange={(e) => { void uploadAny(si, li, e.target.files?.[0], 'fileUrl'); e.target.value = '' }} /></label>
                            <span className="text-slate-500">{busyUpload ? `Uploading… ${uploading[ukey]}%` : hasFile ? `Uploaded: ${displayFileName(l.fileUrl)}` : 'No file yet (placeholder shown to students). Any type: PDF, Word, Excel, PowerPoint, video, audio, ANSYS Workbench (.wbpz / .zip), CAD, text…'}</span>
                          </div>
                        </div>
                      ) : null}
                      {l.type === 'VIDEO' ? <LessonQuizEditor label={l.title.trim() || `lesson ${li + 1}`} questions={l.quizQuestions} onChange={(next) => setLesson(si, li, { quizQuestions: next, quizDirty: true })} /> : null}
                    </div>
                  ) : null}
                </div>
              )
            })}
            <div className="flex flex-wrap items-start gap-3 pt-2">
              <button type="button" className={btn('outline', 'sm')} onClick={() => { const nl = newLesson(`Lesson ${s.lessons.length + 1}`); setSection(si, (x) => ({ ...x, lessons: [...x.lessons, nl] })); setOpenLessons((p) => ({ ...p, [nl.key]: true })); setClosedSections((p) => ({ ...p, [s.key]: false })) }}><Plus className="h-4 w-4" aria-hidden="true" /> Add lesson</button>
              <details className="flex-1 text-sm">
                <summary className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 px-3 text-xs font-semibold"><ListPlus className="h-4 w-4" aria-hidden="true" /> Add many lessons</summary>
                <ATextarea aria-label="One lesson title per line" className="mt-2" rows={5} placeholder={'One lesson title per line\nIntroduction\nSetting up the model\n…'} value={bulk[s.key] ?? ''} onChange={(e) => setBulk({ ...bulk, [s.key]: e.target.value })} />
                <button type="button" className={`${btn('info', 'sm')} mt-2`} onClick={() => { const titles = lines(bulk[s.key] ?? ''); if (!titles.length) return; setSection(si, (x) => ({ ...x, lessons: [...x.lessons, ...titles.map((t) => newLesson(t))] })); setBulk({ ...bulk, [s.key]: '' }) }}>Add these lessons</button>
              </details>
            </div>
          </div>
        </div>
      ))}
      <button type="button" className={btn('info')} onClick={() => set('sections', [...c.sections, newSection(`Section ${c.sections.length + 1}`)])}><Plus className="h-4 w-4" aria-hidden="true" /> Add section</button>
    </div>
  )

  const syllabus = (
    <div className="grid max-w-3xl gap-x-6">
      <FieldRow label="Who can join / eligibility (one per line)" htmlFor="c-elig" help="Shown as a “Who can join” box on the course page. Example: B.E / B.Tech in Mechanical, Civil or related streams."><ATextarea id="c-elig" rows={4} value={c.eligibility} onChange={text('eligibility')} /></FieldRow>
      <FieldRow label="Course duration (hours)" htmlFor="c-dur" help="Shown in the “Syllabus” page table. Leave empty to use the total of the lesson durations."><AInput id="c-dur" type="number" min={0} value={c.durationHours} onChange={text('durationHours')} /></FieldRow>
      <FieldRow label="Syllabus PDF" htmlFor="c-syl" help="Visitors download this from the fees table and the course page. Paste a link or upload a PDF.">
        <div className="flex flex-wrap items-center gap-2">
          <AInput id="c-syl" value={c.syllabusUrl} onChange={text('syllabusUrl')} placeholder="https://…/syllabus.pdf" />
          <label className={btn('outline') + ' cursor-pointer'}>
            <FileUp className="h-4 w-4" aria-hidden="true" /> {sylBusy ? 'Uploading…' : 'Upload PDF'}
            <input type="file" accept="application/pdf" className="sr-only" disabled={sylBusy} onChange={(e) => { void uploadSyllabus(e.target.files?.[0]); e.target.value = '' }} />
          </label>
        </div>
      </FieldRow>
    </div>
  )

  const extras = (
    <div className="grid max-w-3xl gap-x-6">
      <FieldRow label="What students will learn (one per line)" htmlFor="c-out"><ATextarea id="c-out" rows={6} value={c.outcomes} onChange={text('outcomes')} /></FieldRow>
      <FieldRow label="Requirements (one per line)" htmlFor="c-req"><ATextarea id="c-req" rows={4} value={c.requirements} onChange={text('requirements')} /></FieldRow>
      <FieldRow label="Tags (comma separated)" htmlFor="c-tags"><AInput id="c-tags" value={c.tags} onChange={text('tags')} /></FieldRow>
      <FieldRow label="SEO title" htmlFor="c-seot"><AInput id="c-seot" value={c.seoTitle} onChange={text('seoTitle')} /></FieldRow>
      <FieldRow label="SEO description" htmlFor="c-seod"><ATextarea id="c-seod" rows={3} value={c.seoDescription} onChange={text('seoDescription')} /></FieldRow>
    </div>
  )

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit() }}>
      <Card>
        <Tabs tabs={[
          { id: 'basic', label: 'Basic', content: basic },
          { id: 'pricing', label: 'Pricing', content: pricing },
          { id: 'curriculum', label: `Curriculum (${totalLessons})`, content: curriculum },
          { id: 'syllabus', label: 'Eligibility & syllabus', content: syllabus },
          { id: 'extras', label: 'Outcomes & SEO', content: extras },
        ]} />
      </Card>
      <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center gap-3 rounded-lg bg-white/95 p-4 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] backdrop-blur">
        <button type="submit" className={btn('primary')} disabled={pending}>{pending ? 'Saving…' : c.id ? 'Save changes' : 'Create course'}</button>
        {c.status !== 'PUBLISHED' ? <button type="button" className={btn('info')} disabled={pending} onClick={() => submit('PUBLISHED')}>Save &amp; publish</button> : null}
        <button type="button" className={btn('outline')} onClick={() => router.push('/admin/courses')}>Back to courses</button>
      </div>
    </form>
  )
}
