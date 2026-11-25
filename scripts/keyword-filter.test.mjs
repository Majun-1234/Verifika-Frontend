import test from 'node:test'
import assert from 'node:assert/strict'
import { looksSuspicious } from '../src/lib/keywordFilter.js'

// Synthetic fixtures, not copied publications or claims of factual accuracy.
export const economicFixture =
  'El convenio colectivo incluye bonos de $13,5 millones e ingresos mínimos de $1,3 millones.'

test('admite convenio, bonos e ingresos sin lenguaje sensacionalista', () => {
  for (const sensitivity of ['low', 'medium', 'high'])
    assert.equal(looksSuspicious(economicFixture, sensitivity), true)
})

test('admite afirmaciones factuales, estadísticas y noticias con señales combinadas', () => {
  for (const text of [
    'La Tierra tarda aproximadamente 365 días en completar una órbita alrededor del Sol.',
    'El desempleo cayó al 8,2% durante el último trimestre.',
    'El censo registra 250000 habitantes en la región.',
    'El Congreso aprobó la nueva ley de transporte.',
    'El ministerio anunció la apertura del nuevo hospital.',
    'Bonos del nuevo convenio colectivo: $13,5 millones para trabajadores.',
  ])
    assert.equal(looksSuspicious(text), true, text)
})

test('conserva descartes de conversación, números aislados, preguntas y opiniones', () => {
  for (const text of [
    '',
    'Hola',
    'Qué lindo día para salir a caminar con amigos.',
    '123456789 123456789 123456789',
    'Tengo 2 entradas para mañana, escríbeme por mensaje.',
    '¿El convenio colectivo incluye bonos de $13,5 millones?',
    'Ojalá el convenio colectivo incluya bonos de $13,5 millones.',
    'Creo que los salarios deberían ser de $13,5 millones.',
    'Mira este enlace https://example.test/convenio-colectivo/bonos/$13500000',
  ])
    assert.equal(looksSuspicious(text), false, text)
})

test('conserva señales originales y sensibilidad baja más restrictiva', () => {
  assert.equal(
    looksSuspicious('Urgente: revisa esta afirmación sintética.'),
    true
  )
  assert.equal(
    looksSuspicious('Urgente: revisa esta afirmación sintética.', 'low'),
    false
  )
  assert.equal(
    looksSuspicious('URGENTE: noticia impactante para compartir.', 'low'),
    true
  )
  assert.equal(
    looksSuspicious('El Congreso aprobó la nueva ley de transporte.', 'low'),
    false
  )
})
