import type { Metadata } from 'next'
import Image from 'next/image'
import { Building2, ClipboardList, Cog, Users } from 'lucide-react'
import { PageHero } from '@/components/shared/PageHero'
import { ClientLogos } from '@/components/home/ClientLogos'
import { ButtonLink } from '@/components/ui/button'
import { buildMetadata } from '@/lib/utils/seo'

export const revalidate = 600
export const metadata: Metadata = buildMetadata({
  title: 'Corporate engineering training',
  description:
    'On-site and online engineering training for your team: advanced FEA, pressure vessel design, rotordynamics, structural dynamics, fatigue and fracture mechanics, and fitness-for-service.',
  path: '/corporate-training',
})

const POINTS = [
  { Icon: Users, title: 'On-site training', body: 'Group sessions for your engineers, at your site or online.' },
  { Icon: ClipboardList, title: 'Customized syllabus', body: 'We adapt topics, depth and examples to the codes and software your team uses.' },
  { Icon: Building2, title: 'Practical engineering', body: 'Pressure vessels, piping, rotating equipment and structural integrity.' },
]

const TOPICS: { title: string; body: string; image?: string; alt?: string }[] = [
  {
    title: 'Advanced FEA',
    body: 'Linear and nonlinear analysis, contact, buckling and design optimization.',
    image: '/images/corporate-training/advanced-fea.jpg',
    alt: 'Stress plot of a bracket in finite element analysis',
  },
  {
    title: 'Pressure vessel design and analysis',
    body: 'ASME Section VIII Division 2 and Design by Analysis.',
    image: '/images/corporate-training/pressure-vessel.jpg',
    alt: 'Finite element model of a horizontal pressure vessel with a nozzle',
  },
  {
    title: 'Rotordynamics',
    body: 'Lateral and torsional vibration, bearings, seals and stability assessment.',
  },
  {
    title: 'Structural dynamics',
    body: 'Modal, harmonic, spectrum and random vibration analysis.',
    image: '/images/corporate-training/structural-dynamics.jpg',
    alt: 'First vibration mode of a cantilever bracket',
  },
  {
    title: 'Fatigue and fracture mechanics',
    body: 'Fatigue life prediction, crack growth analysis and fracture assessment.',
    image: '/images/corporate-training/fatigue-fracture.jpg',
    alt: 'Stress intensity plot around a crack tip',
  },
  {
    title: 'Fitness-for-service',
    body: 'API 579-1 / ASME FFS-1 assessment, flaw characterization and remaining life evaluation.',
    image: '/images/corporate-training/fitness-for-service.jpg',
    alt: 'Failure assessment diagram with the acceptable region',
  },
]

export default function CorporateTrainingPage() {
  return (
    <>
      <PageHero
        title="Corporate engineering training"
        subtitle="Bringing industry expertise to your workplace."
        crumb="Corporate training"
      />

      <section className="container-page py-10 md:py-14" aria-labelledby="ct-intro">
        <div className="grid items-center gap-8 lg:grid-cols-2">
          <div>
            <h2 id="ct-intro" className="text-2xl">Training for your engineering team</h2>
            <p className="mt-4 text-lg text-muted-foreground">
              Specialized on-site engineering training to enhance your team&apos;s technical capabilities through advanced
              engineering methodologies, international codes and standards, and practical industrial applications.
            </p>
            <ul className="mt-6 space-y-4">
              {POINTS.map(({ Icon, title, body }) => (
                <li key={title} className="flex items-start gap-4">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-plum-50 text-plum-700 dark:bg-plum-900/40 dark:text-plum-300">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block font-display font-bold">{title}</span>
                    <span className="block text-muted-foreground">{body}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <Image
            src="/images/corporate-training/classroom.jpg"
            alt="A trainer presenting a pressure vessel nozzle analysis to engineers at their workplace"
            width={778}
            height={355}
            sizes="(min-width: 1024px) 560px, 100vw"
            priority
            className="h-auto w-full rounded-xl border border-border"
          />
        </div>
      </section>

      <section className="section-y bg-surface-alt" aria-labelledby="ct-topics">
        <div className="container-page">
          <h2 id="ct-topics" className="mb-8 text-2xl">What we train</h2>
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {TOPICS.map((t) => (
              <li key={t.title} className="reveal overflow-hidden rounded-xl border border-border bg-card">
                <div className="relative aspect-[3/2] w-full bg-white">
                  {t.image ? (
                    <Image src={t.image} alt={t.alt ?? ''} fill sizes="(min-width: 1024px) 360px, (min-width: 640px) 50vw, 100vw" className="object-contain p-3" />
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
            <p className="max-w-xl">Planning training for your company? Tell us the number of participants, topics and preferred dates.</p>
            <ButtonLink href="/contact">Request a proposal</ButtonLink>
          </div>
        </div>
      </section>

      <ClientLogos />
    </>
  )
}
