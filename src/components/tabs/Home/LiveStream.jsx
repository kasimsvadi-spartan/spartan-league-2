import { useState } from 'react'
import { Play } from 'lucide-react'
import { parseYouTube } from '../../../lib/youtube'
import { Card } from '../../layout/Card'

// The YouTube stream box. The admin pastes the link; everyone else sees the player. While the
// Grand Final is coming up and no link is set yet, viewers get a "coming soon" placeholder.
export function LiveStream({ data, persist, isAdmin, finalAhead, finished }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [err, setErr] = useState('')
  const stream = parseYouTube(data.liveStreamUrl)

  if (!stream && !isAdmin && !finalAhead) return null

  function startEdit() {
    setDraft(data.liveStreamUrl || '')
    setErr('')
    setEditing((e) => !e)
  }
  function save() {
    const parsed = parseYouTube(draft)
    if (!parsed) { setErr('That is not a YouTube link. Paste the link from the Share button on YouTube.'); return }
    persist({ ...data, liveStreamUrl: parsed.url })
    setEditing(false)
  }
  function remove() {
    persist({ ...data, liveStreamUrl: '' })
    setEditing(false)
  }

  return (
    <Card style={{ borderColor: 'rgba(255, 60, 60, 0.55)' }}>
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className={stream && !finished ? 'live-dot' : ''} style={{ width: 8, height: 8, borderRadius: '50%', background: '#ff3b3b', display: 'inline-block' }} />
          <p className="text-xs uppercase tracking-wide" style={{ color: 'var(--cream)' }}>{finished ? 'Watch the Grand Final' : 'Live on YouTube'}</p>
        </div>
        {isAdmin && (
          <button onClick={startEdit} className="text-xs" style={{ color: 'var(--gold)' }}>
            {editing ? 'Cancel' : stream ? 'Change link' : '+ Add link'}
          </button>
        )}
      </div>

      {isAdmin && editing && (
        <div className="mb-1">
          <input value={draft} onChange={(e) => { setDraft(e.target.value); setErr('') }} placeholder="https://youtube.com/live/…" className="field w-full px-2.5 py-2 text-sm mb-2" />
          {err && <p className="text-xs mb-2" style={{ color: 'var(--red)' }}>{err}</p>}
          <div className="flex gap-2">
            <button onClick={save} className="gold-btn flex-1 py-1.5 rounded-md text-sm">Save</button>
            {stream && <button onClick={remove} className="plain-btn px-3 py-1.5 rounded-md text-sm">Remove</button>}
          </div>
        </div>
      )}

      {stream && !editing && (
        <>
          {stream.id && (
            <div className="rounded-md overflow-hidden mb-2" style={{ aspectRatio: '16 / 9', background: '#000' }}>
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${stream.id}`}
                title="Spartan League 2 live stream"
                className="w-full h-full"
                style={{ border: 0 }}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
          )}
          <a href={stream.url} target="_blank" rel="noopener noreferrer" className="w-full py-2.5 rounded-md text-sm font-bold flex items-center justify-center gap-2" style={{ background: '#e62b2b', color: '#fff', textDecoration: 'none' }}>
            <Play size={14} fill="#fff" /> Watch on YouTube
          </a>
        </>
      )}

      {!stream && !editing && (
        <div className="rounded-md flex flex-col items-center justify-center text-center px-4 py-6" style={{ background: 'var(--ink)' }}>
          <Play size={28} color="#ff3b3b" fill="#ff3b3b" />
          <p className="text-sm mt-2" style={{ color: 'var(--cream)' }}>The Grand Final will be streamed live</p>
          <p className="text-[11px] mt-1" style={{ color: 'var(--muted2)' }}>The YouTube link will appear here.</p>
        </div>
      )}
    </Card>
  )
}
