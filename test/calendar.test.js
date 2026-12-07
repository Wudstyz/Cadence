import test from 'node:test';
import assert from 'node:assert/strict';
import { hoursFor, planFor, activePlan, validateCalendar } from '../src/calendar.js';
import { DEFAULT_CALENDAR } from '../src/db.js';

const S = { openLeadMin: 30, closeLagMin: 10 };
const d = (s) => new Date(`${s}T12:00:00`);

test('semaine type : fermé le lundi, nocturne le jeudi', () => {
  assert.equal(hoursFor(d('2026-12-07'), DEFAULT_CALENDAR), null); // lundi
  assert.deepEqual(hoursFor(d('2026-12-08'), DEFAULT_CALENDAR).open, '10:00');
  const jeu = hoursFor(d('2026-12-10'), DEFAULT_CALENDAR);
  assert.equal(jeu.close, '21:00'); assert.equal(jeu.label, 'Nocturne');
});

test('les exceptions datées l\'emportent, la dernière gagne', () => {
  const cal = { weekly: DEFAULT_CALENDAR.weekly, exceptions: [
    { date: '2026-12-25', closed: true, label: 'Noël' },
    { from: '2026-12-28', to: '2026-12-30', open: '09:00', close: '19:00', label: 'Vacances' },
    { date: '2026-12-29', open: '09:00', close: '22:00', label: 'Nocturne spéciale' },
    { date: '2026-12-07', open: '10:00', close: '18:00', label: 'Lundi ouvert' }] };
  assert.equal(hoursFor(d('2026-12-25'), cal).closed, true);
  assert.equal(hoursFor(d('2026-12-28'), cal).close, '19:00');
  assert.equal(hoursFor(d('2026-12-29'), cal).close, '22:00');
  assert.equal(hoursFor(d('2026-12-30'), cal).close, '19:00');
  assert.equal(hoursFor(d('2026-12-07'), cal).label, 'Lundi ouvert'); // un lundi fermé peut ouvrir ce jour-là
  assert.equal(planFor(d('2026-12-25'), cal, S), null);
});

test('plan : allumage avant l\'ouverture, extinction après la fermeture', () => {
  const p = planFor(d('2026-12-08'), DEFAULT_CALENDAR, S);
  assert.equal(p.openAt.getHours() * 60 + p.openAt.getMinutes(), 9 * 60 + 30);
  assert.equal(p.closeAt.getHours() * 60 + p.closeAt.getMinutes(), 18 * 60 + 10);
});

test('fermeture après minuit (26:00) : le plan d\'hier reste actif', () => {
  const cal = { weekly: { fri: { open: '20:00', close: '26:00' } }, exceptions: [] };
  const nuit = new Date('2026-12-12T01:00:00'); // samedi 1 h : encore la soirée de vendredi
  assert.equal(activePlan(nuit, cal, S)?.day, '2026-12-11');
  assert.equal(activePlan(new Date('2026-12-12T02:30:00'), cal, S), null);
});

test('validation : fermeture avant ouverture refusée', () => {
  assert.throws(() => validateCalendar({ weekly: { mon: { open: '18:00', close: '10:00' } }, exceptions: [] }));
  assert.throws(() => validateCalendar({ weekly: {}, exceptions: [{ date: 'demain', closed: true }] }));
});
