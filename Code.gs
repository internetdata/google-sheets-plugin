/**
 * InternetData for Google Sheets: formulas that look up an IP address, an AS or a domain.
 *
 *   =INTERNETDATA_IP("8.8.8.8", "country")
 *   =INTERNETDATA_IPS(A2:A500, "country, asn, as_name, is_tor")
 *   =INTERNETDATA_ASN("AS15169")
 *   =INTERNETDATA_DOMAIN("example.com", "is_registered")
 *
 * Your API key goes in this project's settings, not in the code: Project Settings (the gear on the left) > Script
 * Properties > Add script property, named INTERNETDATA_API_KEY. A free one, with no card, is at
 * https://app.internetdata.io.
 *
 * It asks for no permission and reads nothing from your sheet but what a formula names.
 * https://github.com/internetdata/google-sheets-plugin
 */

const INTERNETDATA_VERSION = '1.0.0';
const INTERNETDATA_API = 'https://api.internetdata.io';

// The longest Google keeps anything for a script: six hours.
const INTERNETDATA_KEPT_SECONDS = 21600;
// The most the API takes in one batch, and how many single lookups go out together where a plan has no batches.
const INTERNETDATA_BATCH = 1000;
const INTERNETDATA_TOGETHER = 50;
// Google stops a formula after 30 seconds, and this leaves it time to answer with what it has.
const INTERNETDATA_MS = 22000;
// A kept answer older than this is asked for again where it lacks a field, since a plan can have changed meanwhile.
const INTERNETDATA_FRESH_MS = 600000;
// The most a cell holds is 50,000 letters.
const INTERNETDATA_CELL = 45000;

// Shorter names for the fields people ask for most. Any other is the API's own, as location.timezone.
const INTERNETDATA_FIELDS = {
    country: 'location.country',
    country_name: 'location.country_name',
    continent: 'location.continent',
    city: 'location.city',
    timezone: 'location.timezone',
    asn: 'asn.asn',
    as_name: 'asn.name',
    as_domain: 'asn.domain',
    as_type: 'asn.type',
    company: 'company.name',
    company_domain: 'company.domain',
    company_type: 'company.type',
    vpn_provider: 'vpn.provider',
};

/**
 * What InternetData knows of an IP address: one field, or a row of them.
 *
 * @param {"8.8.8.8"} ip The address.
 * @param {"country, as_name"} fields What to answer, separated by commas: country, city, asn, as_name, company, is_vpn,
 *     is_tor, or any other field of the API. The country, if you leave it out.
 * @return The field, or a cell for each.
 * @customfunction
 */
function INTERNETDATA_IP(ip, fields) {
    const asked = internetdataFields_(fields, 'country');
    const answer = internetdataLookUp_([internetdataText_(ip, 'an IP address')], asked)[0];
    return [internetdataRow_(answer, asked)];
}

/**
 * What InternetData knows of a whole column of IP addresses, in one formula: a row for each.
 *
 * @param {A2:A500} ips The addresses. A blank cell gets a blank row.
 * @param {"country, as_name"} fields What to answer, separated by commas, as in INTERNETDATA_IP.
 * @return A row for each address, and a column for each field.
 * @customfunction
 */
function INTERNETDATA_IPS(ips, fields) {
    const asked = internetdataFields_(fields, 'country');
    if (Array.isArray(ips) && ips.some((row) => row.length > 1)) {
        throw new Error('Name one column of addresses, such as A2:A500');
    }
    const cells = internetdataCells_(ips);
    const wanted = cells.filter((cell, i) => cell !== '' && cells.indexOf(cell) === i);
    const answers = internetdataLookUp_(wanted, asked);
    const rows = answers.map((answer) => {
        try {
            return internetdataRow_(answer, asked);
        } catch (err) {
            return err;
        }
    });
    // Every one failing the same way, a wrong key say, is one mistake to show and not five hundred.
    if (rows.length > 1 && rows.every((row) => internetdataIsError_(row) && row.message === rows[0].message)) {
        throw rows[0];
    }
    return cells.map((cell) => {
        const row = cell === '' ? asked.map(() => '') : rows[wanted.indexOf(cell)];
        // The rest of the column keeps its answers, and this row says what is wrong.
        return internetdataIsError_(row) ? asked.map((field, i) => (i === 0 ? row.message : '')) : row;
    });
}

/**
 * What InternetData knows of an AS: its name, or the fields you ask for.
 *
 * @param {"AS15169"} asn The AS number, with or without AS in front.
 * @param {"name, country, domain"} fields What to answer, separated by commas: name, country, registry, allocated,
 *     domain, or any other field of the API. The name, if you leave it out.
 * @return The field, or a cell for each.
 * @customfunction
 */
function INTERNETDATA_ASN(asn, fields) {
    const number = internetdataText_(asn, 'an AS number').replace(/^as/i, '');
    if (!/^\d+$/.test(number)) {
        throw new Error('"' + asn + '" is not an AS number like AS15169');
    }
    const asked = internetdataFields_(fields, 'name', {});
    return [internetdataRow_(internetdataOne_('asn/' + number, asked), asked)];
}

/**
 * What InternetData knows of a domain: whether it's registered, or the fields you ask for.
 *
 * @param {"example.com"} domain The domain.
 * @param {"is_registered, has_mx"} fields What to answer, separated by commas: is_registered, has_a, has_mx, or any
 *     other field of the API. Whether it's registered, if you leave it out.
 * @return The field, or a cell for each.
 * @customfunction
 */
function INTERNETDATA_DOMAIN(domain, fields) {
    const name = internetdataText_(domain, 'a domain').toLowerCase();
    const asked = internetdataFields_(fields, 'is_registered', {});
    return [internetdataRow_(internetdataOne_('domain/' + encodeURIComponent(name), asked), asked)];
}

// ---- Fields. A function whose name ends in _ is this file's own, and Sheets offers it to no one.

/** The fields asked for, as text with commas between or as the cells of a heading row, where a blank one is a gap. */
function internetdataFields_(fields, otherwise, names) {
    const known = names || INTERNETDATA_FIELDS;
    let written = internetdataCells_(fields);
    if (!Array.isArray(fields)) {
        written = written[0].split(',').map((field) => field.trim()).filter((field) => field !== '');
    }
    while (written.length > 0 && written[written.length - 1] === '') {
        written.pop();
    }
    return (written.length > 0 ? written : [otherwise]).map((field) => {
        const name = field.toLowerCase();
        return { name: name, path: name === '' ? [] : (known[name] || name).split('.') };
    });
}

function internetdataRow_(answer, fields) {
    if (internetdataIsError_(answer)) {
        throw answer;
    }
    return fields.map((field) => {
        const value = internetdataValue_(answer, field);
        if (value === undefined) {
            // Never blank, which would read as "no": https://internetdata.io/pricing says what each plan answers.
            throw new Error('No "' + field.name + '" in the answer: it is not a field of the API, or not one your plan '
                + 'includes');
        }
        return internetdataCell_(value);
    });
}

/** A field's value, and undefined where the answer has no such field. */
function internetdataValue_(answer, field) {
    if (field.path.length === 0) {
        return '';
    }
    let value = answer;
    for (let i = 0; i < field.path.length; i++) {
        const inside = value;
        value = inside === null || typeof inside !== 'object' ? undefined : inside[field.path[i]];
        if (value === undefined) {
            // An empty object is an answer: a VPN's provider where there is no VPN.
            const empty = i > 0 && inside !== null && typeof inside === 'object' && Object.keys(inside).length === 0;
            return empty ? '' : undefined;
        }
    }
    return value;
}

function internetdataCell_(value) {
    if (value === null) {
        return '';
    }
    if (typeof value !== 'object') {
        return value;
    }
    const entries = (Array.isArray(value) ? value : [value])
        .map((entry) => (typeof entry === 'object' ? JSON.stringify(entry) : String(entry)));
    let text = '';
    for (let i = 0; i < entries.length; i++) {
        if (text.length + entries[i].length > INTERNETDATA_CELL) {
            return text + ' and ' + (entries.length - i) + ' more';
        }
        text += (i === 0 ? '' : ', ') + entries[i];
    }
    return text;
}

function internetdataIsError_(value) {
    return value instanceof Error;
}

function internetdataText_(value, what) {
    const text = value === undefined || value === null || Array.isArray(value) ? '' : String(value).trim();
    if (text === '') {
        throw new Error(Array.isArray(value)
            ? 'One cell at a time here: INTERNETDATA_IPS takes a column'
            : 'Name ' + what);
    }
    return text;
}

function internetdataCells_(range) {
    return (Array.isArray(range) ? range.flat() : [range])
        .map((cell) => (cell === undefined || cell === null ? '' : String(cell).trim()));
}

// ---- Lookups

/** The answers for addresses, each an object or an Error, in their order. */
function internetdataLookUp_(ips, fields) {
    const deadline = Date.now() + INTERNETDATA_MS;
    const answers = internetdataKept_(ips.map((ip) => 'ip/' + ip), fields);
    ips.forEach((ip, i) => {
        // The API answers for domains and networks too, which this formula is not for.
        if (!/^(\d{1,3}(\.\d{1,3}){3}|[0-9a-f:.]*:[0-9a-f:.]*(%.+)?)$/i.test(ip)) {
            answers[i] = new Error('"' + ip.slice(0, 60) + '" is not an IP address');
        }
    });
    let missing = ips.map((ip, i) => i).filter((i) => answers[i] === undefined);
    if (missing.length > 1) {
        missing = internetdataBatches_(ips, missing, answers, deadline);
    }
    let why = '';
    for (let at = 0; at < missing.length; at += INTERNETDATA_TOGETHER) {
        const some = missing.slice(at, at + INTERNETDATA_TOGETHER);
        why = why || (Date.now() > deadline ? 'Google gives a formula 30 seconds' : '');
        if (why !== '') {
            some.forEach((i) => {
                answers[i] = new Error('Not looked up yet: ' + why + '. In a minute, cut the formula and paste it back '
                    + 'to go on from here');
            });
            continue;
        }
        const found = internetdataFetch_(some.map((i) => internetdataRequest_(encodeURIComponent(ips[i]))));
        some.forEach((i, n) => {
            answers[i] = found[n];
        });
        internetdataKeep_(some.map((i) => 'ip/' + ips[i]), found);
        // More of the same would only be refused too.
        why = found.some((answer) => answer.later) ? 'too many lookups at once for your plan' : '';
    }
    return answers;
}

/** Asks for the missing ones a thousand at a time, and answers which are still missing where a plan has no batches. */
function internetdataBatches_(ips, missing, answers, deadline) {
    for (let at = 0; at < missing.length; at += INTERNETDATA_BATCH) {
        const some = missing.slice(at, at + INTERNETDATA_BATCH);
        if (Date.now() > deadline) {
            return missing.slice(at);
        }
        const batch = internetdataFetch_([internetdataRequest_('batch', { ips: some.map((i) => ips[i]) })])[0];
        if (internetdataIsError_(batch)) {
            if (batch.status === 402) {
                return missing.slice(at);
            }
            some.forEach((i) => {
                answers[i] = batch;
            });
            continue;
        }
        const found = some.map((i) => {
            const refused = (batch.errors || {})[ips[i]];
            return (batch.results || {})[ips[i]]
                || new Error((refused && refused.error) || 'The API didn\'t answer for this one');
        });
        some.forEach((i, n) => {
            answers[i] = found[n];
        });
        internetdataKeep_(some.map((i) => 'ip/' + ips[i]), found);
    }
    return [];
}

function internetdataOne_(path, fields) {
    const kept = internetdataKept_([path], fields)[0];
    if (kept !== undefined) {
        return kept;
    }
    const answer = internetdataFetch_([internetdataRequest_(path)])[0];
    internetdataKeep_([path], [answer]);
    return answer;
}

// Read once for each formula, since Google counts the times.
let internetdataKeyRead_;

function internetdataKey_() {
    if (internetdataKeyRead_ === undefined) {
        const property = PropertiesService.getScriptProperties().getProperty('INTERNETDATA_API_KEY');
        internetdataKeyRead_ = (property || '').trim();
    }
    if (internetdataKeyRead_ === '') {
        throw new Error('No API key: in Extensions > Apps Script, open Project Settings and add the script property '
            + 'INTERNETDATA_API_KEY. A free key, with no card, is at https://app.internetdata.io');
    }
    return internetdataKeyRead_;
}

function internetdataRequest_(path, body) {
    const request = {
        url: INTERNETDATA_API + '/' + path,
        headers: {
            Authorization: 'Bearer ' + internetdataKey_(),
            Accept: 'application/json',
            'User-Agent': 'internetdata-google-sheets/' + INTERNETDATA_VERSION,
        },
        muteHttpExceptions: true,
    };
    if (body !== undefined) {
        request.method = 'post';
        request.contentType = 'application/json';
        request.payload = JSON.stringify(body);
    }
    return request;
}

/** Each request's answer, or an Error that says why there is none, in their order. */
function internetdataFetch_(requests) {
    let replies;
    try {
        replies = UrlFetchApp.fetchAll(requests);
    } catch (err) {
        return requests.map(() => new Error('The API can\'t be reached just now: ' + err.message));
    }
    return replies.map((reply) => {
        const status = reply.getResponseCode();
        let answer;
        try {
            answer = JSON.parse(reply.getContentText());
        } catch (err) {
            answer = {};
        }
        if (status === 200 && Object.keys(answer).length > 0) {
            return answer;
        }
        const headers = reply.getHeaders();
        const later = Object.keys(headers).some((name) => name.toLowerCase() === 'retry-after');
        const error = new Error(status === 429 && !later
            ? 'Your organization\'s InternetData quota is used up: https://internetdata.io/pricing'
            : (typeof answer.error === 'string' && answer.error) || 'The API answered ' + status);
        error.status = status;
        error.later = status === 429 && later;
        return error;
    });
}

// ---- Answers kept for every formula of this sheet, so filling a column down doesn't ask again. Google keeps the last
// 900 or so for a script.

function internetdataKept_(names, fields) {
    const kept = CacheService.getScriptCache().getAll(names.filter(internetdataFits_).map(internetdataKeptAs_));
    return names.map((name) => {
        const text = kept[internetdataKeptAs_(name)];
        if (text === undefined || text === null) {
            return undefined;
        }
        const entry = JSON.parse(text);
        const lacking = fields.some((field) => internetdataValue_(entry.answer, field) === undefined);
        return lacking && Date.now() - entry.at > INTERNETDATA_FRESH_MS ? undefined : entry.answer;
    });
}

function internetdataKeep_(names, answers) {
    const entries = {};
    names.forEach((name, i) => {
        const text = internetdataIsError_(answers[i]) ? '' : JSON.stringify({ at: Date.now(), answer: answers[i] });
        // Google keeps no value over 100 KB, such as a large network's list of prefixes.
        if (text !== '' && text.length < 90000 && internetdataFits_(name)) {
            entries[internetdataKeptAs_(name)] = text;
        }
    });
    if (Object.keys(entries).length > 0) {
        try {
            CacheService.getScriptCache().putAll(entries, INTERNETDATA_KEPT_SECONDS);
        } catch (err) {
            // Only a lookup to make again.
        }
    }
}

// Google refuses a name of over 250 letters, and with it the whole call.
function internetdataFits_(name) {
    return name.length < 200;
}

// Apart for each key, since another's plan can answer less, and with no key in it.
function internetdataKeptAs_(name) {
    const key = internetdataKey_();
    let hash = 5381;
    for (let i = 0; i < key.length; i++) {
        hash = (hash * 33 + key.charCodeAt(i)) % 4294967296;
    }
    return 'internetdata/2/' + hash.toString(36) + '/' + name;
}
