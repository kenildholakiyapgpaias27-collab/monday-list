// Small server for Render: serves the page and asks Hunter for one contact.
// The key stays in Render's Environment settings and is never sent to the browser.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const KEY = process.env.HUNTER_API_KEY || '';
const HUNTER = process.env.HUNTER_BASE || 'https://api.hunter.io';
// Only the shortlisted companies can be looked up, so credits cannot be spent on anything else.
const DOMAINS = new Set(['gradial.com', 'sandstone.com', 'happyrobot.ai', 'knightfintech.com', 'elyos.ai', 'higharc.com', 'mind.io', 'petual.ai', 'hercules.app', 'rematiq.com', 'joinformal.com', 'arva.ai', 'stepsecurity.io', 'ivo.ai', 'ema.co', 'rapidcanvas.ai', 'assorthealth.com', 'reco.ai', 'clueso.io', 'greptile.com', 'aerchain.io', 'agavehealth.com']);
const FILES = { '/': ['index.html', 'text/html'], '/index.html': ['index.html', 'text/html'], '/hubspot-companies.csv': ['hubspot-companies.csv', 'text/csv'] };
const ROLES = [/chief information security|\bciso\b|chief security|head of (information )?security/i, /\bcto\b|chief technology/i,
  /(vp|vice president|head|svp)( of)? engineering/i, /founder/i, /\bceo\b|chief executive/i];
const rank = (e) => (/field/i.test(e.position || '') ? -1 : ROLES.findIndex((r) => r.test(e.position || '')));

// Contacts already found in Hunter, set in Render's Environment settings so no address is in the code.
// JSON: {"domain.com": ["First", "Last", "Title", "email", "date found"]}
let SAVED = {};
try { SAVED = JSON.parse(process.env.CONTACTS || '{}'); } catch { console.error('CONTACTS is not valid JSON.'); }

// Answers are kept while the server runs, so repeat clicks do not call Hunter again.
const found = new Map();

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

async function contact(res, domain) {
  if (!DOMAINS.has(domain)) return send(res, 400, { error: 'That company is not on the shortlist.' });
  if (Array.isArray(SAVED[domain])) {
    const [first_name, last_name, position, email, found_on] = SAVED[domain];
    return send(res, 200, { email, first_name, last_name, position, found_on });
  }
  if (!KEY) return send(res, 404, { error: 'No saved email for this company yet.' });
  if (found.has(domain)) return send(res, 200, found.get(domain));
  const r = await fetch(HUNTER + '/v2/domain-search?limit=10&domain=' + encodeURIComponent(domain), { headers: { 'X-API-KEY': KEY }, signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return send(res, 502, { error: 'Hunter: ' + String((j.errors && j.errors[0] && j.errors[0].details) || r.status).slice(0, 200) });
  const best = ((j.data && j.data.emails) || [])
    .filter((e) => e.value && rank(e) >= 0 && !(e.verification && e.verification.status === 'invalid'))
    .sort((a, b) => rank(a) - rank(b))[0];
  if (!best) return send(res, 404, { error: 'Hunter returned no decision maker in its first 10 results.' });
  const out = { email: best.value, first_name: best.first_name || '', last_name: best.last_name || '', position: best.position || '' };
  found.set(domain, out);
  send(res, 200, out);
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/health') return send(res, 200, { hunter: true });
  if (url.pathname === '/api/contact' && req.method === 'GET') {
    return contact(res, url.searchParams.get('domain') || '').catch(() => send(res, 502, { error: 'Could not reach Hunter. Try again.' }));
  }
  const f = FILES[url.pathname];
  if (req.method !== 'GET' || !f) return send(res, 404, 'Not found', 'text/plain');
  fs.readFile(path.join(__dirname, f[0]), (err, data) => (err ? send(res, 404, 'Not found', 'text/plain') : send(res, 200, data, f[1])));
}).listen(process.env.PORT || 3000);
