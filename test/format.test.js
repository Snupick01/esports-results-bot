import { describe, expect, it } from 'vitest';
import { alertText, listText, resultBlock, winnerLogo, linkButton } from '../src/format.js';
import { findGame } from '../src/games.js';
import { match } from './fixtures.js';

describe('formatting', () => {
  it('puts the winner first in bold with the score in monospace, and escapes HTML', () => {
    const lines = resultBlock(match(1)).split('\n');
    expect(lines[0]).toBe('🏆 <b>ALP</b>   <code>2 : 1</code>   Beta &lt;Gaming&gt;');
    expect(lines[1]).toBe('<i>Sample League · Winter 2026 · Playoffs · S-tier</i>');
    expect(lines[2]).toBe('🕒 Mon 30 Nov · 20:40 · BO3');
    const away = resultBlock({ ...match(1), winner_id: 2, results: [{ team_id: 1, score: 0 }, { team_id: 2, score: 2 }] });
    expect(away.split('\n')[0]).toBe('🏆 <b>Beta &lt;Gaming&gt;</b>   <code>2 : 0</code>   ALP');
  });

  it('shows forfeits and upcoming matches clearly', () => {
    expect(resultBlock({ ...match(1), forfeit: true }).split('\n')[0]).toBe('⚠️ <b>ALP</b> advance — Beta &lt;Gaming&gt; forfeited');
    const next = resultBlock({ ...match(1), status: 'not_started', end_at: null, begin_at: null, scheduled_at: '2026-12-01T12:30:00Z' });
    expect(next.split('\n')[0]).toBe('⚔️ <b>ALP</b>  vs  <b>Beta &lt;Gaming&gt;</b>');
    expect(next.split('\n')[2]).toBe('🗓 Tue 1 Dec · 13:30 · BO3');
  });

  it('builds the alert and list messages with a header, spacing and attribution', () => {
    const text = alertText('cs2', match(1));
    expect(text.split('\n')[0]).toBe('🏁 <b>CS2 · MATCH FINISHED</b>');
    expect(text.split('\n')[1]).toBe('');
    expect(text.endsWith('<i>Source: PandaScore</i>')).toBe(true);
    const list = listText('lol', [match(1), match(2)], 'past');
    expect(list.split('\n\n')).toHaveLength(4);             // title, two match blocks, source
    expect(listText('lol', [], 'upcoming')).toContain('Nothing found right now.');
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
