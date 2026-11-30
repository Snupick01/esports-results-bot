import { describe, expect, it } from 'vitest';
import { alertText, listText, resultLine, winnerLogo, linkButton } from '../src/format.js';
import { findGame } from '../src/games.js';
import { match } from './fixtures.js';

describe('formatting', () => {
  it('shows the score, bolds the winner and escapes HTML', () => {
    const line = resultLine(match(1));
    expect(line).toMatch(/^✅ <b>ALP<\/b> 2 : 1 Beta &lt;Gaming&gt; — /);
    expect(line).toContain('Sample League · Winter 2026 · Playoffs · BO3 · 30 Nov 20:40');
  });

  it('marks forfeits and upcoming matches', () => {
    expect(resultLine({ ...match(1), forfeit: true })).toMatch(/^⚠️ ALP vs Beta &lt;Gaming&gt; \(forfeit\)/);
    expect(resultLine({ ...match(1), status: 'not_started', begin_at: null, scheduled_at: '2026-12-01T12:30:00Z' }))
      .toMatch(/^🕒 ALP vs .* 01 Dec 13:30$/);
  });

  it('builds the alert and list messages with attribution', () => {
    const text = alertText('cs2', match(1));
    expect(text.split('\n')[0]).toBe('🏁 <b>CS2</b> — match finished');
    expect(text.endsWith('<i>Source: PandaScore</i>')).toBe(true);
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
