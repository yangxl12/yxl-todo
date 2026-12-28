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

function encode(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob)
      else reject(new Error('图片压缩失败，请换一张图片。'))
    }, type, quality)
  })
}

async function compress(image: HTMLImageElement, scale: number): Promise<Blob> {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('当前浏览器无法压缩图片。')
  let type = 'image/webp'
  try {
    for (let attempt = 0; attempt < 8; attempt++) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
      context.imageSmoothingQuality = 'high'
      if (type === 'image/jpeg') {
        context.fillStyle = '#fff'
        context.fillRect(0, 0, canvas.width, canvas.height)
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height)

      const blob = await encode(canvas, type, attempt === 0 ? 0.86 : 0.76)
      if (blob.size > 0 && blob.size <= MAX_IMAGE_BYTES) return blob
      // Browsers without a WebP encoder return PNG for a WebP request.
      if (blob.type === 'image/png') type = 'image/jpeg'
      else if (attempt > 0) scale *= Math.min(0.85, Math.sqrt(MAX_IMAGE_BYTES / blob.size))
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
  const url = URL.createObjectURL(input)
  try {
    const image = new Image()
    image.src = url
    await image.decode().catch(() => { throw new Error('无法读取图片，请检查格式或换一张图片。') })
    const edge = Math.max(image.naturalWidth, image.naturalHeight)
    if (edge <= MAX_EDGE && input.size <= MAX_IMAGE_BYTES) return readDataUrl(input)
    return readDataUrl(await compress(image, Math.min(1, MAX_EDGE / edge)))
  } finally {
    URL.revokeObjectURL(url)
  }
}
