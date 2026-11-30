// Made-up sample matches in PandaScore's format (no real data).
export const NOW = new Date('2026-11-30T20:00:00Z');

export function match(id, { tier = 's', minutesAgo = 20, status = 'finished', winner = 1, logo = 'https://cdn.example/alp.png' } = {}) {
  const end = new Date(NOW.getTime() - minutesAgo * 60000).toISOString();
  return {
    id, status, begin_at: end, end_at: end, number_of_games: 3, forfeit: false, draw: false, winner_id: winner,
    opponents: [
      { type: 'Team', opponent: { id: 1, name: 'Alpha Esports', acronym: 'ALP', image_url: logo } },
      { type: 'Team', opponent: { id: 2, name: 'Beta <Gaming>', acronym: null, image_url: null } },
    ],
    results: [{ team_id: 1, score: 2 }, { team_id: 2, score: 1 }],
    league: { name: 'Sample League' }, serie: { full_name: 'Winter 2026' }, tournament: { name: 'Playoffs', tier },
  };
}
