'use client'

import { useState, useCallback, useRef } from 'react'

const MAX_IMAGE_SIZE = 10 * 1024 * 1024  // 10MB
const MAX_VIDEO_SIZE = 100 * 1024 * 1024 // 100MB

// Upload lewat server (/api/upload) — bukan langsung ke PiAPI
// Menghindari CORS block + API key tidak bocor ke browser
async function uploadViaServer(file: File): Promise<string> {
  const fd = new FormData()
  fd.append('file', file)

  const res = await fetch('/api/upload', {
    method: 'POST',
    body: fd,
  })

  const data = await res.json()
  if (!res.ok || data.error) {
    throw new Error(data.error || 'Gagal upload file')
  }

  return data.url
}

export default function Home() {
  const [image, setImage] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState('')
  const [video, setVideo] = useState<File | null>(null)
  const [videoName, setVideoName] = useState('')
  const [prompt, setPrompt] = useState('')
  const [orientation, setOrientation] = useState('video')
  const [cfgScale, setCfgScale] = useState(0.5)
  const [loading, setLoading] = useState(false)
  const [resultUrl, setResultUrl] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  // Ref untuk mencegah double-submit / race condition
  const pollingRef = useRef(false)

  const handleImageDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    const file = e.dataTransfer.files[0]
    if (!file || !file.type.startsWith('image/')) return
    if (file.size > MAX_IMAGE_SIZE) { setError('Ukuran gambar melebihi batas 10MB'); return }
    setImage(file)
    setImagePreview(URL.createObjectURL(file))
    setError('')
  }, [])

  const handleVideoDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    const file = e.dataTransfer.files[0]
    if (!file || !file.type.startsWith('video/')) return
    if (file.size > MAX_VIDEO_SIZE) { setError('Ukuran video melebihi batas 100MB'); return }
    setVideo(file)
    setVideoName(file.name)
    setError('')
  }, [])

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > MAX_IMAGE_SIZE) { setError('Ukuran gambar melebihi batas 10MB'); return }
    setImage(file)
    setImagePreview(URL.createObjectURL(file))
    setError('')
  }

  const handleVideoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > MAX_VIDEO_SIZE) { setError('Ukuran video melebihi batas 100MB'); return }
    setVideo(file)
    setVideoName(file.name)
    setError('')
  }

  const pollStatus = async (taskId: string) => {
    pollingRef.current = true
    const maxAttempts = 36
    for (let i = 0; i < maxAttempts; i++) {
      if (!pollingRef.current) return // batalkan jika ada generate baru
      await new Promise(r => setTimeout(r, 10000))
      try {
        const res = await fetch(`/api/generate?task_id=${taskId}`)
        const data = await res.json()
        if ((data.status === 'completed' || data.status === 'succeed') && data.video_url) {
          setResultUrl(data.video_url)
          setLoading(false)
          setStatus('Video siap!')
          pollingRef.current = false
          return
        }
        if (data.status === 'failed') {
          setError('Generate gagal. Coba lagi.')
          setLoading(false)
          pollingRef.current = false
          return
        }
        setStatus(`Memproses... (${i + 1}/36)`)
      } catch { continue }
    }
    setError('Timeout. Coba lagi.')
    setLoading(false)
    pollingRef.current = false
  }

  const handleGenerate = async () => {
    if (loading) return // anti double-submit
    if (!image) { setError('Upload reference image dulu!'); return }
    if (!video) { setError('Upload reference video dulu!'); return }

    // Stop polling sebelumnya jika ada
    pollingRef.current = false

    setLoading(true)
    setError('')
    setResultUrl('')
    setStatus('Mengupload file...')

    try {
      // Upload lewat server — API key aman, tidak ada CORS issue
      const [imageUrl, videoUrl] = await Promise.all([
        uploadViaServer(image),
        uploadViaServer(video),
      ])

      setStatus('Membuat task...')

      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageUrl, videoUrl, prompt, cfgScale, orientation }),
      })

      const data = await res.json()
      if (data.error) { setError(data.error); setLoading(false); return }

      setStatus('Sedang diproses Kling AI...')
      pollStatus(data.task_id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal. Coba lagi.')
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen bg-[#0a0a0a] text-white p-6">
      <div className="max-w-2xl mx-auto">

        <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-6 mb-4 text-center">
          <h1 className="text-2xl font-bold tracking-widest text-[#378ADD] uppercase">
            Motion Video Viral
          </h1>
          <p className="text-sm text-gray-400 mt-1">
            motion control generator · Powered by <span className="text-[#378ADD] font-semibold">Mas Deck</span>
          </p>
          <a href="https://instagram.com/decky.krisna" target="_blank" rel="noopener noreferrer"
            className="text-xs text-[#E1306C] hover:underline mt-1 block">
            follow IG: @decky.krisna
          </a>
        </div>

        <div className="grid grid-cols-2 gap-4 mb-4">
          <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-4">
            <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase mb-1">Reference Image</p>
            <p className="text-xs text-gray-600 mb-3">JPG, PNG, WebP · max 10MB</p>
            <div className={`border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition-colors ${imagePreview ? 'border-[#378ADD] bg-[#0d1a2a]' : 'border-[#2a2a2a] hover:border-[#378ADD]'}`}
              onDrop={handleImageDrop} onDragOver={(e) => e.preventDefault()}
              onClick={() => document.getElementById('imgInput')?.click()}>
              {imagePreview
                ? <img src={imagePreview} alt="preview" className="max-h-28 mx-auto rounded-lg object-contain" />
                : <><div className="text-3xl text-gray-600 mb-1">↑</div><p className="text-xs text-gray-500">Click or drag image here</p></>
              }
            </div>
            <input id="imgInput" type="file" accept="image/*" className="hidden" onChange={handleImageChange} />
          </div>

          <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-4">
            <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase mb-1">Reference Video</p>
            <p className="text-xs text-gray-600 mb-3">MP4, MOV · max 100MB</p>
            <div className={`border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition-colors ${videoName ? 'border-[#378ADD] bg-[#0d1a2a]' : 'border-[#2a2a2a] hover:border-[#378ADD]'}`}
              onDrop={handleVideoDrop} onDragOver={(e) => e.preventDefault()}
              onClick={() => document.getElementById('vidInput')?.click()}>
              {videoName
                ? <><div className="text-2xl text-[#378ADD] mb-2">▶</div><p className="text-xs text-[#378ADD] break-all">{videoName}</p></>
                : <><div className="text-3xl text-gray-600 mb-1">↑</div><p className="text-xs text-gray-500">Click or drag video here</p></>
              }
            </div>
            <input id="vidInput" type="file" accept="video/*" className="hidden" onChange={handleVideoChange} />
          </div>
        </div>

        <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-5 mb-4">
          <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase mb-3">
            Prompt <span className="text-gray-600 normal-case font-normal tracking-normal">· Optional</span>
          </p>
          <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. The character walks forward slowly, arms swaying naturally..."
            rows={3} className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-lg px-4 py-2.5 text-sm text-gray-300 outline-none focus:border-[#378ADD] resize-none" />
        </div>

        <div className="grid grid-cols-2 gap-4 mb-4">
          <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-5">
            <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase mb-3">Character Orientation</p>
            <select value={orientation} onChange={(e) => setOrientation(e.target.value)}
              className="w-full bg-[#0d0d0d] border border-[#2a2a2a] rounded-lg px-3 py-2.5 text-sm text-gray-300 outline-none focus:border-[#378ADD]">
              <option value="video">Video (default)</option>
              <option value="front">Front facing</option>
              <option value="side">Side view</option>
              <option value="back">Back view</option>
            </select>
          </div>
          <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-5">
            <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase mb-1">
              CFG Scale <span className="text-gray-600 font-normal normal-case tracking-normal">0 = free, 1 = strict</span>
            </p>
            <div className="flex items-center gap-2 mt-3">
              <span className="text-xs text-gray-600">0</span>
              <input type="range" min={0} max={1} step={0.05} value={cfgScale}
                onChange={(e) => setCfgScale(parseFloat(e.target.value))}
                className="flex-1 accent-[#378ADD]" />
              <span className="text-xs text-gray-600">1</span>
            </div>
            <p className="text-center text-sm text-[#378ADD] font-semibold mt-1">{cfgScale.toFixed(2)}</p>
          </div>
        </div>

        {error && (
          <div className="bg-red-950 border border-red-800 rounded-xl px-4 py-3 mb-4 text-sm text-red-400">
            {error}
          </div>
        )}

        <button onClick={handleGenerate} disabled={loading}
          className="w-full bg-[#378ADD] text-white font-bold py-4 rounded-xl text-sm tracking-widest uppercase transition hover:bg-[#185FA5] disabled:bg-[#333] disabled:text-gray-600 disabled:cursor-not-allowed">
          {loading ? status || 'Memproses...' : 'Generate Video'}
        </button>

        {loading && (
          <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl p-4 mt-4 flex items-center gap-3">
            <div className="w-2 h-2 rounded-full bg-[#378ADD] animate-pulse flex-shrink-0" />
            <span className="text-sm text-gray-400">{status} — estimasi 1-3 menit</span>
          </div>
        )}

        {resultUrl && (
          <div className="bg-[#161616] border border-[#378ADD] rounded-xl p-5 mt-4">
            <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase mb-3">Hasil Video</p>
            <video src={resultUrl} controls autoPlay loop className="w-full rounded-lg" />
            <a href={resultUrl} download="video-kling.mp4"
              className="block text-center mt-3 text-sm text-[#378ADD] hover:underline">↓ Download Video</a>
          </div>
        )}

      </div>
    </main>
  )
}
