// Google's side of the script, as far as it uses it: properties, a cache with Google's limits, and UrlFetchApp over a
// function that answers each request.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

/** The script loaded beside those services: its formulas, what was asked, and the cache. */
export function sheet({ key, answer }) {
    const asked = [];
    const reads = [];
    const cache = new Map();
    const checked = (name) => {
        if (name.length > 250) {
            throw new Error('Argument too large: key');
        }
        return name;
    };
    const context = vm.createContext({
        PropertiesService: { getScriptProperties: () => ({ getProperty: (name) => {
            reads.push(name);
            return name === 'INTERNETDATA_API_KEY' ? (typeof key === 'function' ? key() : key) ?? null : null;
        } }) },
        CacheService: {
            getScriptCache: () => ({
                getAll: (names) => Object.fromEntries(names.filter((name) => cache.has(checked(name))).map((name) => [name, cache.get(name)])),
                putAll: (entries, seconds) => {
                    for (const [name, value] of Object.entries(entries)) {
                        if (checked(name) !== name || Buffer.byteLength(value) > 100 * 1024 || seconds > 21600) {
                            throw new Error(`Argument too large: ${name.slice(0, 40)}`);
                        }
                        cache.set(name, value);
                        // The oldest go once there are more than Google keeps.
                        if (cache.size > 1000) {
                            [...cache.keys()].slice(0, cache.size - 900).forEach((old) => cache.delete(old));
                        }
                    }
                },
            }),
        },
        UrlFetchApp: {
            fetchAll: (requests) => requests.map((request) => {
                asked.push(request);
                const { status = 200, headers = {}, body } = answer(request);
                return {
                    getResponseCode: () => status, getHeaders: () => headers,
                    getContentText: () => (typeof body === 'string' ? body : JSON.stringify(body)),
                };
            }),
        },
    });
    // Arrays and errors of the script's own kind, so the tests can compare them.
    vm.runInContext(readFileSync(new URL('../Code.gs', import.meta.url), 'utf8'), context, { filename: 'Code.gs' });
    const call = (name) => (...args) => {
        // Google starts the script anew for every formula.
        vm.runInContext('internetdataKeyRead_ = undefined', context);
        try {
            return JSON.parse(JSON.stringify(context[name](...args)));
        } catch (err) {
            // What the cell's note says.
            return `#ERROR! ${err.message}`;
        }
    };
    return {
        asked: asked, reads: reads, cache: cache, context: context,
        ip: call('INTERNETDATA_IP'), ips: call('INTERNETDATA_IPS'), asn: call('INTERNETDATA_ASN'), domain: call('INTERNETDATA_DOMAIN'),
    };
}
