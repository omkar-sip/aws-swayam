/**
 * Isolated AWS S3 private upload preparation adapter for Swayam.
 *
 * Security boundary:
 * - Never embeds AWS access keys, secret keys, or IAM credentials in frontend code.
 * - Prepares metadata and requests a short-lived pre-signed PUT URL from a backend
 *   endpoint (`VITE_AWS_PRESIGN_ENDPOINT`) when configured, with deterministic mock
 *   fallback for local development and hackathon demos.
 * - Does NOT perform image analysis or medical interpretation.
 */

export const SUPPORTED_DOCUMENT_CATEGORIES = ['prescription', 'food', 'lab']
export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024 // 10 MB

const MIME_TO_EXTENSION = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

/**
 * Generates a sanitized, non-guessable private S3 object key.
 * @param {{ category: 'prescription' | 'food' | 'lab', mimeType: string, userId?: string }} params
 * @returns {string}
 */
export function buildPrivateS3ObjectKey({ category, mimeType, userId = 'anonymous' }) {
  if (!SUPPORTED_DOCUMENT_CATEGORIES.includes(category)) {
    throw new Error(`Unsupported document category: ${String(category)}`)
  }
  const ext = MIME_TO_EXTENSION[mimeType]
  if (!ext) {
    throw new Error(`Unsupported image MIME type: ${String(mimeType)}`)
  }
  const safeUser = String(userId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'anonymous'
  const randomSuffix =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`

  // TODO(aws-s3): Align key prefix with S3 bucket IAM policy & lifecycle expiry rules.
  return `private/uploads/${safeUser}/${category}/${Date.now()}-${randomSuffix}.${ext}`
}

/**
 * Validates file metadata before requesting a pre-signed S3 upload URL.
 * @param {{ category: 'prescription' | 'food' | 'lab', fileName?: string, mimeType: string, sizeBytes: number }} fileMeta
 */
export function validateUploadMetadata(fileMeta) {
  if (!fileMeta || typeof fileMeta !== 'object') {
    throw new Error('Upload metadata is required.')
  }
  if (!SUPPORTED_DOCUMENT_CATEGORIES.includes(fileMeta.category)) {
    throw new Error('Category must be prescription, food, or lab.')
  }
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(fileMeta.mimeType)) {
    throw new Error('Only JPEG, PNG, and WebP images are supported.')
  }
  if (!Number.isFinite(fileMeta.sizeBytes) || fileMeta.sizeBytes <= 0) {
    throw new Error('Image size must be greater than 0 bytes.')
  }
  if (fileMeta.sizeBytes > MAX_UPLOAD_BYTES) {
    throw new Error('Image exceeds the 10 MB maximum upload limit.')
  }
}

/**
 * Prepares a private S3 image upload without putting any AWS credentials in the client.
 *
 * TODO(aws-s3): Deploy an API Gateway + AWS Lambda presigner behind Firebase ID token
 * verification and set `VITE_AWS_PRESIGN_ENDPOINT` in AWS Amplify environment variables.
 * TODO(aws-s3): Enforce bucket-level Block Public Access, SSE-KMS encryption, and
 * `x-amz-server-side-encryption` headers on the generated pre-signed PUT URL.
 *
 * @param {{
 *   category: 'prescription' | 'food' | 'lab',
 *   fileName?: string,
 *   mimeType: string,
 *   sizeBytes: number,
 *   userId?: string,
 *   env?: Record<string, string | undefined>,
 *   fetchImpl?: typeof fetch
 * }} input
 */
export async function preparePrivateS3Upload(input) {
  validateUploadMetadata(input)

  const env = input.env ?? (typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {})
  const presignEndpoint = (env.VITE_AWS_PRESIGN_ENDPOINT || '').trim()
  const region = (env.VITE_AWS_REGION || 'ap-south-1').trim()
  const bucket = (env.VITE_AWS_S3_BUCKET || 'swayam-private-uploads-placeholder').trim()
  const objectKey = buildPrivateS3ObjectKey({
    category: input.category,
    mimeType: input.mimeType,
    userId: input.userId,
  })

  if (!presignEndpoint) {
    // Mock fallback keeps the adapter safe and testable before the AWS Lambda presigner is wired.
    return {
      mode: 'mock',
      region,
      bucket,
      objectKey,
      uploadMethod: 'PUT',
      uploadUrl: null,
      requiredHeaders: {
        'Content-Type': input.mimeType,
        'x-amz-server-side-encryption': 'AES256',
      },
      expiresInSeconds: 300,
      note: 'Mock S3 upload preparation only. Set VITE_AWS_PRESIGN_ENDPOINT to enable live pre-signed S3 uploads.',
    }
  }

  const fetchFn = input.fetchImpl ?? fetch
  const response = await fetchFn(presignEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      category: input.category,
      fileName: input.fileName || 'capture',
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      objectKey,
    }),
  })

  if (!response.ok) {
    throw new Error(`Unable to prepare private S3 upload (HTTP ${response.status}).`)
  }

  const payload = await response.json()
  return {
    mode: 'presigned',
    region: payload.region || region,
    bucket: payload.bucket || bucket,
    objectKey: payload.objectKey || objectKey,
    uploadMethod: 'PUT',
    uploadUrl: payload.uploadUrl,
    requiredHeaders: payload.requiredHeaders || { 'Content-Type': input.mimeType },
    expiresInSeconds: payload.expiresInSeconds || 300,
  }
}

