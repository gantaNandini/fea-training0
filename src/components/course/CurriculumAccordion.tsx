'use client'

import * as React from 'react'
import { FileText, HelpCircle, PlayCircle } from 'lucide-react'
import type { LessonDTO, SectionDTO } from '@/lib/types'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Badge } from '@/components/ui/badge'
import { PreviewModal } from './PreviewModal'
import { formatDuration, formatHours } from '@/lib/utils/pricing'
import { messages } from '@/lib/messages'
import { toDisplayTitle } from '@/lib/utils/title-case'

const ICONS = { VIDEO: PlayCircle, DOCUMENT: FileText, QUIZ: HelpCircle } as const

/**
 * Curriculum (REQ-093): header totals are computed from the rows; the first two sections are
 * expanded; "Preview" lessons open a modal.
 */
export function CurriculumAccordion({ slug, sections }: { slug: string; sections: SectionDTO[] }) {
  const [preview, setPreview] = React.useState<LessonDTO | null>(null)
  const [open, setOpen] = React.useState(false)

  const totalLessons = sections.reduce((n, s) => n + s.lessons.length, 0)
  const totalSeconds = sections.reduce((n, s) => n + s.lessons.reduce((m, l) => m + l.durationSeconds, 0), 0)

  if (totalLessons === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border p-6 text-center text-muted-foreground" data-testid="curriculum-soon">
        {messages.course.curriculumSoon}
      </p>
    )
  }

  return (
    <div data-testid="curriculum">
      <p className="mb-3 text-sm text-muted-foreground">
        {sections.length} sections · {totalLessons} {messages.course.lessons}
        {totalSeconds > 0 ? ` · ${formatHours(totalSeconds)} ${messages.course.totalLength}` : ''}
      </p>
      <Accordion
        type="multiple"
        defaultValue={sections.slice(0, 2).map((s) => s.id)}
        className="rounded-lg border border-border px-4"
      >
        {sections.map((s) => {
          const secs = s.lessons.reduce((n, l) => n + l.durationSeconds, 0)
          return (
            <AccordionItem key={s.id} value={s.id}>
              <AccordionTrigger className="hover:no-underline py-3">
                <span className="flex-1 text-sm sm:text-[15px] font-medium text-foreground">{toDisplayTitle(s.title)}</span>
                <span className="mr-2 shrink-0 text-xs sm:text-sm font-normal text-muted-foreground">
                  {s.lessons.length} {s.lessons.length === 1 ? messages.course.lesson : messages.course.lessons}
                  {secs > 0 ? ` · ${formatHours(secs)}` : ''}
                </span>
              </AccordionTrigger>
              <AccordionContent>
                {s.description || s.topics.length > 0 ? (
                  <div className="mb-3 space-y-3 border-b border-border pb-3 text-sm" data-testid="section-info">
                    {s.description ? (
                      <p className="whitespace-pre-line italic text-muted-foreground">
                        <span className="font-semibold not-italic text-foreground">Description: </span>
                        {s.description}
                      </p>
                    ) : null}
                    {s.topics.length > 0 ? (
                      <div>
                        <p className="mb-1 font-semibold text-foreground">Topics covered</p>
                        <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
                          {s.topics.map((t, i) => (
                            <li key={i}>{t}</li>
                          ))}
                        </ol>
                      </div>
                    ) : null}
                  </div>
                ) : null}
                <ul className="divide-y divide-border">
                  {s.lessons.map((l) => {
                    const Icon = ICONS[l.type]
                    const dur = formatDuration(l.durationSeconds)
                    return (
                      <li key={l.id} className="flex min-h-11 items-center gap-3 py-2 text-sm">
                        <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        {l.isFreePreview ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPreview(l)
                              setOpen(true)
                            }}
                            className="flex-1 text-left font-normal text-link underline-offset-4 hover:underline"
                          >
                            {toDisplayTitle(l.title)}
                          </button>
                        ) : (
                          <span className="flex-1 font-normal text-muted-foreground hover:text-foreground">
                            {toDisplayTitle(l.title)}
                          </span>
                        )}
                        {l.isFreePreview ? <Badge tone="plum">{messages.course.preview}</Badge> : null}
                        {dur ? <span className="shrink-0 tabular-nums text-muted-foreground text-xs">{dur}</span> : null}
                      </li>
                    )
                  })}
                </ul>
              </AccordionContent>
            </AccordionItem>
          )
        })}
      </Accordion>
      <PreviewModal open={open} onOpenChange={setOpen} slug={slug} lesson={preview} />
    </div>
  )
}
