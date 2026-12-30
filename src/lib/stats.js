import { canonicalName, findTeamByName, num, playerKey, sum } from './players'

// Extract only the requested columns at import time, keyed consistently across categories.
// For batting/bowling we also pull the underlying components (innings, not-outs, balls, runs conceded)
// so season averages and rates can be computed exactly rather than approximated.
export function extractRows(rawRows, type) {
  return rawRows.map((r) => {
    if (type === 'batting') return { name: r.name, team_name: r.team_name, total_runs: num(r.total_runs), innings: num(r.innings), not_out: num(r.not_out), ball_faced: num(r.ball_faced), highest_run: num(r.highest_run) }
    if (type === 'bowling') return { name: r.name, team_name: r.team_name, total_wickets: num(r.total_wickets), runs_conceded: num(r.runs), balls: num(r.balls) }
    if (type === 'fielding') return { name: r.name, team_name: r.team_name, total_dismissal: num(r.total_dismissal) }
    if (type === 'mvp') return { name: r['Player Name'], team_name: r['Team Name'], total: num(r.Total) }
    return r
  }).filter((r) => r.name && r.name.trim())
}

// Which part of the season an import belongs to. Chosen on the import screen; imports made
// before that choice existed are recognised by their label ("semi final - 21st dec").
export function stageOf(batch) {
  if (batch.stage) return batch.stage
  const label = batch.label || ''
  if (/semi/i.test(label)) return 'semi'
  if (/final/i.test(label)) return 'final'
  return 'league'
}

// League ruling: a player whose team goes through the Semi-Final into the Final would get an
// extra knockout slot over the top two teams, so only the better of their two counts, judged
// separately for each category. `better(a, b)` is positive when a beats b.
const BETTER = {
  batting: (a, b) => (a.total_runs ?? 0) - (b.total_runs ?? 0) || (b.ball_faced ?? 0) - (a.ball_faced ?? 0),
  bowling: (a, b) => (a.total_wickets ?? 0) - (b.total_wickets ?? 0) || (b.runs_conceded ?? 0) - (a.runs_conceded ?? 0),
  fielding: (a, b) => (a.total_dismissal ?? 0) - (b.total_dismissal ?? 0),
  mvp: (a, b) => (a.total ?? 0) - (b.total ?? 0),
}

function countedEntries(entries, category) {
  const league = entries.filter((e) => e.stage === 'league')
  const knockout = entries.filter((e) => e.stage !== 'league')
  if (!knockout.some((e) => e.stage === 'semi') || !knockout.some((e) => e.stage === 'final')) return entries.map((e) => e.row)
  const best = knockout.reduce((a, b) => (BETTER[category](b.row, a.row) > 0 ? b : a))
  return [...league, best].map((e) => e.row)
}

// Accumulates every imported slot's batting/bowling/fielding/MVP rows into one row per player,
// computing season averages/rates exactly from summed components (not by averaging per-slot averages).
// `allSlots: true` skips the knockout ruling above, for actual totals rather than rankings.
export function buildPlayerIndex(data, { allSlots = false } = {}) {
  const imports = data.statsImports || []
  const idx = {}
  const ensure = (name, teamRaw) => {
    const k = playerKey(name, teamRaw)
    if (!idx[k]) idx[k] = { name: name.trim(), teamRaw, battingEntries: [], bowlingEntries: [], fieldingEntries: [], mvpEntries: [] }
    return idx[k]
  }
  imports.forEach((batch) => {
    const stage = stageOf(batch)
    ;['batting', 'bowling', 'fielding', 'mvp'].forEach((category) => {
      ;(batch[category] || []).forEach((row) => ensure(canonicalName(row.name, row.team_name), row.team_name)[`${category}Entries`].push({ row, stage }))
    })
  })
  Object.values(idx).forEach((p) => {
    ;['batting', 'bowling', 'fielding', 'mvp'].forEach((category) => {
      const entries = p[`${category}Entries`]
      p[`${category}Entries`] = allSlots ? entries.map((e) => e.row) : countedEntries(entries, category)
    })
  })

  return Object.values(idx).map((p) => {
    const team = findTeamByName(data.teams, p.teamRaw)
    const out = { name: p.name, team }
    if (p.battingEntries.length) {
      const totalRuns = sum(p.battingEntries.map((e) => e.total_runs))
      const totalInnings = sum(p.battingEntries.map((e) => e.innings))
      const totalNotOut = sum(p.battingEntries.map((e) => e.not_out))
      const totalBalls = sum(p.battingEntries.map((e) => e.ball_faced))
      const outs = totalInnings - totalNotOut
      out.batting = {
        slots: p.battingEntries.length,
        total_runs: totalRuns,
        average: outs > 0 ? totalRuns / outs : null,
        strike_rate: totalBalls > 0 ? (totalRuns / totalBalls) * 100 : null,
      }
    }
    if (p.bowlingEntries.length) {
      const totalWickets = sum(p.bowlingEntries.map((e) => e.total_wickets))
      const totalRunsConceded = sum(p.bowlingEntries.map((e) => e.runs_conceded))
      const totalBalls = sum(p.bowlingEntries.map((e) => e.balls))
      out.bowling = {
        slots: p.bowlingEntries.length,
        total_wickets: totalWickets,
        avg: totalWickets > 0 ? totalRunsConceded / totalWickets : null,
        economy: totalBalls > 0 ? (totalRunsConceded / totalBalls) * 6 : null,
      }
    }
    if (p.fieldingEntries.length) {
      out.fielding = { slots: p.fieldingEntries.length, total_dismissal: sum(p.fieldingEntries.map((e) => e.total_dismissal)) }
    }
    if (p.mvpEntries.length) {
      out.mvp = { slots: p.mvpEntries.length, total: sum(p.mvpEntries.map((e) => e.total)) }
    }
    return out
  })
}

// Tie-break order exactly as specified: primary stat first, then the listed tiebreakers, in cricket-conventional direction.
export function sortBatting(rows) {
  return [...rows].sort((a, b) =>
    (b.batting.total_runs ?? -Infinity) - (a.batting.total_runs ?? -Infinity) ||
    (b.batting.average ?? -Infinity) - (a.batting.average ?? -Infinity) ||
    (b.batting.strike_rate ?? -Infinity) - (a.batting.strike_rate ?? -Infinity)
  )
}
export function sortBowling(rows) {
  return [...rows].sort((a, b) =>
    (b.bowling.total_wickets ?? -Infinity) - (a.bowling.total_wickets ?? -Infinity) ||
    (a.bowling.avg ?? Infinity) - (b.bowling.avg ?? Infinity) ||
    (a.bowling.economy ?? Infinity) - (b.bowling.economy ?? Infinity)
  )
}
export function sortFielding(rows) {
  return [...rows].sort((a, b) => (b.fielding.total_dismissal ?? -Infinity) - (a.fielding.total_dismissal ?? -Infinity))
}
export function sortMvp(rows) {
  return [...rows].sort((a, b) => (b.mvp.total ?? -Infinity) - (a.mvp.total ?? -Infinity))
}
