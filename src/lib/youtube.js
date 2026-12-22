const HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'youtube-nocookie.com', 'www.youtube-nocookie.com']
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/

// Reads an admin-pasted stream link. Returns null for anything that isn't a YouTube address,
// otherwise { url, id } - id is null for links with no single video (a channel's /live page),
// which can be opened but not embedded.
export function parseYouTube(input) {
  const raw = (input || '').trim()
  if (!raw) return null
  let u
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`)
  } catch {
    return null
  }
  const host = u.hostname.toLowerCase()
  if (!['http:', 'https:'].includes(u.protocol) || !HOSTS.includes(host)) return null
  u.protocol = 'https:'
  const parts = u.pathname.split('/').filter(Boolean)
  let id = null
  if (host === 'youtu.be') id = parts[0]
  else if (parts[0] === 'watch') id = u.searchParams.get('v')
  else if (['live', 'embed', 'shorts'].includes(parts[0])) id = parts[1]
  return { url: u.href, id: id && VIDEO_ID.test(id) ? id : null }
}
