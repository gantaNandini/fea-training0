import type { Metadata } from 'next'
import Image from 'next/image'
import { Building2, ClipboardList, Cog, Users } from 'lucide-react'
import { PageHero } from '@/components/shared/PageHero'
import { ClientLogos } from '@/components/home/ClientLogos'
import { ButtonLink } from '@/components/ui/button'
import { db } from '@/lib/db'
import { buildMetadata } from '@/lib/utils/seo'
import { CORPORATE_TRAINING_KEY, DEFAULT_CONTENT, parseStoredContent, type CorporateTrainingContent } from '@/lib/corporate-training'

export const revalidate = 600
export const metadata: Metadata = buildMetadata({
  title: 'Corporate engineering training',
  description:
    'On-site and online engineering training for your team: advanced FEA, pressure vessel design, rotordynamics, structural dynamics, fatigue and fracture mechanics, and fitness-for-service.',
  path: '/corporate-training',
})

const ICONS = [Users, ClipboardList, Building2]

/** Our own bundled pictures are optimised by Next.js; admin uploads are shown as they are. */
const isBundled = (src: string) => src.startsWith('/images/')

async function loadContent(): Promise<CorporateTrainingContent> {
  try {
    const row = await db.siteSetting.findUnique({ where: { key: CORPORATE_TRAINING_KEY } })
    return parseStoredContent(row?.value)
  } catch {
    return DEFAULT_CONTENT
  }
}

export default async function CorporateTrainingPage() {
  const c = await loadContent()
  return (
    <>
      <PageHero title={c.heroTitle} subtitle={c.heroSubtitle} crumb="Corporate training" />

      <section className="container-page py-10 md:py-14" aria-labelledby="ct-intro">
        <div className={c.mainImage ? 'grid items-center gap-8 lg:grid-cols-2' : 'max-w-3xl'}>
          <div>
            <h2 id="ct-intro" className="text-2xl">{c.introHeading}</h2>
            <p className="mt-4 text-lg text-muted-foreground">{c.introBody}</p>
            {c.points.length > 0 ? (
              <ul className="mt-6 space-y-4">
                {c.points.map((p, i) => {
                  const Icon = ICONS[i % ICONS.length]
                  return (
                    <li key={i} className="flex items-start gap-4">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-plum-50 text-plum-700 dark:bg-plum-900/40 dark:text-plum-300">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span>
                        <span className="block font-display font-bold">{p.title}</span>
                        <span className="block text-muted-foreground">{p.body}</span>
                      </span>
                    </li>
                  )
                })}
              </ul>
            ) : null}
          </div>
          {c.mainImage ? (
            <Image
              src={c.mainImage}
              alt={c.mainImageAlt}
              width={isBundled(c.mainImage) ? 778 : 1200}
              height={isBundled(c.mainImage) ? 355 : 800}
              sizes="(min-width: 1024px) 560px, 100vw"
              unoptimized={!isBundled(c.mainImage)}
              priority
              className="h-auto w-full rounded-xl border border-border"
            />
          ) : null}
        </div>
      </section>

      <section className="section-y bg-surface-alt" aria-labelledby="ct-topics">
        <div className="container-page">
          <h2 id="ct-topics" className="mb-8 text-2xl">{c.topicsHeading}</h2>
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {c.topics.map((t, i) => (
              <li key={i} className="reveal overflow-hidden rounded-xl border border-border bg-card">
                <div className="relative aspect-[3/2] w-full bg-white">
                  {t.image ? (
                    <Image
                      src={t.image}
                      alt={t.alt}
                      fill
                      sizes="(min-width: 1024px) 360px, (min-width: 640px) 50vw, 100vw"
                      unoptimized={!isBundled(t.image)}
                      className="object-contain p-3"
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center bg-plum-50 text-plum-700">
                      <Cog className="h-20 w-20" aria-hidden="true" />
                    </span>
                  )}
                </div>
                <div className="p-5">
                  <h3 className="text-lg">{t.title}</h3>
                  <p className="mt-2 text-muted-foreground">{t.body}</p>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-10 flex flex-wrap items-center gap-4 rounded-xl bg-card p-6">
            <p className="max-w-xl">{c.ctaText}</p>
            <ButtonLink href="/contact">{c.ctaLabel}</ButtonLink>
          </div>
        </div>
      </section>

      <ClientLogos />
    </>
  )
}
