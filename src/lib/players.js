// Name/team matching for CricHeroes CSV imports and player lookups elsewhere.

// Draft category (A-I), one per team per category - the same convention Season 1 used.
export const CATEGORY_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I']

// CricHeroes team names carry a season suffix — "MMT RANGERS SL1" in older exports,
// "MMT RANGERS (SL2)" in current ones — that must be stripped before matching against our
// own team names.
export function normTeam(s) {
  return (s || '').replace(/\s*\(?\s*SL\s*\d+\s*\)?\s*$/i, '').trim().toLowerCase()
}

export function normName(s) {
  return (s || '').trim().toLowerCase().replace(/\s+/g, ' ')
}

export function findTeamByName(teams, rawName) {
  const n = normTeam(rawName)
  return teams.find((t) => t.name.trim().toLowerCase() === n) || null
}

// The parent team of a named player, if they're on any squad — used by the guest tracker to
// flag a guest whose own parent team is one of the three teams already in a slot, which the
// rulebook (section 8) doesn't allow: "A player may not guest in a slot in which his parent
// team is playing."
export function parentTeamOf(teams, name) {
  const n = normName(name)
  if (!n) return null
  return teams.find((t) => (t.players || []).some((p) => normName(p.name) === n)) || null
}

// CricHeroes sometimes lists one person under two names (a fuller profile name in one export),
// which would split their season into two players. Keyed by "that name|team".
const NAME_ALIASES = {
  'ehsan ansari|blue falcon': 'Ehsan', // the Grand Final export
}
export function canonicalName(name, teamRaw) {
  return NAME_ALIASES[normName(name) + '|' + normTeam(teamRaw)] || name
}

export function playerKey(name, teamRaw) {
  return normName(name) + '|' + normTeam(teamRaw)
}

// A player's photo often already exists somewhere else under the same name (the Player
// Pool, most reliably, since every real person passes through it) — check there before
// asking the admin to upload the same picture again.
export function findPoolPhoto(playerPool, name) {
  const n = normName(name)
  if (!n) return ''
  const hit = (playerPool || []).find((p) => p.photoUrl && normName(p.name) === n)
  return hit ? hit.photoUrl : ''
}

export function num(v) {
  const n = parseFloat(v)
  return Number.isFinite(n) ? n : null
}

export function mean(arr) {
  const vals = arr.filter((v) => v != null)
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null
}

export function sum(arr) {
  return arr.filter((v) => v != null).reduce((a, b) => a + b, 0)
}

export function fmt(n, d = 2) {
  return n == null ? '—' : Number(n).toFixed(d)
}
