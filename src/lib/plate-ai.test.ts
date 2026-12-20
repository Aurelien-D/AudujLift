import { describe, expect, it } from 'vitest'
import { geminiErrorMessage, looksLikeAiKey, maskKey, parsePlateResponse, pickCandidate, readGeminiResponse } from './plate-ai'

describe('analyse d’assiette', () => {
  it('lit et borne la réponse structurée', () => {
    const r = parsePlateResponse(
      JSON.stringify({
        items: [
          { name: 'Riz blanc', query: 'Riz blanc, cuit', grams: 182.4, confidence: 'high', kcal_per_100g: 130, protein_per_100g: 2.7, carbs_per_100g: 28, fat_per_100g: 0.3 },
          { name: 'Huile', query: '', grams: 8, confidence: 'bizarre', kcal_per_100g: 9999, protein_per_100g: -1, carbs_per_100g: 0, fat_per_100g: 100 },
          { name: '', query: 'x', grams: 50, confidence: 'low', kcal_per_100g: 1, protein_per_100g: 1, carbs_per_100g: 1, fat_per_100g: 1 },
          { name: 'Rien', query: 'Rien', grams: 0, confidence: 'low', kcal_per_100g: 1, protein_per_100g: 1, carbs_per_100g: 1, fat_per_100g: 1 },
        ],
        note: ' Sauce difficile à estimer. ',
      }),
    )
    expect(r.items).toHaveLength(2)
    expect(r.items[0]).toMatchObject({ name: 'Riz blanc', query: 'Riz blanc, cuit', grams: 182, confidence: 'high' })
    expect(r.items[1]).toMatchObject({ query: 'Huile', confidence: 'medium', per100: { kcal: 950, protein: 0, fat: 100 } })
    expect(r.note).toBe('Sauce difficile à estimer.')
  })

  it('accepte une assiette vide (photo inexploitable)', () => {
    expect(parsePlateResponse('{"items":[],"note":"Pas de nourriture visible."}')).toEqual({ items: [], note: 'Pas de nourriture visible.' })
  })

  it('masque la clé', () => {
    expect(maskKey('AIzaSyAbcdefghijklmnopqrstuvwxyz0121234')).toBe('AIza…1234')
  })

  it('reconnaît une clé plausible, quel que soit son préfixe', () => {
    expect(looksLikeAiKey(' AIzaSyAbcdefghijklmnopqrstuvwxyz0121234 ')).toBe(true)
    expect(looksLikeAiKey('trop-court')).toBe(false)
    expect(looksLikeAiKey('une clé avec des espaces dedans')).toBe(false)
  })
})

describe('réponse de l’API Gemini', () => {
  const answer = (parts: object[], finishReason = 'STOP') => ({ candidates: [{ content: { parts, role: 'model' }, finishReason }] })

  it('renvoie le texte sans la réflexion du modèle', () => {
    expect(readGeminiResponse(answer([{ text: 'je réfléchis', thought: true }, { text: '{"items":' }, { text: '[]}' }]))).toBe('{"items":[]}')
  })

  it('signale une réponse bloquée, tronquée ou vide', () => {
    expect(() => readGeminiResponse({ promptFeedback: { blockReason: 'SAFETY' } })).toThrow('autre photo')
    expect(() => readGeminiResponse(answer([], 'PROHIBITED_CONTENT'))).toThrow('autre photo')
    expect(() => readGeminiResponse(answer([{ text: '{"items":[' }], 'MAX_TOKENS'))).toThrow('incomplète')
    expect(() => readGeminiResponse(answer([{ text: '  ' }]))).toThrow('vide')
    expect(() => readGeminiResponse(null)).toThrow('vide')
  })

  it('traduit les erreurs de l’API', () => {
    // Forme réellement renvoyée pour une clé invalide : HTTP 400, corps enveloppé dans un tableau
    const badKey = [{ error: { code: 400, message: 'API key not valid.', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } }]
    expect(geminiErrorMessage(400, badKey)).toContain('Clé d’API refusée')
    expect(geminiErrorMessage(429, { error: { code: 429, status: 'RESOURCE_EXHAUSTED' } })).toContain('Quota gratuit atteint')
    expect(geminiErrorMessage(400, { error: { status: 'FAILED_PRECONDITION' } })).toContain('palier gratuit')
    expect(geminiErrorMessage(400, { error: { status: 'INVALID_ARGUMENT', message: 'Invalid schema' } })).toBe('Demande refusée par l’API : Invalid schema')
    expect(geminiErrorMessage(403, null)).toContain('n’a pas accès')
    expect(geminiErrorMessage(503, null)).toContain('indisponible (503)')
  })
})

describe('choix de l’aliment Ciqual', () => {
  const ai = { kcal: 165, protein: 31, carbs: 0, fat: 3.6 }
  const jambon = { per100: { kcal: 105, protein: 20, carbs: 1, fat: 2.5 } }
  const filet = { per100: { kcal: 158, protein: 30, carbs: 0, fat: 4 } }
  it('écarte le premier résultat incohérent au profit d’un candidat cohérent', () => {
    expect(pickCandidate([jambon, filet], ai)).toBe(1)
  })
  it('garde le premier résultat quand il est cohérent', () => {
    expect(pickCandidate([filet, jambon], ai)).toBe(0)
  })
  it('repli sur l’estimation de l’IA si rien ne colle', () => {
    expect(pickCandidate([jambon], ai)).toBe(-1)
    expect(pickCandidate([], ai)).toBe(-1)
  })
})
