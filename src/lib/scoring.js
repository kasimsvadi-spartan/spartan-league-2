// The season's scoring engine — slot placement, margin bonus, NRR, bonus/penalty runs,
// punctuality, abandoned slots and the Final Slot advantage token — implementing the
// official SL2 rulebook exactly (src/lib/rulebookContent.js). This is the one place all of
// that math lives; nothing else should reimplement it. See scoring.test.js for the rulebook's
// worked test cases.

export const MATCH_LABELS = {
  league1: 'Match 1',
  league2: 'Match 2',
  league3: 'Match 3',
  qualifier1: 'Qualifier 1',
  eliminator: 'Eliminator',
  final: 'Final',
  series1: 'Game 1',
  series2: 'Game 2',
  series3: 'Game 3',
  series4: 'Game 4',
  series5: 'Game 5',
}
export const SERIES_ORDER = ['series1', 'series2', 'series3', 'series4', 'series5']
export const MATCH_ORDER = ['league1', 'league2', 'league3', 'qualifier1', 'eliminator', 'final']

export const LEAGUE_SLOTS_TOTAL = 21
export const TEAM_LEAGUE_SLOTS = 9 // each team plays 9 of the 21 league slots
export const KNOCKOUT_SLOTS_TOTAL = 2 // Semi-Final + Grand Final
export const TOTAL_SLOTS = LEAGUE_SLOTS_TOTAL + KNOCKOUT_SLOTS_TOTAL

// ============================================================================
// Best-of-N series slot — a league ruling for when a team can't field a side
//
// If one of a slot's three teams opts out, the other two play a best-of-5 series instead of
// the usual 6-match tri-series: the series winner (first to 3 wins) takes 4 slot points, the
// other team 2, and the team that opted out 0. All five games are always played, even once
// the winner is known, because the remaining games can still earn margin points. Every game is eligible for margin bonus/penalty points
// (full 7-over games only) and the slot can earn the punctuality bonus, exactly as in a
// regular slot — but only the two playing teams receive any of it. Bonus runs (a qualifier/
// eliminator mechanic) don't apply. Stored as slot.series = { teamIds: [a, b],
// optedOutTeamId, bestOf }, with the games as matches of type series1..series5.
// ============================================================================

export function seriesStatus(slot) {
  if (!slot.series) return null
  const { teamIds, bestOf = 5 } = slot.series
  const needed = Math.floor(bestOf / 2) + 1
  const wins = { [teamIds[0]]: 0, [teamIds[1]]: 0 }
  let played = 0
  slot.matches.forEach((m) => {
    if (!m.result) return
    played++
    if (wins[m.result.winner] != null) wins[m.result.winner]++
  })
  const winner = teamIds.find((id) => wins[id] >= needed) || null
  const loser = winner ? teamIds.find((id) => id !== winner) : null
  return { teamIds, wins, needed, played, winner, loser, decided: !!winner, complete: played === slot.matches.length }
}

// The teams actually playing a slot (the two in a series, otherwise all three).
export function activeTeamIds(slot) {
  return slot.series ? slot.series.teamIds : slot.teamIds
}

// A slot is resolved once it's abandoned or every match is played (for a series, all five
// games — the winner is known earlier, but the rest still count).
export function isSlotComplete(slot) {
  if (slot.abandonment) return true
  if (slot.series) return seriesStatus(slot).complete
  return slot.matches.every((m) => m.result)
}

export function marginBonusPts(m) {
  if (m >= 60) return 2
  if (m >= 30) return 1
  return 0
}

export function chaseBonusPts(o) {
  if (o <= 2) return 2
  if (o <= 4) return 1
  return 0
}

export function inningsForMatch(result) {
  const matchOvers = result.matchOvers || 7
  // Bonus/penalty runs count toward NRR (rulebook section 9), so use the net figures when a
  // result carries any. In a no-chase walkover the winner is credited with the opposition's
  // gross score over 1 over, and the batting-first side keeps its (negative) net total.
  if (result.walkover) {
    const firstId = result.battingFirst
    const secondId = firstId === result.teamA ? result.teamB : result.teamA
    const firstIsA = firstId === result.teamA
    return {
      [firstId]: { runs: firstIsA ? result.netScoreA : result.netScoreB, overs: firstIsA ? result.teamAOvers : result.teamBOvers },
      [secondId]: { runs: firstIsA ? result.teamAScore : result.teamBScore, overs: 1 },
    }
  }
  if (result.bonusRunsApplied && result.netScoreA != null && result.netScoreB != null && result.teamAOvers != null && result.teamBOvers != null) {
    return {
      [result.teamA]: { runs: result.netScoreA, overs: result.teamAOvers },
      [result.teamB]: { runs: result.netScoreB, overs: result.teamBOvers },
    }
  }
  // New schema: overs faced are entered directly for each team.
  if (result.teamAOvers != null && result.teamBOvers != null) {
    return {
      [result.teamA]: { runs: result.teamAScore, overs: result.teamAOvers },
      [result.teamB]: { runs: result.teamBScore, overs: result.teamBOvers },
    }
  }
  // Legacy fallback for results saved before per-team overs were tracked.
  const firstId = result.battingFirst
  const secondId = firstId === result.teamA ? result.teamB : result.teamA
  const firstRuns = firstId === result.teamA ? result.teamAScore : result.teamBScore
  const secondRuns = firstId === result.teamA ? result.teamBScore : result.teamAScore
  const secondWon = result.winner === secondId
  const secondOvers = secondWon && result.chaseOvers != null ? Number(result.chaseOvers) : matchOvers
  return { [firstId]: { runs: firstRuns, overs: matchOvers }, [secondId]: { runs: secondRuns, overs: secondOvers } }
}

export function computeNRR(results) {
  const stat = {}
  results.forEach((result) => {
    const innings = inningsForMatch(result)
    const ids = Object.keys(innings)
    if (ids.length !== 2) return
    const [x, y] = ids
    stat[x] = stat[x] || { forRuns: 0, forOvers: 0, againstRuns: 0, againstOvers: 0 }
    stat[y] = stat[y] || { forRuns: 0, forOvers: 0, againstRuns: 0, againstOvers: 0 }
    stat[x].forRuns += innings[x].runs; stat[x].forOvers += innings[x].overs
    stat[x].againstRuns += innings[y].runs; stat[x].againstOvers += innings[y].overs
    stat[y].forRuns += innings[y].runs; stat[y].forOvers += innings[y].overs
    stat[y].againstRuns += innings[x].runs; stat[y].againstOvers += innings[x].overs
  })
  const nrr = {}
  Object.entries(stat).forEach(([id, s]) => {
    nrr[id] = (s.forOvers > 0 ? s.forRuns / s.forOvers : 0) - (s.againstOvers > 0 ? s.againstRuns / s.againstOvers : 0)
  })
  return nrr
}

export function isFullOvers(result) {
  return (result.matchOvers || 7) === 7
}

export function resolveSlot(slot) {
  const league = MATCH_ORDER.slice(0, 3).map((t) => slot.matches.find((m) => m.type === t))
  const wins = {}
  slot.teamIds.forEach((id) => (wins[id] = 0))
  const leagueResults = []
  league.forEach((m) => {
    if (!m || !m.result) return
    leagueResults.push(m.result)
    if (m.result.winner) {
      if (wins[m.result.winner] != null) wins[m.result.winner]++
    } else if (m.result.tie) {
      // A tied round-robin match splits the win (rulebook: "points are split").
      ;[m.result.teamA, m.result.teamB].forEach((id) => { if (wins[id] != null) wins[id] += 0.5 })
    }
  })
  const leagueComplete = league.every((m) => m && m.result)
  const slotNRR = computeNRR(leagueResults)
  let standings = null
  if (leagueComplete) {
    standings = [...slot.teamIds].sort((a, b) => (wins[b] !== wins[a] ? wins[b] - wins[a] : (slotNRR[b] || 0) - (slotNRR[a] || 0)))
  }
  const q1 = slot.matches.find((m) => m.type === 'qualifier1')
  const el = slot.matches.find((m) => m.type === 'eliminator')
  const resolvedTeams = { qualifier1: null, eliminator: null, final: null }
  if (standings) {
    resolvedTeams.qualifier1 = [standings[0], standings[1]]
    if (q1.result) {
      const q1Loser = q1.result.winner === standings[0] ? standings[1] : standings[0]
      resolvedTeams.eliminator = [q1Loser, standings[2]]
      if (el.result) resolvedTeams.final = [q1.result.winner, el.result.winner]
    }
  }
  return { wins, slotNRR, standings, resolvedTeams, leagueComplete }
}

// Margin/chase info for display (Results tab). Margin and bonus are computed on the net
// (bonus-run-inclusive) scoreline — the same figures marginBonusForResult feeds into the
// points table — so this always agrees with the points a match actually earned, including
// for a qualifier/eliminator/Final Slot match that carried an advantage. Walkovers have no
// "margin" in this sense; callers should check result.walkover separately.
export function netMarginInfo(result) {
  if (!result || result.walkover) return null
  const full = isFullOvers(result)
  const netA = result.netScoreA ?? result.teamAScore
  const netB = result.netScoreB ?? result.teamBScore
  if (netA == null || netB == null || netA === netB) {
    if (result.superOver) {
      const loser = result.winner === result.teamA ? result.teamB : result.teamA
      return { type: 'superover', winner: result.winner, loser, bonus: 0, full }
    }
    return { type: 'tie', full }
  }
  const winner = result.winner
  const loser = winner === result.teamA ? result.teamB : result.teamA
  const winnerBattedFirst = winner === result.battingFirst
  if (winnerBattedFirst) {
    const margin = Math.abs(netA - netB)
    return { type: 'runs', margin, bonus: full ? marginBonusPts(margin) : 0, winner, loser, full }
  }
  const overs = winner === result.teamA ? result.teamAOvers : result.teamBOvers
  return { type: 'chase', overs, bonus: full && overs != null ? chaseBonusPts(overs) : 0, winner, loser, full }
}

// ============================================================================
// Bonus and penalty runs — rulebook section 9 ("Slot structure and bonus runs")
//
// The qualifier and eliminator each hand a 10-run advantage to a specific team, and the
// Final Slot's saved 1st-place bonus (also 10 runs, admin-activated — see
// computeFinalSlotAdvantageHolder below) can stack on top of the qualifier advantage for the same
// team in the same match, hence `amount` rather than a hardcoded 10. The runs are never
// attributed to a batsman: whichever team bats first has its gross score adjusted (up if it
// holds the advantage, down if its opponent does); the team batting second is untouched
// either way, since its edge is already reflected in the first team's adjusted score.
// ============================================================================

export function bonusRunsForFirstBatting(result, advantageTeamId, amount) {
  if (!advantageTeamId || !amount) return 0
  return result.battingFirst === advantageTeamId ? amount : -amount
}

// Resolves a single match into its final outcome, applying bonus/penalty runs and the
// negative-net-score walkover rule. This is the one place that mechanic lives — margin
// bonus, NRR and the points table all consume its output rather than raw teamAScore/
// teamBScore, so a match with bonus runs is scored identically everywhere it's used.
//
// `raw`: { teamA, teamB, teamAScore, teamBScore, teamAOvers, teamBOvers, battingFirst,
//          matchOvers, superOver }. teamBScore/teamBOvers are ignored when the team batting
//          first's net score goes negative, since the second team never bats.
// `advantageTeamId`/`advantageAmount`: the run advantage for this match (10, 20 if the
//          Final Slot bonus stacks with the qualifier advantage, or null/0 for most matches).
export function resolveMatch(raw, advantageTeamId = null, advantageAmount = 0) {
  const { teamA, teamB, battingFirst } = raw
  const firstId = battingFirst
  const secondId = firstId === teamA ? teamB : teamA
  const firstGross = firstId === teamA ? raw.teamAScore : raw.teamBScore
  const firstOvers = firstId === teamA ? raw.teamAOvers : raw.teamBOvers
  const adj = bonusRunsForFirstBatting(raw, advantageTeamId, advantageAmount)
  const firstNet = firstGross + adj
  const full = isFullOvers(raw)

  if (firstNet < 0) {
    // "If a side finishes on a negative total, the chasing side wins immediately without
    // batting, and earns the +2 margin bonus. For net run rate the winners are credited
    // with the opposition's gross score — the runs actually scored before the penalty —
    // over 1 over faced."
    return {
      teamA, teamB, full, walkover: true, tie: false,
      winner: secondId, loser: firstId,
      bonusRunsApplied: adj,
      grossScoreByTeam: { [firstId]: firstGross, [secondId]: null },
      netScoreByTeam: { [firstId]: firstNet, [secondId]: null },
      nrrByTeam: {
        [firstId]: { runs: firstNet, overs: firstOvers },
        [secondId]: { runs: firstGross, overs: 1 },
      },
      marginBonus: { [firstId]: -2, [secondId]: 2 },
    }
  }

  const secondGross = secondId === teamA ? raw.teamAScore : raw.teamBScore
  const secondOvers = secondId === teamA ? raw.teamAOvers : raw.teamBOvers
  const secondNet = secondGross // never adjusted — see bonusRunsForFirstBatting above
  const isTie = firstNet === secondNet

  let winner = null
  let loser = null
  if (isTie) {
    if (raw.superOver) {
      winner = raw.superOver.winner
      loser = winner === teamA ? teamB : teamA
    }
  } else {
    winner = firstNet > secondNet ? firstId : secondId
    loser = winner === firstId ? secondId : firstId
  }

  const marginBonus = { [teamA]: 0, [teamB]: 0 }
  if (winner && full) {
    const winnerBattedFirst = winner === firstId
    const margin = Math.abs(firstNet - secondNet)
    const bonus = winnerBattedFirst
      ? marginBonusPts(margin)
      : chaseBonusPts(winner === teamA ? raw.teamAOvers : raw.teamBOvers)
    marginBonus[winner] = bonus
    marginBonus[loser] = -bonus
  }

  return {
    teamA, teamB, full, walkover: false, tie: isTie && !winner,
    winner, loser,
    bonusRunsApplied: adj,
    grossScoreByTeam: { [teamA]: raw.teamAScore, [teamB]: raw.teamBScore },
    netScoreByTeam: { [firstId]: firstNet, [secondId]: secondNet },
    nrrByTeam: {
      [firstId]: { runs: firstNet, overs: firstOvers },
      [secondId]: { runs: secondNet, overs: secondOvers },
    },
    marginBonus,
  }
}

// ============================================================================
// Punctuality bonus — rulebook section 11
//
// A flat +1 to all three teams, but only if the whole slot finished inside its 9pm-12am
// window AND every one of its 6 matches started as a full 7-over contest — one shortened
// match voids the bonus for everyone even if the slot finished on time. Nothing is ever
// deducted. `punctualityOverride` is the Match Referee's discretion for a delay outside
// everyone's control (floodlight failure, rain, a double-booked cage).
// ============================================================================

export function computePunctualityBonus(slot) {
  const teamIds = activeTeamIds(slot) || []
  const award = () => Object.fromEntries(teamIds.map((id) => [id, 1]))
  const none = () => Object.fromEntries(teamIds.map((id) => [id, 0]))
  if (slot.punctualityOverride) return award()
  if (!slot.finishedOnTime) return none()
  if (slot.series) {
    // All five games must have been played, and every one a full 7-over game.
    return seriesStatus(slot).complete && slot.matches.every((m) => isFullOvers(m.result)) ? award() : none()
  }
  const allPlayedFullLength = slot.matches.length > 0 && slot.matches.every((m) => m.result && isFullOvers(m.result))
  return allPlayedFullLength ? award() : none()
}

// ============================================================================
// Abandoned slots — rulebook section 10
//
// A slot not played in full carries 6 points total, split by which teams were actually
// willing to take the field (stating willingness isn't enough). Matches already completed
// before the abandonment are discarded — they must not be scored separately. Captains agree
// willingness outside the app; the admin records the outcome by passing the willing team
// ids here, plus the winner if exactly two teams played each other.
// ============================================================================

export function computeAbandonedSlotPoints(teamIds, willingTeamIds, winnerIdIfTwoWilling = null) {
  const points = Object.fromEntries(teamIds.map((id) => [id, 0]))
  const willing = teamIds.filter((id) => willingTeamIds.includes(id))
  if (willing.length === 1) {
    points[willing[0]] = 6
  } else if (willing.length === 2 && winnerIdIfTwoWilling) {
    const loserId = willing.find((id) => id !== winnerIdIfTwoWilling)
    points[winnerIdIfTwoWilling] = 4
    if (loserId) points[loserId] = 2
  } else {
    // All three agreed not to play (or a degenerate/unset input) — split evenly.
    teamIds.forEach((id) => (points[id] = 2))
  }
  return points
}

// ============================================================================
// Final Slot 1st-place advantage — rulebook section 9
//
// The league-stage winner holds a one-use 10-run bonus for the Final Slot, usable in any
// single match before the Final (not the Final itself), forfeited once a ball is bowled if
// not activated, and rolling forward to the next eligible match if unused. It stacks with
// the standard qualifier advantage when the same team seeds 1st in the Final Slot round
// robin — resolveAdvantageAmount below is what makes that stacking arithmetic explicit.
// ============================================================================

// `finalSlotBonus`: { teamId, usedInMatchId } | null — season-level state for the one-use
// token, persisted alongside the slot data by whatever wires this into the UI.
// `qualifierAdvantageTeamId`: the team this particular match's own standard advantage (from
// resolveSlot's seeding) belongs to, or null if this match carries none.
export function resolveAdvantageAmount(finalSlotBonus, activatedForMatchId, matchId, qualifierAdvantageTeamId) {
  const bonusActive = !!finalSlotBonus && !finalSlotBonus.usedInMatchId && activatedForMatchId === matchId
  const bonusTeamId = bonusActive ? finalSlotBonus.teamId : null
  if (bonusTeamId && qualifierAdvantageTeamId === bonusTeamId) {
    return { teamId: bonusTeamId, amount: 20 }
  }
  if (bonusTeamId) return { teamId: bonusTeamId, amount: 10 }
  if (qualifierAdvantageTeamId) return { teamId: qualifierAdvantageTeamId, amount: 10 }
  return { teamId: null, amount: 0 }
}

// The league-stage table leader is who the Final Slot bonus belongs to — derived live from
// standings rather than stored, so it can never drift from the table itself. Only resolved
// once the league stage (all 21 league slots) is actually complete.
export function computeFinalSlotAdvantageHolder(data) {
  const { table, completed, total } = computeLeagueStandings(data)
  if (completed < total || table.length === 0) return null
  return table[0].team.id
}

// The single source of truth for "does this match carry a run advantage, for whom, and how
// much" — used both by ResultModal (to compute the net score when a result is saved) and by
// anything that wants to preview it before a result exists. Round-robin matches never carry
// one; the qualifier and eliminator carry the standard 10-run advantage automatically from
// the slot's own seeding; the Final Slot's saved bonus (if currently activated for this
// match) can stack on top of the qualifier advantage.
export function computeMatchAdvantage(data, slot, matchType, matchId) {
  const isFinalSlot = (slot.slotType || 'League') === 'Final'
  const isRoundRobin = matchType === 'league1' || matchType === 'league2' || matchType === 'league3'
  const none = { teamId: null, amount: 0 }
  // Round-robin matches carry no standard advantage — only the Final Slot's saved bonus
  // can apply to them (below).
  if (isRoundRobin && !isFinalSlot) return none

  const { standings, wins, resolvedTeams } = resolveSlot(slot)
  const q1 = slot.matches.find((m) => m.type === 'qualifier1')
  let autoTeamId = null
  if (matchType === 'qualifier1') autoTeamId = standings ? standings[0] : null
  // League ruling: when all three teams finish the round robin level on wins (1-1-1) and
  // are only separated by NRR, the 1st seed still gets the qualifier bonus but the
  // eliminator carries none. (Anything else can be set by hand in the result entry.)
  const levelOnWins = slot.teamIds.length > 0 && slot.teamIds.every((id) => wins[id] === wins[slot.teamIds[0]])
  if (matchType === 'eliminator' && q1 && q1.result && !levelOnWins) {
    autoTeamId = q1.result.winner === q1.result.teamA ? q1.result.teamB : q1.result.teamA
  }
  if (!isFinalSlot) {
    return autoTeamId ? { teamId: autoTeamId, amount: 10 } : none
  }
  // The Final of the Final Slot is the one match the saved bonus can't be used in.
  if (matchType === 'final') return autoTeamId ? { teamId: autoTeamId, amount: 10 } : none

  // `data.finalSlotAdvantage` only ever persists the admin's activation choice — who holds
  // the bonus is always re-derived live from standings (computeFinalSlotAdvantageHolder),
  // so it can never go stale if a result gets corrected after the fact. It only counts in a
  // match the holder is actually playing.
  const holderId = computeFinalSlotAdvantageHolder(data)
  const activation = data.finalSlotAdvantage || null
  const thisMatch = slot.matches.find((m) => m.id === matchId)
  const participants = isRoundRobin
    ? [thisMatch && thisMatch.fixedA, thisMatch && thisMatch.fixedB]
    : resolvedTeams[matchType] || []
  const holderPlays = !!holderId && participants.includes(holderId)
  const finalSlotBonus = holderPlays ? { teamId: holderId, usedInMatchId: activation?.usedInMatchId || null } : null
  return resolveAdvantageAmount(finalSlotBonus, activation?.activatedForMatchId ?? null, matchId, autoTeamId)
}

// Margin bonus for a single stored result — reads the net-score fields ResultModal writes
// at save time (see resolveMatch), so no advantage context needs to be reconstructed here.
// The winning team earns the bonus AND the losing team concedes the same amount as negative
// points — this app's own long-standing rule, kept deliberately even though the rulebook
// text only spells out the winner's side of it.
export function marginBonusForResult(result) {
  if (!result || !result.winner) return null
  const loser = result.winner === result.teamA ? result.teamB : result.teamA
  if (result.walkover) return { winner: result.winner, loser, bonus: 2 }
  if (!isFullOvers(result)) return null
  const netA = result.netScoreA ?? result.teamAScore
  const netB = result.netScoreB ?? result.teamBScore
  if (netA == null || netB == null || netA === netB) return null
  const winner = result.winner
  const winnerBattedFirst = winner === result.battingFirst
  const bonus = winnerBattedFirst
    ? marginBonusPts(Math.abs(netA - netB))
    : chaseBonusPts(winner === result.teamA ? result.teamAOvers : result.teamBOvers)
  return bonus > 0 ? { winner, loser, bonus } : null
}

// The points table is the league stage only. The Semi-Final and Final are knockouts that
// the table decides entry to, so their slot points, margins, time bonus and NRR never add to it.
export function isLeagueSlot(slot) {
  return (slot.slotType || 'League') === 'League'
}

export function computePointsTable(data) {
  const table = {}
  data.teams.forEach((t) => (table[t.id] = { placement: 0, marginBonusFor: 0, marginBonusAgainst: 0, punctuality: 0, wins: 0, runnerUp: 0, third: 0, slotsPlayed: 0 }))
  const allLeagueResults = []
  data.slots.filter(isLeagueSlot).forEach((slot) => {
    if (slot.abandonment) {
      // Section 10 "Abandoned slots": the whole slot carries 6 points total, split by who
      // was willing to play — any matches completed before the abandonment are discarded,
      // and no punctuality bonus is awarded either way.
      const pts = computeAbandonedSlotPoints(slot.teamIds, slot.abandonment.willingTeamIds || [], slot.abandonment.winnerId || null)
      Object.entries(pts).forEach(([id, p]) => { if (table[id]) { table[id].placement += p; table[id].slotsPlayed++ } })
      return
    }
    const fn = slot.matches.find((m) => m.type === 'final')
    const el = slot.matches.find((m) => m.type === 'eliminator')
    if (slot.series) {
      const st = seriesStatus(slot)
      if (st.decided) {
        if (table[st.winner]) { table[st.winner].placement += 4; table[st.winner].wins++; table[st.winner].slotsPlayed++ }
        if (table[st.loser]) { table[st.loser].placement += 2; table[st.loser].runnerUp++; table[st.loser].slotsPlayed++ }
        // The team that opted out gets nothing, but the slot still counts as one of its slots.
        const out = slot.series.optedOutTeamId
        if (table[out]) table[out].slotsPlayed++
      }
    } else if (fn && fn.result) {
      const w = fn.result.winner, l = w === fn.result.teamA ? fn.result.teamB : fn.result.teamA
      if (table[w]) { table[w].placement += 4; table[w].wins++; table[w].slotsPlayed++ }
      if (table[l]) { table[l].placement += 2; table[l].runnerUp++; table[l].slotsPlayed++ }
      if (el && el.result) {
        const el3 = el.result.winner === el.result.teamA ? el.result.teamB : el.result.teamA
        if (table[el3]) { table[el3].third++; table[el3].slotsPlayed++ }
      }
    }
    slot.matches.forEach((m) => {
      if (!m.result) return
      if (m.type === 'league1' || m.type === 'league2' || m.type === 'league3' || SERIES_ORDER.includes(m.type)) allLeagueResults.push(m.result)
      const mb = marginBonusForResult(m.result)
      if (mb) {
        if (table[mb.winner]) table[mb.winner].marginBonusFor += mb.bonus
        if (table[mb.loser]) table[mb.loser].marginBonusAgainst += mb.bonus
      }
    })
    const punctuality = computePunctualityBonus(slot)
    Object.entries(punctuality).forEach(([id, pts]) => { if (table[id]) table[id].punctuality += pts })
  })
  const seasonNRR = computeNRR(allLeagueResults)
  return data.teams.map((t) => {
    const r = table[t.id]
    return { team: t, ...r, nrr: seasonNRR[t.id] || 0, total: r.placement + r.marginBonusFor - r.marginBonusAgainst + r.punctuality }
  }).sort((a, b) => (b.total !== a.total ? b.total - a.total : b.nrr - a.nrr))
}

export function computeLeagueStandings(data) {
  const leagueSlots = data.slots.filter(isLeagueSlot)
  const table = computePointsTable({ ...data, slots: leagueSlots })
  // An abandoned slot is a resolved outcome too (its points are locked in) — it must count
  // toward "the league stage is complete", or a single abandoned slot would permanently
  // block that from ever being true (see computeFinalSlotAdvantageHolder, which gates on it).
  const completed = leagueSlots.filter(isSlotComplete).length
  return { table, completed, total: LEAGUE_SLOTS_TOTAL, leagueSlots }
}

export function computeChampion(data) {
  const finalSlot = data.slots.find((s) => s.slotType === 'Final')
  if (!finalSlot) return null
  const finalMatch = finalSlot.matches.find((m) => m.type === 'final')
  if (!finalMatch || !finalMatch.result) return null
  return data.teams.find((t) => t.id === finalMatch.result.winner) || null
}

// Cumulative points/NRR for every team after each completed slot, in chronological order — for the progress chart.
export function computeProgressionData(data) {
  const completed = data.slots.filter((s) => isLeagueSlot(s) && isSlotComplete(s)).sort((a, b) => (a.date || '').localeCompare(b.date || ''))
  if (completed.length < 2) return []
  return completed.map((_, i) => {
    const upToHere = { ...data, slots: completed.slice(0, i + 1) }
    const table = computePointsTable(upToHere)
    const row = { slot: `#${i + 1}`, date: completed[i].date }
    table.forEach((r) => { row[r.team.id] = r.total })
    return row
  })
}

export function computeHeadToHead(data) {
  const grid = {}
  data.teams.forEach((a) => { grid[a.id] = {}; data.teams.forEach((b) => { if (a.id !== b.id) grid[a.id][b.id] = { wins: 0, losses: 0 } }) })
  data.slots.forEach((slot) => {
    if (slot.abandonment) return // matches discarded — see computePointsTable
    slot.matches.forEach((m) => {
      if (!m.result) return
      const { teamA, teamB, winner } = m.result
      if (!winner) return // a tie is nobody's win
      const loser = winner === teamA ? teamB : teamA
      if (grid[winner] && grid[winner][loser]) grid[winner][loser].wins++
      if (grid[loser] && grid[loser][winner]) grid[loser][winner].losses++
    })
  })
  return grid
}
