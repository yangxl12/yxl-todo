import { IMAGE_TYPES, MAX_IMAGE_BYTES } from '../../lib/ideaImages'

const MAX_EDGE = 2200

function readDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('图片读取失败，请重新选择。'))
    reader.readAsDataURL(blob)
  })
}

function encode(canvas: HTMLCanvasElement | OffscreenCanvas, type: string, quality: number): Promise<Blob> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type, quality })
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob)
      else reject(new Error('图片压缩失败，请换一张图片。'))
    }, type, quality)
  })
}

async function fitImage(input: Blob, image: HTMLImageElement | ImageBitmap): Promise<Blob> {
  const edge = Math.max(image.width, image.height)
  if (edge <= MAX_EDGE && input.size <= MAX_IMAGE_BYTES) return input

  const context = typeof document === 'undefined'
    ? new OffscreenCanvas(1, 1).getContext('2d')
    : document.createElement('canvas').getContext('2d')
  if (!context) throw new Error('当前浏览器无法压缩图片。')
  const { canvas } = context
  // JPEG photos can use the faster JPEG encoder without losing transparency.
  const jpeg = input.type === 'image/jpeg'
  let type = jpeg ? 'image/jpeg' : 'image/webp'
  const initialQuality = jpeg ? 0.8 : 0.86
  let scale = Math.min(1, MAX_EDGE / edge)
  try {
    for (let attempt = 0; attempt < 8; attempt++) {
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      context.imageSmoothingQuality = 'high'
      if (type === 'image/jpeg' && !jpeg) {
        context.fillStyle = '#fff'
        context.fillRect(0, 0, canvas.width, canvas.height)
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height)

      const blob = await encode(canvas, type, attempt === 0 ? initialQuality : 0.78)
      if (!blob.size) throw new Error('图片压缩失败，请换一张图片。')
      if (blob.size <= MAX_IMAGE_BYTES) return blob
      if (type === 'image/webp' && blob.type === 'image/png') {
        // Browsers without a WebP encoder return PNG for a WebP request.
        type = 'image/jpeg'
      } else {
        // Estimate the next pixel count from the first result instead of encoding twice at full size.
        scale *= Math.min(0.95, Math.sqrt(MAX_IMAGE_BYTES / blob.size))
      }
    }
    throw new Error('压缩后图片仍然太大，请裁剪后再试。')
  } finally {
    canvas.width = canvas.height = 0
  }
}

export async function prepareIdeaImage(file: File): Promise<string> {
  // Some file pickers leave the MIME type blank even for decodable WebP photos.
  const extension = file.name.match(/\.([a-z]+)$/i)?.[1].toLowerCase()
  const type = file.type && file.type !== 'application/octet-stream'
    ? file.type : `image/${extension === 'jpg' ? 'jpeg' : extension}`
  if (!IMAGE_TYPES.includes(type)) throw new Error('请选择 JPG、PNG、WebP、GIF 或 AVIF 图片。')
  const input = type === file.type ? file : file.slice(0, file.size, type)
  if (typeof document === 'undefined') {
    const bitmap = await createImageBitmap(input)
    try {
      return readDataUrl(await fitImage(input, bitmap))
    } finally {
      bitmap.close()
    }
  }

  const url = URL.createObjectURL(input)
  try {
    const image = new Image()
    image.src = url
    await image.decode().catch(() => { throw new Error('无法读取图片，请检查格式或换一张图片。') })
    return readDataUrl(await fitImage(input, image))
  } finally {
    URL.revokeObjectURL(url)
  }
}
