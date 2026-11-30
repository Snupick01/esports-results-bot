import { describe, expect, it } from 'vitest';
import { alertText, listText, matchLine, winnerLogo, linkButton } from '../src/format.js';
import { findGame } from '../src/games.js';
import { match } from './fixtures.js';

describe('formatting', () => {
  it('writes the winner first in bold, full team names, score in monospace, and escapes HTML', () => {
    expect(matchLine(match(1))).toBe('<b>Alpha Esports</b>  <code>2 : 1</code>  Beta &lt;Gaming&gt;');
    const away = { ...match(1), winner_id: 2, results: [{ team_id: 1, score: 0 }, { team_id: 2, score: 2 }] };
    expect(matchLine(away)).toBe('<b>Beta &lt;Gaming&gt;</b>  <code>2 : 0</code>  Alpha Esports');
    expect(matchLine({ ...match(1), forfeit: true })).toBe('<b>Alpha Esports</b>  <i>win by forfeit vs</i>  Beta &lt;Gaming&gt;');
    expect(matchLine({ ...match(1), status: 'not_started' })).toBe('Alpha Esports  <i>vs</i>  Beta &lt;Gaming&gt;');
  });

  it('groups a list by event, then by day, with times for upcoming matches', () => {
    const at = (iso) => ({ ...match(1), status: 'not_started', end_at: null, begin_at: iso });
    const other = { ...at('2026-12-01T09:00:00Z'), league: { name: 'Other Cup' }, serie: null, tournament: { name: 'Groups', tier: 's' } };
    const text = listText('cs2', [at('2026-12-01T06:00:00Z'), at('2026-12-01T08:30:00Z'), at('2026-12-02T06:00:00Z'), other], 'upcoming');
    expect(text).toBe([
      '🎮 <b>CS2 — UPCOMING</b>',
      '',
      '🏆 <b>Sample League Winter 2026</b>',
      '<i>Playoffs · BO3 · S-tier</i>',
      '',
      '📅 <b>Tue 1 Dec</b>',
      '<code>07:00</code>  Alpha Esports  <i>vs</i>  Beta &lt;Gaming&gt;',
      '<code>09:30</code>  Alpha Esports  <i>vs</i>  Beta &lt;Gaming&gt;',
      '',
      '📅 <b>Wed 2 Dec</b>',
      '<code>07:00</code>  Alpha Esports  <i>vs</i>  Beta &lt;Gaming&gt;',
      '',
      '🏆 <b>Other Cup</b>',
      '<i>Groups · BO3 · S-tier</i>',
      '',
      '📅 <b>Tue 1 Dec</b>',
      '<code>10:00</code>  Alpha Esports  <i>vs</i>  Beta &lt;Gaming&gt;',
      '',
      '<i>Times in CET · Source: PandaScore</i>',
    ].join('\n'));
  });

  it("shows times in the chat's own time zone", () => {
    const next = { ...match(1), status: 'not_started', end_at: null, begin_at: '2026-12-01T18:00:00Z' };
    expect(listText('cs2', [next], 'upcoming', 'America/New_York')).toContain('<code>13:00</code>');
    expect(listText('cs2', [next], 'upcoming', 'America/New_York')).toContain('<i>Times in EST · Source: PandaScore</i>');
    expect(listText('cs2', [next], 'upcoming', 'Asia/Tokyo')).toContain('📅 <b>Wed 2 Dec</b>\n<code>03:00</code>');
    expect(alertText('cs2', match(1), 'Europe/London')).toContain('🕒 Mon 30 Nov · 19:40 GMT');
  });

  it('puts BO next to each match when a group mixes formats', () => {
    const text = listText('dota2', [match(1), { ...match(2), number_of_games: 5 }], 'past');
    expect(text).toContain('<i>Playoffs · S-tier</i>');
    expect(text).toContain('<code>2 : 1</code>  Beta &lt;Gaming&gt;  <i>BO5</i>');
  });

  it('builds the alert with a header, the result, then the event and time', () => {
    expect(alertText('cs2', match(1))).toBe([
      '🏁 <b>CS2 · MATCH FINISHED</b>',
      '',
      '🏆 <b>Alpha Esports</b>  <code>2 : 1</code>  Beta &lt;Gaming&gt;',
      '',
      '<b>Sample League Winter 2026</b>',
      '<i>Playoffs · BO3 · S-tier</i>',
      '🕒 Mon 30 Nov · 20:40 CET',
      '',
      '<i>Source: PandaScore</i>',
    ].join('\n'));
    expect(listText('lol', [], 'upcoming')).toContain('No top-tier matches among the next 100 scheduled.');
  });

  it("uses the winner's logo and the game's link button", () => {
    expect(winnerLogo(match(1))).toBe('https://cdn.example/alp.png');
    expect(winnerLogo(match(1, { winner: 2 }))).toBeNull();
    expect(linkButton('cs2').inline_keyboard[0][0].url).toBe('https://www.hltv.org/results');
    expect(linkButton('pubg')).toBeUndefined();
  });

  it('understands what people type for game names', () => {
    expect(findGame('cs')).toBe('cs2');
    expect(findGame('League of Legends')).toBe('lol');
    expect(findGame('R6')).toBe('r6');
    expect(findGame('chess')).toBeNull();
  });
});
