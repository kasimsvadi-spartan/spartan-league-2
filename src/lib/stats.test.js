import { describe, expect, it } from 'vitest'
import { buildPlayerIndex, stageOf } from './stats'

const teams = [{ id: 'm', name: 'Maniacs', players: [] }]
const row = (extra) => ({ name: 'Pakshal', team_name: 'MANIACS (SL2)', ...extra })
const batch = (label, { runs, balls, wkts, conceded, dism, mvp }, stage) => ({
  label, stage,
  batting: [row({ total_runs: runs, innings: 2, not_out: 0, ball_faced: balls })],
  bowling: [row({ total_wickets: wkts, runs_conceded: conceded, balls: 12 })],
  fielding: [row({ total_dismissal: dism })],
  mvp: [row({ total: mvp })],
})

const league = batch('slot 1 - 1st oct', { runs: 10, balls: 10, wkts: 1, conceded: 10, dism: 1, mvp: 2 })
const semi = batch('semi final - 21st dec', { runs: 50, balls: 20, wkts: 2, conceded: 30, dism: 4, mvp: 5 })
const final = batch('final - 28th dec', { runs: 30, balls: 15, wkts: 6, conceded: 25, dism: 1, mvp: 9 })

describe('knockout ruling for players in both the Semi-Final and the Final', () => {
  it('counts only the better of the two, category by category, on top of the league', () => {
    const [p] = buildPlayerIndex({ teams, statsImports: [league, semi, final] })
    expect(p.batting.total_runs).toBe(60) // semi's 50, not 50 + 30
    expect(p.bowling.total_wickets).toBe(7) // final's 6
    expect(p.fielding.total_dismissal).toBe(5) // semi's 4
    expect(p.mvp.total).toBe(11) // final's 9
    expect(p.batting.slots).toBe(2)
    expect(p.batting.strike_rate).toBeCloseTo((60 / 30) * 100)
  })

  it('leaves a single knockout slot alone', () => {
    expect(buildPlayerIndex({ teams, statsImports: [league, semi] })[0].batting.total_runs).toBe(60)
    expect(buildPlayerIndex({ teams, statsImports: [league, final] })[0].batting.total_runs).toBe(40)
  })

  it('still adds everything up when actual totals are asked for', () => {
    expect(buildPlayerIndex({ teams, statsImports: [league, semi, final] }, { allSlots: true })[0].batting.total_runs).toBe(90)
  })

  it('takes the stage picked at import over the label', () => {
    expect(stageOf({ label: 'slot 23', stage: 'final' })).toBe('final')
    expect(stageOf({ label: 'Semi Final' })).toBe('semi')
    expect(stageOf({ label: 'Grand Final' })).toBe('final')
    expect(stageOf({ label: 'slot 4 - 12th oct' })).toBe('league')
  })
})

describe('one player under two CricHeroes names', () => {
  it('adds the fuller name to the same Blue Falcon player', () => {
    const mvp = (name, total) => ({ label: 'x', mvp: [{ name, team_name: 'BLUE FALCON (SL2)', total }] })
    const players = buildPlayerIndex({ teams: [], statsImports: [mvp('Ehsan', 70), mvp('Ehsan Ansari', 10)] })
    expect(players).toHaveLength(1)
    expect(players[0].name).toBe('Ehsan')
    expect(players[0].mvp.total).toBe(80)
  })
})
