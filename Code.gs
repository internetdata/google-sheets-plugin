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
    const answer = internetdataLookUp_([internetdataText_(ip, 'an IP address')], internetdataDeadline_())[0];
    return internetdataRow_(answer, asked);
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
    const cells = internetdataCells_(ips);
    const wanted = cells.filter((cell, i) => cell !== '' && cells.indexOf(cell) === i);
    const answers = internetdataLookUp_(wanted, internetdataDeadline_());
    // Every one failing the same way, a wrong key say, is one mistake to show and not five hundred.
    const same = (answer) => answer instanceof Error && answer.message === answers[0].message;
    if (wanted.length > 1 && answers.every(same)) {
        throw answers[0];
    }
    return cells.map((cell) => {
        const answer = cell === '' ? undefined : answers[wanted.indexOf(cell)];
        if (answer === undefined) {
            return asked.map(() => '');
        }
        // The rest of the column keeps its answers, and this row says what is wrong.
        return answer instanceof Error
            ? asked.map((field, i) => (i === 0 ? answer.message : ''))
            : internetdataRow_(answer, asked)[0];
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
    return internetdataRow_(internetdataOne_('asn/' + number), internetdataFields_(fields, 'name', {}));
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
    return internetdataRow_(internetdataOne_('domain/' + encodeURIComponent(name)), asked);
}

// ---- Fields. A function whose name ends in _ is this file's own, and Sheets offers it to no one.

function internetdataFields_(fields, otherwise, names) {
    const known = names || INTERNETDATA_FIELDS;
    // One text, or the cells of a header row.
    const written = internetdataCells_(fields).join(',').split(',')
        .map((field) => field.trim().toLowerCase()).filter((field) => field !== '');
    return (written.length > 0 ? written : [otherwise])
        .map((field) => ({ name: field, path: (known[field] || field).split('.') }));
}

function internetdataRow_(answer, fields) {
    if (answer instanceof Error) {
        throw answer;
    }
    return [fields.map((field) => internetdataValue_(answer, field))];
}

function internetdataValue_(answer, field) {
    let value = answer;
    for (let i = 0; i < field.path.length; i++) {
        const inside = value;
        value = inside === null || typeof inside !== 'object' ? undefined : inside[field.path[i]];
        if (value === undefined) {
            // An empty object is an answer: a VPN's provider where there is no VPN.
            if (i > 0 && inside !== null && typeof inside === 'object' && Object.keys(inside).length === 0) {
                return '';
            }
            // Never blank, which would read as "no": https://internetdata.io/pricing says what each plan answers.
            throw new Error('No "' + field.name + '" in the answer: it is not a field of the API, or not one your plan '
                + 'includes');
        }
    }
    if (value === null) {
        return '';
    }
    if (Array.isArray(value)) {
        return value.map((entry) => (typeof entry === 'object' ? JSON.stringify(entry) : entry)).join(', ');
    }
    return typeof value === 'object' ? JSON.stringify(value) : value;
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

function internetdataDeadline_() {
    return Date.now() + INTERNETDATA_MS;
}

/** The answers for addresses, each an object or an Error, in their order. */
function internetdataLookUp_(ips, deadline) {
    const answers = internetdataKept_(ips.map((ip) => 'ip/' + ip));
    let missing = ips.map((ip, i) => i).filter((i) => answers[i] === undefined);
    if (missing.length > 1) {
        missing = internetdataBatches_(ips, missing, answers, deadline);
    }
    for (let at = 0; at < missing.length; at += INTERNETDATA_TOGETHER) {
        const some = missing.slice(at, at + INTERNETDATA_TOGETHER);
        if (Date.now() > deadline) {
            some.forEach((i) => {
                answers[i] = new Error('Not looked up: Google gives a formula 30 seconds. Look up fewer in each');
            });
            continue;
        }
        const found = internetdataFetch_(some.map((i) => internetdataRequest_(encodeURIComponent(ips[i]))));
        some.forEach((i, n) => {
            answers[i] = found[n];
        });
        internetdataKeep_(some.map((i) => 'ip/' + ips[i]), found);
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
        if (batch instanceof Error) {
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

function internetdataOne_(path) {
    const kept = internetdataKept_([path])[0];
    if (kept !== undefined) {
        return kept;
    }
    const answer = internetdataFetch_([internetdataRequest_(path)])[0];
    internetdataKeep_([path], [answer]);
    return answer;
}

function internetdataRequest_(path, body) {
    const key = (PropertiesService.getScriptProperties().getProperty('INTERNETDATA_API_KEY') || '').trim();
    if (key === '') {
        throw new Error('No API key: in Extensions > Apps Script, open Project Settings and add the script property '
            + 'INTERNETDATA_API_KEY. A free key, with no card, is at https://app.internetdata.io');
    }
    const request = {
        url: INTERNETDATA_API + '/' + path,
        headers: {
            Authorization: 'Bearer ' + key,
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
        return error;
    });
}

// ---- Answers kept for every formula of this sheet, so filling a column down doesn't ask again. Google keeps the last
// 900 or so for a script.

const INTERNETDATA_KEPT_AS = 'internetdata/1/';

function internetdataKept_(names) {
    const kept = CacheService.getScriptCache().getAll(names.map((name) => INTERNETDATA_KEPT_AS + name));
    return names.map((name) => {
        const text = kept[INTERNETDATA_KEPT_AS + name];
        return text === undefined || text === null ? undefined : JSON.parse(text);
    });
}

function internetdataKeep_(names, answers) {
    const entries = {};
    names.forEach((name, i) => {
        const text = answers[i] instanceof Error ? '' : JSON.stringify(answers[i]);
        // Google keeps no value over 100 KB, such as a large network's list of prefixes, and no name over 250 letters.
        if (text !== '' && text.length < 90000 && name.length < 230) {
            entries[INTERNETDATA_KEPT_AS + name] = text;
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
