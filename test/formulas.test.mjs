import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { sheet } from './google.mjs';

const fixture = (name) => JSON.parse(readFileSync(new URL(`fixtures/${name}.json`, import.meta.url), 'utf8'));
const paid = fixture('paid');
const free = fixture('free');

// The API with one plan's answers: any address starting 45. is known, 45.33.32.9 fails, and 203.0.113.0/24 is refused.
function api(plan) {
    return (request) => {
        const path = decodeURIComponent(new URL(request.url).pathname.slice(1));
        const one = (ip) => ({ ...(plan === 'paid' ? paid : free), ip: ip });
        const refused = (ip) => (ip === '45.33.32.9' ? [500, 'no answer just now'] : [400, 'not a valid IP address, AS number or domain']);
        const known = (ip) => /^(185\.65\.134\.1|45\.\d+\.\d+\.\d+)$/.test(ip) && ip !== '45.33.32.9';
        if (path === 'batch') {
            if (plan !== 'paid') {
                return { status: 402, body: { error: 'POST /batch needs a paid plan' } };
            }
            const { ips } = JSON.parse(request.payload);
            return { body: {
                results: Object.fromEntries(ips.filter(known).map((ip) => [ip, one(ip)])),
                errors: Object.fromEntries(ips.filter((ip) => !known(ip)).map((ip) => [ip, { status: refused(ip)[0], error: refused(ip)[1] }])),
            } };
        }
        if (path === 'asn/15169') {
            return { body: { asn: 15169, name: 'Google LLC', country: 'US', registry: 'arin', allocated: '2000-03-30', domain: 'google.com', cap_reached: false } };
        }
        if (path === 'domain/example.com') {
            return { body: { domain: 'example.com', is_registered: true, has_a: true, has_aaaa: true, has_mx: false, cap_reached: false } };
        }
        return known(path) ? { body: one(path) } : { status: refused(path)[0], body: { error: refused(path)[1] } };
    };
}
const with_ = (plan, more = {}) => sheet({ key: 'k', answer: api(plan), ...more });

test('one address, by the names people use or by the API\'s own', () => {
    const g = with_('paid');
    assert.deepEqual(g.ip('185.65.134.1'), [['NL']]);
    assert.deepEqual(g.ip(' 185.65.134.1 ', 'Country, ASN, as_name, company, is_vpn, vpn_provider'), [['NL', 39351, '31173 Services AB', '31173 Services Netherlands', true, 'mullvad']]);
    assert.deepEqual(g.ip('185.65.134.1', 'location.currency_code'), [[paid.location.currency_code]]);
    // A heading row names the fields, and one left blank keeps its column blank.
    assert.deepEqual(g.ip('185.65.134.1', [['country', '', 'asn', '', '']]), [['NL', '', 39351]]);
    assert.equal(g.asked.length, 1, 'one lookup for five formulas');
    assert.equal(g.asked[0].headers.Authorization, 'Bearer k');
    assert.match(g.asked[0].headers['User-Agent'], /^internetdata-google-sheets\/\d+\.\d+\.\d+$/);
});

test('a field the plan leaves out says so, and is never blank or false', () => {
    const g = with_('free');
    // The rest of a column keeps its answers where one row lacks a field, as a plan's VPN without its confidence.
    const mixed = sheet({ key: 'k', answer: (request) => ({ body: { results: Object.fromEntries(JSON.parse(request.payload).ips
        .map((ip, i) => [ip, { ip: ip, location: { country: 'NL' }, vpn: i === 0 ? { provider: 'mullvad' } : {} }])), errors: {} } }) });
    const rows = mixed.ips([['45.33.1.1'], ['45.33.1.2']], 'country, vpn.confidence');
    assert.match(rows[0][0], /^No "vpn\.confidence" in the answer/);
    assert.deepEqual(rows[1], ['NL', '']);
    for (const field of ['is_vpn', 'company', 'city', 'as_type', 'contry']) {
        assert.match(g.ip('185.65.134.1', field), new RegExp(`^#ERROR! No "${field}" in the answer: .*not one your plan includes`));
    }
    // Known, and nothing: this address runs no Tor node, so there's no confidence to give.
    assert.deepEqual(g.ip('185.65.134.1', 'is_tor, tor.confidence'), [[false, '']]);
});

test('a column of addresses is one request on a paid plan, and one each on a free key', () => {
    const column = Array.from({ length: 130 }, (_, i) => [`45.33.1.${i % 120}`]);
    column.push([''], ['45.33.32.9'], ['nonsense'], ['x'.repeat(400)], ['example.com'], ['AS15169']);
    for (const [plan, requests] of [['paid', 1], ['free', 1 + 121]]) {
        const g = with_(plan);
        const rows = g.ips(column, 'country, asn');
        assert.equal(rows.length, column.length);
        assert.ok(rows.slice(0, 130).every((row) => row.join() === 'NL,39351'));
        assert.deepEqual(rows.slice(130), [
            ['', ''], ['no answer just now', ''], ['"nonsense" is not an IP address', ''], [`"${'x'.repeat(60)}" is not an IP address`, ''],
            ['"example.com" is not an IP address', ''], ['"AS15169" is not an IP address', ''],
        ]);
        assert.equal(g.asked.length, requests, plan);
        // Asked again, only the one that failed.
        g.ips(column, 'country');
        assert.equal(g.asked.length, requests + 1, plan);
        assert.equal(g.reads.length, 2, 'the key read once for each formula');
    }
});

test('a long column goes a thousand at a time', () => {
    const g = with_('paid');
    const rows = g.ips(Array.from({ length: 2500 }, (_, i) => [`45.${i >> 8}.${i & 255}.1`]), 'country');
    assert.deepEqual([rows.length, rows.every((row) => row[0] === 'NL')], [2500, true]);
    assert.deepEqual(g.asked.map((request) => JSON.parse(request.payload).ips.length), [1000, 1000, 500]);
    assert.ok(g.cache.size <= 1000);
});

test('one mistake that every row shares is shown once', () => {
    const refusing = (status, body, headers = {}) => () => ({ status: status, body: body, headers: headers });
    const column = [['45.33.1.1'], ['45.33.1.2'], ['45.33.1.3']];
    assert.equal(with_('paid', { answer: refusing(401, { error: 'unknown key' }) }).ips(column), '#ERROR! unknown key');
    assert.match(with_('paid', { answer: refusing(429, { error: 'x' }) }).ips(column), /quota is used up/);
    assert.equal(with_('paid', { answer: refusing(429, { error: 'slow down' }, { 'Retry-After': '1' }) }).ip('45.33.1.1'), '#ERROR! slow down');
    assert.equal(with_('paid', { answer: refusing(502, '<html>') }).ip('45.33.1.1'), '#ERROR! The API answered 502');
    assert.match(with_('paid', { answer: () => { throw new Error('DNS error'); } }).ips(column), /can't be reached just now: DNS error/);
    assert.match(with_('paid', { key: undefined }).ips(column), /No API key: in Extensions > Apps Script/);
    assert.match(with_('paid', { key: undefined }).ip('45.33.1.1'), /No API key/);
});

test('a rate limit stops the column where it is, and going on needs no lookup twice', () => {
    let left = 100;
    const g = sheet({ key: 'k', answer: (request) => (left-- > 0
        ? api('free')(request) : { status: 429, headers: { 'Retry-After': '30' }, body: { error: 'retry shortly' } }) });
    const column = Array.from({ length: 400 }, (_, i) => [`45.35.${i >> 8}.${i & 255}`]);
    const rows = g.ips(column, 'country');
    assert.equal(rows.filter((row) => row[0] === 'NL').length, 99, 'the first request was the batch');
    assert.equal(g.asked.length, 1 + 100, 'and nothing after the refusals');
    assert.match(rows[399][0], /^Not looked up yet: too many lookups at once for your plan/);
    left = Infinity;
    assert.ok(g.ips(column, 'country').every((row) => row[0] === 'NL'));
    assert.equal(g.asked.length, 101 + 1 + 301);
});

test('an answer kept from one plan isn\'t taken for another\'s', () => {
    let plan = 'free';
    let key = 'one';
    const g = sheet({ key: () => key, answer: (request) => api(plan)(request) });
    let now = Date.now();
    g.context.Date = { now: () => now };
    assert.match(g.ip('185.65.134.1', 'is_vpn'), /not one your plan includes/);
    plan = 'paid';
    // Another key at once, and the same key within minutes of its new plan.
    assert.match(g.ip('185.65.134.1', 'is_vpn'), /not one your plan includes/);
    assert.equal(g.asked.length, 1);
    now += 11 * 60 * 1000;
    assert.deepEqual(g.ip('185.65.134.1', 'is_vpn'), [[true]]);
    key = 'two';
    assert.deepEqual(g.ip('185.65.134.1', 'is_vpn'), [[true]]);
    assert.equal(g.asked.length, 3);
    assert.ok([...g.cache.keys()].every((name) => !/one|two/.test(name)));
});

test('a list longer than a cell says how much of it is left out', () => {
    const prefixes = Array.from({ length: 3000 }, (_, i) => ({ prefix: `45.${i >> 8}.${i & 255}.0/24`, name: 'Example' }));
    const g = sheet({ key: 'k', answer: () => ({ body: { asn: 9009, name: 'M247', prefixes: prefixes, tags: ['a', 'b'] } }) });
    const [[text, tags]] = g.asn('AS9009', 'prefixes, tags');
    assert.ok(text.length < 50000 && / and \d+ more$/.test(text), text.slice(-40));
    assert.equal(tags, 'a, b');
});

test('Google\'s 30 seconds end with the answers there are', () => {
    const g = with_('free');
    let now = Date.now();
    g.context.Date = { now: () => (now += 4000) };
    const rows = g.ips(Array.from({ length: 600 }, (_, i) => [`45.34.${i >> 8}.${i & 255}`]), 'country');
    const done = rows.filter((row) => row[0] === 'NL').length;
    assert.ok(done >= 50 && done < 600, String(done));
    assert.match(rows[599][0], /^Not looked up yet: Google gives a formula 30 seconds\. In a minute, cut the formula/);
});

test('an AS and a domain', () => {
    const g = with_('free');
    assert.deepEqual(g.asn('AS15169'), [['Google LLC']]);
    assert.deepEqual(g.asn(15169, 'name, country, domain'), [['Google LLC', 'US', 'google.com']]);
    assert.deepEqual(g.domain('Example.com'), [[true]]);
    assert.deepEqual(g.domain('example.com', 'has_mx, has_a'), [[false, true]]);
    assert.equal(g.asked.length, 2);
    assert.match(g.asn('google'), /"google" is not an AS number like AS15169/);
    assert.match(g.ip(''), /Name an IP address/);
    assert.match(g.ip([['45.33.1.1'], ['45.33.1.2']]), /INTERNETDATA_IPS takes a column/);
    assert.match(g.ips([['45.33.1.1', '45.33.1.2'], ['45.33.1.3', '']]), /Name one column of addresses/);
    assert.match(g.ip('example.com'), /"example\.com" is not an IP address/);
    assert.match(g.ip('1.2.3'), /is not an IP address/);
    assert.deepEqual(g.ips('45.33.1.1'), [['NL']]);
    assert.deepEqual(g.ips([['']], 'country, asn'), [['', '']]);
});

test('nothing of the script asks Google for permission', () => {
    const code = readFileSync(new URL('../Code.gs', import.meta.url), 'utf8');
    const services = new Set(code.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '').match(/\b[A-Z][A-Za-z]+(?:App|Service)\b/g));
    // Those a formula may call without asking: developers.google.com/apps-script/guides/sheets/functions.
    assert.deepEqual([...services].sort(), ['CacheService', 'PropertiesService', 'UrlFetchApp']);
});
