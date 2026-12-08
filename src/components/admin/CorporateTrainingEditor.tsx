'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { AInput, ATextarea, FieldRow, btn } from './ui'
import { resetCorporateTraining, saveCorporateTraining } from '@/app/(admin)/admin/corporate-training/actions'
import { DEFAULT_CONTENT, MAX_POINTS, MAX_TOPICS, type CorporateTrainingContent, type CtPoint, type CtTopic } from '@/lib/corporate-training'

/** Picture picker: shows the current picture, uploads a new one, or removes it. */
function PictureField({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const [busy, setBusy] = React.useState(false)
  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    const form = new FormData()
    form.append('file', file)
    form.append('kind', 'image')
    const res = await fetch('/api/admin/upload', { method: 'POST', body: form })
    setBusy(false)
    const body = (await res.json().catch(() => ({}))) as { url?: string; error?: { message?: string } }
    if (res.ok && body.url) {
      onChange(body.url)
      toast.success('Picture uploaded. Click Save page to keep it.')
    } else toast.error(body.error?.message ?? 'Upload failed.')
  }
  return (
    <div className="flex flex-wrap items-center gap-4">
      <span className="flex h-24 w-36 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-slate-50">
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="Current picture" className="h-full w-full object-contain" />
        ) : (
          <span className="px-2 text-center text-xs text-slate-500">No picture</span>
        )}
      </span>
      <div className="flex flex-wrap gap-2">
        <label htmlFor={id} className={btn('outline', 'sm') + ' cursor-pointer'}>
          {busy ? 'Uploading...' : value ? 'Change picture' : 'Upload picture'}
          <input id={id} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={upload} disabled={busy} />
        </label>
        {value ? (
          <button type="button" className={btn('outline', 'sm')} onClick={() => onChange('')}>Remove picture</button>
        ) : null}
      </div>
    </div>
  )
}

function move<T>(list: T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir
  if (j < 0 || j >= list.length) return list
  const copy = list.slice()
  const tmp = copy[i]
  copy[i] = copy[j]
  copy[j] = tmp
  return copy
}

export function CorporateTrainingEditor({ initial }: { initial: CorporateTrainingContent }) {
  const router = useRouter()
  const [c, setC] = React.useState<CorporateTrainingContent>(initial)
  const [pending, start] = React.useTransition()

  const set = <K extends keyof CorporateTrainingContent>(k: K, v: CorporateTrainingContent[K]) => setC((prev) => ({ ...prev, [k]: v }))
  const setPoint = (i: number, patch: Partial<CtPoint>) => set('points', c.points.map((p, n) => (n === i ? { ...p, ...patch } : p)))
  const setTopic = (i: number, patch: Partial<CtTopic>) => set('topics', c.topics.map((t, n) => (n === i ? { ...t, ...patch } : t)))

  function save() {
    start(async () => {
      const res = await saveCorporateTraining(c)
      if (res.ok) {
        toast.success(res.message ?? 'Saved.')
        router.refresh()
      } else toast.error(res.error)
    })
  }
  function reset() {
    if (!window.confirm('Go back to the original text and pictures? Your changes on this page will be lost.')) return
    start(async () => {
      const res = await resetCorporateTraining()
      if (res.ok) {
        setC(DEFAULT_CONTENT)
        toast.success(res.message ?? 'Reset.')
        router.refresh()
      } else toast.error(res.error)
    })
  }

  const box = 'rounded-lg border border-slate-200 p-4'

  return (
    <form
      className="max-w-3xl space-y-8"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <section aria-labelledby="ct-a-top">
        <h3 id="ct-a-top" className="mb-3 text-base font-semibold">Top heading</h3>
        <FieldRow label="Page heading" htmlFor="ct-hero-title"><AInput id="ct-hero-title" value={c.heroTitle} onChange={(e) => set('heroTitle', e.target.value)} /></FieldRow>
        <FieldRow label="Line under the heading" htmlFor="ct-hero-sub"><AInput id="ct-hero-sub" value={c.heroSubtitle} onChange={(e) => set('heroSubtitle', e.target.value)} /></FieldRow>
      </section>

      <section aria-labelledby="ct-a-intro">
        <h3 id="ct-a-intro" className="mb-3 text-base font-semibold">Introduction</h3>
        <FieldRow label="Heading" htmlFor="ct-intro-h"><AInput id="ct-intro-h" value={c.introHeading} onChange={(e) => set('introHeading', e.target.value)} /></FieldRow>
        <FieldRow label="Paragraph" htmlFor="ct-intro-b"><ATextarea id="ct-intro-b" rows={4} value={c.introBody} onChange={(e) => set('introBody', e.target.value)} /></FieldRow>

        <p className="mb-2 mt-4 text-sm font-semibold text-slate-700">Key points (with the round icons)</p>
        <div className="space-y-3">
          {c.points.map((p, i) => (
            <div key={i} className={box}>
              <FieldRow label={'Point ' + (i + 1) + ' title'} htmlFor={'ct-p-t-' + i}><AInput id={'ct-p-t-' + i} value={p.title} onChange={(e) => setPoint(i, { title: e.target.value })} /></FieldRow>
              <FieldRow label={'Point ' + (i + 1) + ' text'} htmlFor={'ct-p-b-' + i}><AInput id={'ct-p-b-' + i} value={p.body} onChange={(e) => setPoint(i, { body: e.target.value })} /></FieldRow>
              <div className="flex gap-2">
                <button type="button" className={btn('outline', 'sm')} onClick={() => set('points', move(c.points, i, -1))} disabled={i === 0}>Move up</button>
                <button type="button" className={btn('outline', 'sm')} onClick={() => set('points', move(c.points, i, 1))} disabled={i === c.points.length - 1}>Move down</button>
                <button type="button" className={btn('outline', 'sm')} onClick={() => set('points', c.points.filter((_, n) => n !== i))}>Delete</button>
              </div>
            </div>
          ))}
        </div>
        {c.points.length < MAX_POINTS ? (
          <button type="button" className={btn('outline', 'sm') + ' mt-3'} onClick={() => set('points', [...c.points, { title: '', body: '' }])}>Add a point</button>
        ) : null}
      </section>

      <section aria-labelledby="ct-a-main">
        <h3 id="ct-a-main" className="mb-3 text-base font-semibold">Main picture (next to the introduction)</h3>
        <PictureField id="ct-main-img" value={c.mainImage} onChange={(v) => set('mainImage', v)} />
        <div className="mt-3">
          <FieldRow label="Picture description (for screen readers and Google)" htmlFor="ct-main-alt" help="One short sentence saying what the picture shows.">
            <AInput id="ct-main-alt" value={c.mainImageAlt} onChange={(e) => set('mainImageAlt', e.target.value)} />
          </FieldRow>
        </div>
      </section>

      <section aria-labelledby="ct-a-topics">
        <h3 id="ct-a-topics" className="mb-3 text-base font-semibold">Topics we train</h3>
        <FieldRow label="Section heading" htmlFor="ct-topics-h"><AInput id="ct-topics-h" value={c.topicsHeading} onChange={(e) => set('topicsHeading', e.target.value)} /></FieldRow>
        <div className="space-y-4">
          {c.topics.map((t, i) => (
            <div key={i} className={box}>
              <p className="mb-3 text-sm font-semibold text-slate-700">Topic {i + 1}</p>
              <FieldRow label="Title" htmlFor={'ct-t-t-' + i}><AInput id={'ct-t-t-' + i} value={t.title} onChange={(e) => setTopic(i, { title: e.target.value })} /></FieldRow>
              <FieldRow label="Text" htmlFor={'ct-t-b-' + i}><ATextarea id={'ct-t-b-' + i} rows={2} value={t.body} onChange={(e) => setTopic(i, { body: e.target.value })} /></FieldRow>
              <p className="mb-2 text-sm font-medium text-slate-700">Picture</p>
              <PictureField id={'ct-t-img-' + i} value={t.image} onChange={(v) => setTopic(i, { image: v })} />
              <div className="mt-3">
                <FieldRow label="Picture description" htmlFor={'ct-t-a-' + i}><AInput id={'ct-t-a-' + i} value={t.alt} onChange={(e) => setTopic(i, { alt: e.target.value })} /></FieldRow>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btn('outline', 'sm')} onClick={() => set('topics', move(c.topics, i, -1))} disabled={i === 0}>Move up</button>
                <button type="button" className={btn('outline', 'sm')} onClick={() => set('topics', move(c.topics, i, 1))} disabled={i === c.topics.length - 1}>Move down</button>
                <button type="button" className={btn('outline', 'sm')} onClick={() => set('topics', c.topics.filter((_, n) => n !== i))}>Delete topic</button>
              </div>
            </div>
          ))}
        </div>
        {c.topics.length < MAX_TOPICS ? (
          <button type="button" className={btn('outline', 'sm') + ' mt-3'} onClick={() => set('topics', [...c.topics, { title: '', body: '', image: '', alt: '' }])}>Add a topic</button>
        ) : null}
      </section>

      <section aria-labelledby="ct-a-cta">
        <h3 id="ct-a-cta" className="mb-3 text-base font-semibold">Box at the bottom</h3>
        <FieldRow label="Text" htmlFor="ct-cta-t"><ATextarea id="ct-cta-t" rows={2} value={c.ctaText} onChange={(e) => set('ctaText', e.target.value)} /></FieldRow>
        <FieldRow label="Button text" htmlFor="ct-cta-l" help="The button opens the Contact page."><AInput id="ct-cta-l" value={c.ctaLabel} onChange={(e) => set('ctaLabel', e.target.value)} /></FieldRow>
      </section>

      <div className="flex flex-wrap gap-3 border-t border-slate-200 pt-5">
        <button type="submit" className={btn('primary')} disabled={pending}>{pending ? 'Saving...' : 'Save page'}</button>
        <button type="button" className={btn('outline')} onClick={reset} disabled={pending}>Reset to original</button>
      </div>
    </form>
  )
}
