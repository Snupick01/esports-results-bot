// Games the bot can follow. `slug` is PandaScore's URL prefix (e.g. /csgo/matches/past).
export const GAMES = {
  cs2:      { name: 'CS2',               slug: 'csgo',          aliases: ['cs', 'csgo', 'counterstrike'], link: ['HLTV results', 'https://www.hltv.org/results'] },
  dota2:    { name: 'Dota 2',            slug: 'dota2',         aliases: ['dota'],                        link: ['Liquipedia', 'https://liquipedia.net/dota2/Liquipedia:Matches'] },
  lol:      { name: 'League of Legends', slug: 'lol',           aliases: ['league', 'leagueoflegends'],   link: ['Liquipedia', 'https://liquipedia.net/leagueoflegends/Liquipedia:Matches'] },
  valorant: { name: 'Valorant',          slug: 'valorant',      aliases: ['val', 'valo'],                 link: ['Liquipedia', 'https://liquipedia.net/valorant/Liquipedia:Matches'] },
  ow:       { name: 'Overwatch 2',       slug: 'ow',            aliases: ['overwatch'] },
  r6:       { name: 'Rainbow Six Siege', slug: 'r6siege',       aliases: ['r6siege', 'rainbow', 'siege'] },
  rl:       { name: 'Rocket League',     slug: 'rl',            aliases: ['rocket', 'rocketleague'] },
  cod:      { name: 'Call of Duty',      slug: 'codmw',         aliases: ['callofduty', 'codmw'] },
  pubg:     { name: 'PUBG',              slug: 'pubg',          aliases: [] },
  fc:       { name: 'EA Sports FC',      slug: 'fifa',          aliases: ['fifa', 'easportsfc'] },
  sc2:      { name: 'StarCraft II',      slug: 'starcraft-2',   aliases: ['starcraft', 'starcraft2'] },
  mlbb:     { name: 'Mobile Legends',    slug: 'mlbb',          aliases: ['mobilelegends', 'ml'] },
  wildrift: { name: 'LoL: Wild Rift',    slug: 'lol-wild-rift', aliases: ['wr'] },
  kog:      { name: 'Honor of Kings',    slug: 'kog',           aliases: ['hok', 'honorofkings', 'kingofglory'] },
};

export const DEFAULT_GAMES = ['cs2', 'dota2', 'lol', 'valorant'];

// Find a game from what the user typed: key, alias or name ("cs", "League of Legends", "r6"...).
export function findGame(text) {
  const t = String(text || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!t) return null;
  for (const [key, g] of Object.entries(GAMES)) {
    if (t === key || g.aliases.includes(t) || g.name.toLowerCase().replace(/[^a-z0-9]/g, '') === t) return key;
  }
  return null;
}
