import { describe, expect, it } from 'vitest'
import { bodyPrompt, parseBodyResponse } from './body-ai'

const answer = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    usable: true,
    body_fat_low: 14,
    body_fat_high: 17,
    summary: ' Physique athlétique. ',
    areas: [
      { area: 'Épaules', score: 4, comment: 'Larges' },
      { area: 'Mollets', score: 9, comment: '' },
      { area: 'Oreilles', score: 3, comment: 'hors liste' },
    ],
    strengths: ['Épaules', '', 'Dos'],
    improvements: ['Mollets'],
    posture: 'Rien de notable',
    advice: ['Plus de volume pour les jambes'],
    progress: '',
    note: '',
    ...over,
  })

describe('parseBodyResponse', () => {
  it('nettoie les textes, borne les notes et écarte les zones inconnues', () => {
    const r = parseBodyResponse(answer())
    expect(r.usable).toBe(true)
    expect(r.summary).toBe('Physique athlétique.')
    expect(r.areas.map((a) => a.area)).toEqual(['Épaules', 'Mollets'])
    expect(r.areas[1].score).toBe(5)
    expect(r.strengths).toEqual(['Épaules', 'Dos'])
  })

  it('remet la fourchette de masse grasse dans le bon sens et dans des bornes plausibles', () => {
    const r = parseBodyResponse(answer({ body_fat_low: 22, body_fat_high: 1 }))
    expect([r.bodyFatLow, r.bodyFatHigh]).toEqual([3, 22])
  })

  it('est inexploitable si aucune zone n’est visible', () => {
    expect(parseBodyResponse(answer({ areas: [{ area: 'Dos', score: 0, comment: '' }] })).usable).toBe(false)
    expect(parseBodyResponse(answer({ usable: false })).usable).toBe(false)
  })
})

describe('bodyPrompt', () => {
  it('décrit le profil et rappelle l’analyse précédente', () => {
    const p = bodyPrompt({
      sex: 'male',
      age: 31,
      heightCm: 180,
      weight: 82.5,
      goal: 'bulk',
      physiqueGoal: '  Henry Cavill\n dans Man of Steel ',
      previous: { date: '2026-10-01', bodyFatLow: 16, bodyFatHigh: 19, weight: 81, summary: 'Début de prise de masse.', areas: [{ area: 'Dos', score: 3, comment: '' }] },
    })
    expect(p).toContain('Homme, 31 ans, 180 cm, 82,5 kg, objectif : prendre du muscle.')
    expect(p).toContain('Physique que je vise : Henry Cavill dans Man of Steel.')
    expect(p).toContain('16–19 %, 81 kg')
    expect(p).toContain('Dos 3/5')
  })
  it('une zone non visible la dernière fois n’est pas présentée comme une note de 0', () => {
    const areas = [
      { area: 'Dos', score: 0, comment: '' },
      { area: 'Bras', score: 3, comment: '' },
    ]
    const p = bodyPrompt({ sex: 'male', previous: { date: '2026-10-01', bodyFatLow: 16, bodyFatHigh: 19, summary: 'Ok.', areas } })
    expect(p).toContain('Bras 3/5')
    expect(p).not.toContain('0/5')
  })
})
