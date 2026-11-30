import { describe, expect, it } from 'vitest'
import { buildPrivateS3ObjectKey, preparePrivateS3Upload, validateUploadMetadata } from './awsUploadService.js'

describe('awsUploadService', () => {
  it('validates prescription, food, and lab image metadata', () => {
    expect(() =>
      validateUploadMetadata({ category: 'prescription', mimeType: 'image/jpeg', sizeBytes: 1024 }),
    ).not.toThrow()
    expect(() =>
      validateUploadMetadata({ category: 'food', mimeType: 'image/png', sizeBytes: 2048 }),
    ).not.toThrow()
    expect(() =>
      validateUploadMetadata({ category: 'lab', mimeType: 'image/webp', sizeBytes: 4096 }),
    ).not.toThrow()
    expect(() =>
      validateUploadMetadata({ category: 'invalid', mimeType: 'image/jpeg', sizeBytes: 1024 }),
    ).toThrow(/Category/)
    expect(() =>
      validateUploadMetadata({ category: 'lab', mimeType: 'application/pdf', sizeBytes: 1024 }),
    ).toThrow(/JPEG, PNG, and WebP/)
  })

  it('builds sanitized private S3 keys', () => {
    const key = buildPrivateS3ObjectKey({
      category: 'prescription',
      mimeType: 'image/jpeg',
      userId: 'senior/123?abc',
    })
    expect(key.startsWith('private/uploads/senior123abc/prescription/')).toBe(true)
    expect(key.endsWith('.jpg')).toBe(true)
  })

  it('falls back to mock preparation when VITE_AWS_PRESIGN_ENDPOINT is unset', async () => {
    const result = await preparePrivateS3Upload({
      category: 'food',
      fileName: 'label.png',
      mimeType: 'image/png',
      sizeBytes: 5000,
      userId: 'senior-1',
      env: {},
    })
    expect(result.mode).toBe('mock')
    expect(result.uploadUrl).toBeNull()
    expect(result.objectKey).toContain('private/uploads/senior-1/food/')
    expect(result.requiredHeaders['Content-Type']).toBe('image/png')
  })
})
