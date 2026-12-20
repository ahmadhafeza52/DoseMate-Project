export function readAvatar(key) {
  try {
    const value = localStorage.getItem(key)
    return value?.startsWith('data:image/jpeg;base64,') ? value : ''
  } catch {
    return ''
  }
}

export async function prepareAvatar(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 ** 2) {
    throw new Error('Unsupported image')
  }
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#eaf2ff'
    ctx.fillRect(0, 0, 256, 256)
    const size = Math.min(bitmap.width, bitmap.height)
    ctx.drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2, size, size, 0, 0, 256, 256)
    return canvas.toDataURL('image/jpeg', 0.88)
  } finally {
    bitmap.close()
  }
}
