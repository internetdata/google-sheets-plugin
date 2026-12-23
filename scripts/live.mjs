// A few formulas against the real API, with curl for Google's UrlFetchApp: INTERNETDATA_API_KEY=... node scripts/live.mjs
import { execFileSync } from 'node:child_process';

import { sheet } from '../test/google.mjs';

const answer = (request) => {
    // On stdin, so the key is on no command line.
    const config = [
        `url = "${request.url}"`, 'silent', 'show-error', 'max-time = 20', 'write-out = "\\n%{http_code}"',
        ...Object.entries(request.headers).map(([name, value]) => `header = "${name}: ${value}"`),
        ...(request.payload === undefined ? [] : ['header = "Content-Type: application/json"', `data = ${JSON.stringify(request.payload)}`]),
    ].join('\n');
    const lines = execFileSync('curl', ['--config', '-'], { input: config, encoding: 'utf8', maxBuffer: 64 << 20 }).split('\n');
    const status = Number(lines.pop());
    return { status: status, body: lines.join('\n') };
};
const g = sheet({ key: process.env.INTERNETDATA_API_KEY, answer: answer });
const show = (formula, cells) => console.log(`${formula}\n    ${JSON.stringify(cells)}`);
show('=INTERNETDATA_IP("185.65.134.1", "country, asn, as_name, is_tor")', g.ip('185.65.134.1', 'country, asn, as_name, is_tor'));
show('=INTERNETDATA_IP("185.65.134.1", "is_vpn, company")', g.ip('185.65.134.1', 'is_vpn, company'));
show('=INTERNETDATA_IPS(A2:A5, "country, as_name")', g.ips([['8.8.8.8'], ['171.25.193.25'], [''], ['nonsense']], 'country, as_name'));
show('=INTERNETDATA_ASN("AS9009")', g.asn('AS9009'));
show('=INTERNETDATA_DOMAIN("github.com", "is_registered, has_mx")', g.domain('github.com', 'is_registered, has_mx'));
console.log(`${g.asked.length} requests`);
