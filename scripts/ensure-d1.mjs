// Used by the deploy workflow: find the D1 database "esports_bot" (create it the first time)
// and write its id into wrangler.toml, so nobody has to copy ids by hand.
import { readFileSync, writeFileSync } from 'node:fs';

const NAME = 'esports_bot';
const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account } = process.env;
if (!token || !account) throw new Error('CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are required');

const api = `https://api.cloudflare.com/client/v4/accounts/${account}/d1/database`;
const headers = { Authorization: `Bearer ${token}`, 'content-type': 'application/json' };

async function call(url, init = {}) {
  const res = await fetch(url, { headers, ...init });
  const body = await res.json();
  if (!body.success) throw new Error(`Cloudflare API: ${JSON.stringify(body.errors)}`);
  return body.result;
}

let db = (await call(`${api}?name=${NAME}`)).find((d) => d.name === NAME);
if (!db) {
  db = await call(api, { method: 'POST', body: JSON.stringify({ name: NAME }) });
  console.log(`Created D1 database ${NAME}`);
}
const config = readFileSync('wrangler.toml', 'utf8').replace(
  /database_id = "[^"]*"/, `database_id = "${db.uuid}"`,
);
writeFileSync('wrangler.toml', config);
console.log(`Using D1 database ${NAME}`);
