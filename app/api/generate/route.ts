import { NextRequest, NextResponse } from 'next/server'

const LIMIT_PER_IP = 5
const LIMIT_PER_DAY = 100

const ipUsage: Record<string, { count: number; date: string }> = {}
let dailyTotal = { count: 0, date: '' }

function getToday() {
  return new Date().toISOString().slice(0, 10)
}

function getClientIP(req: NextRequest): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0] ||
    req.headers.get('x-real-ip') ||
    'unknown'
  )
}

// Endpoint untuk cek limit dan buat task dari URL yang sudah diupload
export async function POST(req: NextRequest) {
  try {
    const today = getToday()
    const ip = getClientIP(req)

    if (dailyTotal.date !== today) dailyTotal = { count: 0, date: today }
    if (ipUsage[ip]?.date !== today) ipUsage[ip] = { count: 0, date: today }

    if (dailyTotal.count >= LIMIT_PER_DAY) {
      return NextResponse.json(
        { error: 'Limit harian server habis. Coba lagi besok!', limitReached: true },
        { status: 429 }
      )
    }

    if (ipUsage[ip].count >= LIMIT_PER_IP) {
      return NextResponse.json(
        { error: `Limit ${LIMIT_PER_IP}x per hari tercapai. Coba lagi besok!`, limitReached: true },
        { status: 429 }
      )
    }

    const apiKey = process.env.PIAPI_API_KEY
    if (!apiKey) {
      return NextResponse.json({ error: 'API key tidak dikonfigurasi' }, { status: 500 })
    }

    const { imageUrl, videoUrl, prompt, cfgScale, orientation } = await req.json()

    if (!imageUrl || !videoUrl) {
      return NextResponse.json({ error: 'Image URL dan Video URL wajib diisi' }, { status: 400 })
    }

    // Buat task motion control di PiAPI
    const taskRes = await fetch('https://api.piapi.ai/api/v1/task', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      },
      body: JSON.stringify({
        model: 'kling',
        task_type: 'motion_control',
        input: {
          image_url: imageUrl,
          video_url: videoUrl,
          prompt: prompt || '',
          cfg_scale: cfgScale || 0.5,
          motion_direction: orientation || 'video',
          mode: 'std',
          version: '2.6',
        },
        config: { service_mode: 'public' },
      }),
    })

    const taskData = await taskRes.json()

    if (!taskRes.ok) {
      return NextResponse.json(
        { error: taskData.message || 'Gagal membuat task' },
        { status: taskRes.status }
      )
    }

    const taskId = taskData.data?.task_id || taskData.task_id
    if (!taskId) {
      return NextResponse.json({ error: 'Task ID tidak ditemukan' }, { status: 500 })
    }

    ipUsage[ip].count++
    dailyTotal.count++

    return NextResponse.json({
      task_id: taskId,
      remaining: LIMIT_PER_IP - ipUsage[ip].count,
    })

  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Server error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

// Endpoint untuk cek status task
export async function GET(req: NextRequest) {
  const taskId = req.nextUrl.searchParams.get('task_id')
  const apiKey = process.env.PIAPI_API_KEY

  if (!taskId || !apiKey) {
    return NextResponse.json({ error: 'Missing params' }, { status: 400 })
  }

  const res = await fetch(`https://api.piapi.ai/api/v1/task/${taskId}`, {
    headers: { 'x-api-key': apiKey },
  })

  const data = await res.json()
  const status = data.data?.status || data.status
  const videoUrl =
    data.data?.output?.video_url ||
    data.data?.output?.works?.[0]?.video?.resource ||
    ''

  return NextResponse.json({ status, video_url: videoUrl })
}
