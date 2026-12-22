import { useEffect, useState } from 'react'
import { Trophy, Zap } from 'lucide-react'
import { MATCH_LABELS, computeFinalSlotAdvantageHolder, computeLeagueStandings } from '../../../lib/scoring'
import { findPoolPhoto, normName } from '../../../lib/players'
import { sortBatting, sortMvp } from '../../../lib/stats'
import { PlayerAvatar } from '../../shared/PlayerAvatar'
import { TeamLogo } from '../../shared/TeamLogo'

const ordinal = (n) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th'}`

// The slot's time lives in its venue field ("21:00–00:00"); without one we only count days.
function startOf(slot) {
  const time = /^\s*(\d{1,2}):(\d{2})/.exec(slot.venue || '')
  const start = new Date(`${slot.date}T00:00`)
  if (time) start.setHours(Number(time[1]), Number(time[2]))
  return { start, hasTime: !!time }
}

function BigCountdown({ slot }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  if (!slot.date) return null
  const { start, hasTime } = startOf(slot)
  const ms = start - now
  if (ms <= 0) return <p className="display text-2xl gold-text mt-3">{ms > -24 * 3600 * 1000 ? "It's match day!" : 'Result awaited'}</p>
  const units = [
    ['Days', Math.floor(ms / 86400000)],
    ['Hours', Math.floor(ms / 3600000) % 24],
    ['Mins', Math.floor(ms / 60000) % 60],
    ['Secs', Math.floor(ms / 1000) % 60],
  ].slice(0, hasTime ? 4 : 3)
  return (
    <div className="flex justify-center gap-2 mt-3">
      {units.map(([label, value]) => (
        <div key={label} className="rounded-md py-1.5" style={{ background: 'var(--ink)', border: '1px solid var(--hair2)', width: 62 }}>
          <p className="display text-2xl gold-text">{String(value).padStart(2, '0')}</p>
          <p className="text-[9px] uppercase tracking-wide" style={{ color: 'var(--muted2)' }}>{label}</p>
        </div>
      ))}
    </div>
  )
}

// Home's headline from the moment the Grand Final line-up is known until a champion is decided.
export function GrandFinalHero({ data, slot, players, setTab }) {
  const table = computeLeagueStandings(data).table
  const holderId = computeFinalSlotAdvantageHolder(data)
  const rankOf = (id) => table.findIndex((r) => r.team.id === id) + 1
  const finalists = [...slot.teamIds].sort((a, b) => rankOf(a) - rankOf(b)).map((id) => data.teams.find((t) => t.id === id)).filter(Boolean)
  const played = slot.matches.filter((m) => m.result)

  const stars = (team) => {
    // The captain already has the big portrait, so the two stars are two other players.
    const mine = players.filter((p) => p.team && p.team.id === team.id && normName(p.name) !== normName(team.captain))
    return [...sortMvp(mine.filter((p) => p.mvp)), ...sortBatting(mine.filter((p) => !p.mvp && p.batting))].slice(0, 2)
  }
  const photo = (p, team) => {
    const sq = team.players.find((sp) => normName(sp.name) === normName(p.name))
    return (sq && sq.photoUrl) || findPoolPhoto(data.playerPool, p.name)
  }
  const nameOf = (id) => data.teams.find((t) => t.id === id)?.name

  return (
    <div className="ember-card final-hero text-center" style={{ borderColor: 'var(--gold)', padding: '20px 12px' }}>
      <div className="flex justify-center"><Trophy size={40} color="var(--gold)" /></div>
      <p className="text-[10px] uppercase tracking-[0.35em] mt-2" style={{ color: 'var(--muted)' }}>{played.length ? 'Under way now' : 'Season 2'}</p>
      <p className="display gold-text" style={{ fontSize: 38, lineHeight: 1.15 }}>THE GRAND FINAL</p>
      {slot.date && (
        <p className="text-sm mt-1" style={{ color: 'var(--cream)' }}>
          {new Date(`${slot.date}T00:00`).toDateString()}{slot.venue ? ` · ${slot.venue}` : ''}
        </p>
      )}

      {!played.length && <BigCountdown slot={slot} />}

      <p className="text-[10px] uppercase tracking-[0.3em] mt-5 mb-2" style={{ color: 'var(--gold)' }}>Battle of the captains</p>
      <div className="grid grid-cols-3 gap-2">
        {finalists.map((team) => (
          <div key={team.id} className="rounded-lg px-1 py-3 flex flex-col items-center" style={{ background: `linear-gradient(180deg, ${team.color}40, var(--ink) 75%)`, border: `1px solid ${team.color}80` }}>
            {team.captain ? (
              <>
                <div className="relative">
                  <PlayerAvatar player={{ name: team.captain, photoUrl: photo({ name: team.captain }, team) }} team={team} size={84} />
                  <span className="absolute -bottom-1 -right-2"><TeamLogo team={team} size={32} /></span>
                </div>
                <p className="text-xs font-bold mt-2 leading-tight">{team.captain}</p>
                <p className="text-[9px] uppercase tracking-[0.2em]" style={{ color: 'var(--gold)' }}>Captain</p>
              </>
            ) : <TeamLogo team={team} size={60} />}
            <p className="text-sm font-semibold mt-2 leading-tight">{team.name}</p>
            <p className="text-[10px] mt-1" style={{ color: 'var(--muted)' }}>{rankOf(team.id) <= 2 ? `${ordinal(rankOf(team.id))} in league` : 'Semi-Final winner'}</p>
            <div className="mt-2 space-y-1.5">
              {stars(team).map((p) => (
                <div key={p.name} className="flex flex-col items-center">
                  <PlayerAvatar player={{ name: p.name, photoUrl: photo(p, team) }} team={team} size={34} />
                  <p className="text-[9px] leading-tight mt-0.5" style={{ color: 'var(--muted)' }}>{p.name}</p>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {holderId && slot.teamIds.includes(holderId) && (
        <p className="text-[11px] mt-3 flex items-center justify-center gap-1" style={{ color: 'var(--gold)' }}>
          <Zap size={11} /> {nameOf(holderId)} carry the 10-run table-topper bonus
        </p>
      )}

      {played.length > 0 && (
        <div className="mt-4 space-y-1 text-left">
          {played.map((m) => (
            <div key={m.id} className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded" style={{ background: 'var(--ink)' }}>
              <span style={{ color: 'var(--muted)' }}>{MATCH_LABELS[m.type]}</span>
              <span>{m.result.tie ? 'Tied' : `${nameOf(m.result.winner)} won`}</span>
            </div>
          ))}
        </div>
      )}

      <button onClick={() => setTab('schedule')} className="text-xs mt-4" style={{ color: 'var(--gold)' }}>Match schedule →</button>
    </div>
  )
}
