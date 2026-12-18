import { describe, expect, it } from 'vitest'
import { buildFileKey, buildVideoKey, presignUrl } from '@/lib/r2'
import { displayFileName, fileKindOf, isR2Ref, r2KeyOf, r2Ref } from '@/lib/lesson-file'

describe('R2 documents', () => {
  it('builds a safe key and keeps the extension', () => {
    const key = buildFileKey('Module 1 – FEA foundations (v2).PPTX', 'ab12cd34', 1700000000000)
    expect(key).toBe('files/1700000000000-ab12cd34-Module-1-FEA-foundations-v2.pptx')
    expect(isR2Ref(r2Ref(key))).toBe(true)
    expect(r2KeyOf(r2Ref(key))).toBe(key)
    expect(displayFileName(r2Ref(key))).toBe('Module-1-FEA-foundations-v2.pptx')
  })
  it('works for names without an extension', () => {
    expect(buildFileKey('README', 'ab12cd34', 1)).toBe('files/1-ab12cd34-README')
  })
  it('still accepts video keys and rejects other folders or path tricks', () => {
    expect(isR2Ref(r2Ref(buildVideoKey('a.mp4', 'mp4', 'ab12cd34', 1)))).toBe(true)
    expect(isR2Ref('r2:other/x.pdf')).toBe(false)
    expect(isR2Ref('r2:files/../secret')).toBe(false)
  })
  it('classifies a document key by extension', () => {
    expect(fileKindOf('files/1-ab-x.pdf')).toBe('pdf')
    expect(fileKindOf('files/1-ab-x.pptx')).toBe('other')
  })
  it('signs the download name into the address', () => {
    const url = presignUrl({ method: 'GET', host: 'h.r2.cloudflarestorage.com', path: '/b/files/x.pptx', accessKeyId: 'k', secretAccessKey: 's', expiresSeconds: 60, extraQuery: { 'response-content-disposition': 'attachment; filename="x.pptx"' } })
    expect(url).toContain('response-content-disposition=attachment')
    expect(url).toContain('X-Amz-Signature=')
  })
})
