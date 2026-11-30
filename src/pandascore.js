import { GAMES } from './games.js';

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.status = status;
  }
}

// Latest finished ('past') or next ('upcoming') matches of one game.
export async function fetchMatches(env, gameKey, kind = 'past', perPage = 10) {
  if (!env.PANDASCORE_TOKEN) throw new ApiError('PANDASCORE_TOKEN is not set');
  const url = new URL(`https://api.pandascore.co/${GAMES[gameKey].slug}/matches/${kind}`);
  url.searchParams.set('per_page', String(perPage));
  url.searchParams.set('sort', kind === 'past' ? '-end_at' : 'begin_at');
  // Only real results: cancelled matches have no end time and would crowd the newest-first list.
  if (kind === 'past') url.searchParams.set('filter[status]', 'finished');
  let res;
  try {
    res = await fetch(url, {
      headers: { Authorization: `Bearer ${env.PANDASCORE_TOKEN}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),   // a slow answer must not hold up the minute's run
    });
  } catch (err) {
    throw new ApiError(`PandaScore unreachable: ${err.message}`);
  }
  if (!res.ok) throw new ApiError(`PandaScore answered ${res.status}`, res.status);
  return res.json();
}
