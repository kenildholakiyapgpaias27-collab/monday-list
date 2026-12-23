// Small server for Render: serves the page and asks Hunter for one contact.
// The key stays in Render's Environment settings and is never sent to the browser.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const KEY = process.env.HUNTER_API_KEY || '';
const PASS = process.env.APP_PASSCODE || '';
const HUNTER = process.env.HUNTER_BASE || 'https://api.hunter.io';
// Only the shortlisted companies can be looked up, so credits cannot be spent on anything else.
const DOMAINS = new Set(['gradial.com', 'sandstone.com', 'happyrobot.ai', 'knightfintech.com', 'elyos.ai', 'higharc.com', 'mind.io']);
const FILES = { '/': ['index.html', 'text/html'], '/index.html': ['index.html', 'text/html'], '/hubspot-companies.csv': ['hubspot-companies.csv', 'text/csv'] };
const ROLES = [/chief information security|\bciso\b|chief security|head of (information )?security/i, /\bcto\b|chief technology/i,
  /(vp|vice president|head|svp)( of)? engineering/i, /founder/i, /\bceo\b|chief executive/i];
const rank = (e) => (/field/i.test(e.position || '') ? -1 : ROLES.findIndex((r) => r.test(e.position || '')));

let wrong = [];
const same = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(a).digest(), crypto.createHash('sha256').update(b).digest());

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

async function contact(req, res, domain) {
  if (!KEY || PASS.length < 8) return send(res, 503, { error: 'Set HUNTER_API_KEY and an APP_PASSCODE of 8 or more characters in Render.' });
  wrong = wrong.filter((t) => Date.now() - t < 15 * 60 * 1000);
  if (wrong.length >= 10) return send(res, 429, { error: 'Too many wrong passcodes. Try again in 15 minutes.' });
  if (!same(String(req.headers['x-passcode'] || ''), PASS)) { wrong.push(Date.now()); return send(res, 401, { error: 'Wrong passcode.' }); }
  if (!DOMAINS.has(domain)) return send(res, 400, { error: 'That company is not on the shortlist.' });
  const r = await fetch(HUNTER + '/v2/domain-search?limit=10&domain=' + encodeURIComponent(domain), { headers: { 'X-API-KEY': KEY }, signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return send(res, 502, { error: 'Hunter: ' + String((j.errors && j.errors[0] && j.errors[0].details) || r.status).slice(0, 200) });
  const best = ((j.data && j.data.emails) || [])
    .filter((e) => e.value && rank(e) >= 0 && !(e.verification && e.verification.status === 'invalid'))
    .sort((a, b) => rank(a) - rank(b))[0];
  if (!best) return send(res, 404, { error: 'Hunter returned no decision maker in its first 10 results.' });
  send(res, 200, { email: best.value, first_name: best.first_name || '', last_name: best.last_name || '', position: best.position || '' });
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/health') return send(res, 200, { hunter: true });
  if (url.pathname === '/api/contact' && req.method === 'GET') {
    return contact(req, res, url.searchParams.get('domain') || '').catch(() => send(res, 502, { error: 'Could not reach Hunter. Try again.' }));
  }
  const f = FILES[url.pathname];
  if (req.method !== 'GET' || !f) return send(res, 404, 'Not found', 'text/plain');
  fs.readFile(path.join(__dirname, f[0]), (err, data) => (err ? send(res, 404, 'Not found', 'text/plain') : send(res, 200, data, f[1])));
}).listen(process.env.PORT || 3000);
