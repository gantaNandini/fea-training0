/**
 * Content of the public Corporate training page. The admin edits it at Admin > Corporate training page;
 * it is stored as JSON in one site setting. When nothing is saved, DEFAULT_CONTENT below is shown.
 */
export const CORPORATE_TRAINING_KEY = 'corporate_training_page'

export interface CtPoint { title: string; body: string }
export interface CtTopic { title: string; body: string; image: string; alt: string }
export interface CorporateTrainingContent {
  heroTitle: string
  heroSubtitle: string
  introHeading: string
  introBody: string
  points: CtPoint[]
  mainImage: string
  mainImageAlt: string
  topicsHeading: string
  topics: CtTopic[]
  ctaText: string
  ctaLabel: string
}

export const MAX_POINTS = 6
export const MAX_TOPICS = 12

export const DEFAULT_CONTENT: CorporateTrainingContent = {
  heroTitle: 'Corporate engineering training',
  heroSubtitle: 'Bringing industry expertise to your workplace.',
  introHeading: 'Training for your engineering team',
  introBody:
    "Specialized on-site engineering training to enhance your team's technical capabilities through advanced engineering methodologies, international codes and standards, and practical industrial applications.",
  points: [
    { title: 'On-site training', body: 'Group sessions for your engineers, at your site or online.' },
    { title: 'Customized syllabus', body: 'We adapt topics, depth and examples to the codes and software your team uses.' },
    { title: 'Practical engineering', body: 'Pressure vessels, piping, rotating equipment and structural integrity.' },
  ],
  mainImage: '/images/corporate-training/classroom.jpg',
  mainImageAlt: 'A trainer presenting a pressure vessel nozzle analysis to engineers at their workplace',
  topicsHeading: 'What we train',
  topics: [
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
      image: '',
      alt: '',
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
  ],
  ctaText: 'Planning training for your company? Tell us the number of participants, topics and preferred dates.',
  ctaLabel: 'Request a proposal',
}

function str(v: unknown, fallback: string, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : fallback
}

/** Only our own pictures (/images/..., /api/files/...) or https links are allowed as an image value. */
export function cleanImage(v: unknown): string {
  if (typeof v !== 'string') return ''
  const s = v.trim().slice(0, 500)
  if (s.startsWith('//')) return ''
  return s.startsWith('/') || s.startsWith('https://') ? s : ''
}

/** Turns whatever is stored (or sent by the editor) into a safe, complete content object. */
export function normalizeContent(raw: unknown): CorporateTrainingContent {
  const d = DEFAULT_CONTENT
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const points = Array.isArray(r.points)
    ? r.points
        .slice(0, MAX_POINTS)
        .map((p) => {
          const o = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>
          return { title: str(o.title, '', 120), body: str(o.body, '', 400) }
        })
        .filter((p) => p.title || p.body)
    : d.points
  const topics = Array.isArray(r.topics)
    ? r.topics
        .slice(0, MAX_TOPICS)
        .map((t) => {
          const o = (t && typeof t === 'object' ? t : {}) as Record<string, unknown>
          return { title: str(o.title, '', 120), body: str(o.body, '', 500), image: cleanImage(o.image), alt: str(o.alt, '', 200) }
        })
        .filter((t) => t.title || t.body)
    : d.topics
  return {
    heroTitle: str(r.heroTitle, d.heroTitle, 120) || d.heroTitle,
    heroSubtitle: str(r.heroSubtitle, d.heroSubtitle, 250),
    introHeading: str(r.introHeading, d.introHeading, 150),
    introBody: str(r.introBody, d.introBody, 1500),
    points,
    mainImage: 'mainImage' in r ? cleanImage(r.mainImage) : d.mainImage,
    mainImageAlt: str(r.mainImageAlt, d.mainImageAlt, 200),
    topicsHeading: str(r.topicsHeading, d.topicsHeading, 150),
    topics,
    ctaText: str(r.ctaText, d.ctaText, 400),
    ctaLabel: str(r.ctaLabel, d.ctaLabel, 60) || d.ctaLabel,
  }
}

/** Parses the stored JSON text. Anything broken falls back to the default content. */
export function parseStoredContent(text: string | null | undefined): CorporateTrainingContent {
  if (!text) return DEFAULT_CONTENT
  try {
    return normalizeContent(JSON.parse(text))
  } catch {
    return DEFAULT_CONTENT
  }
}
