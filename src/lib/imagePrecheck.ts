export async function prepareImageForAnalysis(url: string): Promise<{ base64: string; mimeType: string }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('Could not read the selected photo.'))
    el.src = url
  })

  const maxDim = 1280
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1))
  const width = Math.max(1, Math.round((img.naturalWidth || 640) * scale))
  const height = Math.max(1, Math.round((img.naturalHeight || 480) * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Image processing is unavailable in this browser.')
  ctx.drawImage(img, 0, 0, width, height)

  // Fast on-device blank/pitch-dark frame check across the whole image (downsampled to 32x32).
  const probe = document.createElement('canvas')
  probe.width = 32
  probe.height = 32
  const probeCtx = probe.getContext('2d')
  if (probeCtx) {
    probeCtx.drawImage(canvas, 0, 0, 32, 32)
    const sample = probeCtx.getImageData(0, 0, 32, 32).data
    let sum = 0
    let sumSq = 0
    const count = sample.length / 4
    for (let i = 0; i < sample.length; i += 4) {
      const lum = 0.299 * sample[i] + 0.587 * sample[i + 1] + 0.114 * sample[i + 2]
      sum += lum
      sumSq += lum * lum
    }
    const mean = sum / Math.max(1, count)
    const variance = sumSq / Math.max(1, count) - mean * mean
    if (variance < 2) {
      throw new Error('The photo looks blank or pitch-dark. Please take a clearer picture.')
    }
  }

  const dataUrl = canvas.toDataURL('image/jpeg', 0.85)
  const comma = dataUrl.indexOf(',')
  return {
    base64: comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl,
    mimeType: 'image/jpeg',
  }
}

