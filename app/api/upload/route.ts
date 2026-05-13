import { NextRequest, NextResponse } from 'next/server'

const MAX_IMAGE_SIZE = 10 * 1024 * 1024  // 10MB
const MAX_VIDEO_SIZE = 100 * 1024 * 1024 // 100MB

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.PIAPI_API_KEY
    if (!apiKey) {
      return NextResponse.json(
        { error: 'API key tidak dikonfigurasi di server' },
        { status: 500 }
      )
    }

    const formData = await req.formData()
    const file = formData.get('file') as File | null

    if (!file) {
      return NextResponse.json({ error: 'File tidak ditemukan' }, { status: 400 })
    }

    // Validasi ukuran file
    const isVideo = file.type.startsWith('video/')
    const maxSize = isVideo ? MAX_VIDEO_SIZE : MAX_IMAGE_SIZE
    if (file.size > maxSize) {
      const maxLabel = isVideo ? '100MB' : '10MB'
      return NextResponse.json(
        { error: `Ukuran file melebihi batas maksimal ${maxLabel}` },
        { status: 400 }
      )
    }

    // Forward file ke PiAPI dari server (tidak ada CORS issue)
    const fd = new FormData()
    fd.append('file', file)

    const res = await fetch('https://api.piapi.ai/api/v1/files', {
      method: 'POST',
      headers: { 'x-api-key': apiKey },
      body: fd,
    })

    const data = await res.json()

    if (!res.ok) {
      return NextResponse.json(
        { error: data.message || 'Gagal upload ke PiAPI' },
        { status: res.status }
      )
    }

    const url = data.data?.url || data.url
    if (!url) {
      return NextResponse.json({ error: 'URL tidak ditemukan dari response PiAPI' }, { status: 500 })
    }

    return NextResponse.json({ url })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Server error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
