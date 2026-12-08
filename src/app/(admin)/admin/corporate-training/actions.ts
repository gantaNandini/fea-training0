'use server'

import { revalidatePath } from 'next/cache'
import { db } from '@/lib/db'
import { assertAdmin, errorResult, type ActionResult } from '@/lib/admin/guard'
import { CORPORATE_TRAINING_KEY, normalizeContent, type CorporateTrainingContent } from '@/lib/corporate-training'

export async function saveCorporateTraining(content: CorporateTrainingContent): Promise<ActionResult> {
  try {
    await assertAdmin()
    const clean = normalizeContent(content)
    if (clean.topics.length === 0) return { ok: false, error: 'Add at least one topic.' }
    const value = JSON.stringify(clean)
    await db.siteSetting.upsert({
      where: { key: CORPORATE_TRAINING_KEY },
      update: { value },
      create: { key: CORPORATE_TRAINING_KEY, value },
    })
    revalidatePath('/corporate-training')
    return { ok: true, message: 'Corporate training page saved.' }
  } catch (e) {
    return errorResult(e)
  }
}

/** Removes the saved version, so the page goes back to the original content. */
export async function resetCorporateTraining(): Promise<ActionResult> {
  try {
    await assertAdmin()
    await db.siteSetting.deleteMany({ where: { key: CORPORATE_TRAINING_KEY } })
    revalidatePath('/corporate-training')
    return { ok: true, message: 'Page reset to the original content.' }
  } catch (e) {
    return errorResult(e)
  }
}
