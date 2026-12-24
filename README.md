# [<img src="https://s3.internetdata.io/internetdata-public/brand/mark.svg" alt="InternetData" height="28"/>](https://internetdata.io/?utm_source=readme&utm_medium=referral&utm_campaign=google-sheets-plugin) InternetData for Google Sheets

[![release](https://img.shields.io/github/v/release/internetdata/google-sheets-plugin)](CHANGELOG.md)
[![license](https://img.shields.io/github/license/internetdata/google-sheets-plugin)](LICENSE)

The official [InternetData](https://internetdata.io/?utm_source=readme&utm_medium=referral&utm_campaign=google-sheets-plugin) formulas for Google Sheets. They look up an IP address, an AS or a domain from a cell: where an address is, whose network and company it belongs to, and whether it's a VPN, a proxy or a Tor node.

| | A | B | C | D |
| --- | --- | --- | --- | --- |
| **1** | **Address** | **country** | **as_name** | **is_tor** |
| **2** | 8.8.8.8 | `=INTERNETDATA_IPS(A2:A500, B1:D1)` | | |

One formula like that fills the whole table.

## Getting Started

1. Create a free API key, with no card, in the [InternetData console](https://app.internetdata.io/?utm_source=readme&utm_medium=referral&utm_campaign=google-sheets-plugin).
2. [Make a copy of our sheet](https://docs.google.com/spreadsheets/d/1H0XprA63lE7fHS0fb0XSqEApp_afVm3y9CH1C8BA2tg/copy), which has the formulas in it, and open **Extensions** > **Apps Script**. For a sheet you already have, open the same there, replace what's in `Code.gs` with [this repository's `Code.gs`](https://raw.githubusercontent.com/internetdata/google-sheets-plugin/main/Code.gs), and save.
3. Open **Project Settings**, the gear on the left. Under **Script Properties**, add one named `INTERNETDATA_API_KEY` with your key as its value, and save.
4. Back in the sheet, type `=INTERNETDATA_IP("8.8.8.8")` in a cell.

Google asks for no permission along the way: a formula can reach the API without it, and these read nothing from your sheet but the cells you name.

## Formulas

| Formula | Answers |
| --- | --- |
| `=INTERNETDATA_IP(address, fields)` | One address. Its country, if you name no fields |
| `=INTERNETDATA_IPS(range, fields)` | A column of addresses, a row for each |
| `=INTERNETDATA_ASN(asn, fields)` | An AS number, such as `AS15169`. Its name, if you name no fields |
| `=INTERNETDATA_DOMAIN(domain, fields)` | A domain. Whether it's registered, if you name no fields |

`fields` is a list in one text, such as `"country, asn, as_name"`, or a range of headings, such as `B1:D1`. Each field fills a cell to the right, which has to be empty. A blank heading keeps its column blank.

For more than a few addresses use `INTERNETDATA_IPS`, and not a formula in each row. Google starts the script anew for every formula, so a column of a thousand is slow and can hit its limits. One formula over the column is a batch for every thousand addresses on a paid plan, and on a free key fifty lookups at a time, up to your plan's rate limit. The rows it didn't get to say so. Wait a minute, cut the formula and paste it back, and it goes on from there.

## Fields

For an address:

| Field | Example | Answered on |
| --- | --- | --- |
| `country`, `country_name`, `continent`, `timezone` | `NL` | a free key |
| `asn`, `as_name`, `as_domain` | `39351` | a free key |
| `hostname` | `dns.google` | a free key |
| `is_tor`, `is_relay`, `is_anycast` | `FALSE` | a free key |
| `city` | `Amsterdam` | a paid plan |
| `as_type` | `hosting` | a paid plan |
| `is_vpn`, `vpn_provider`, `is_hosting` | `TRUE` | a paid plan |
| `is_resproxy`, `is_mobproxy`, `is_dcproxy`, `is_ispproxy`, `is_pubproxy` | `FALSE` | a paid plan that includes it |
| `company`, `company_domain`, `company_type` | `31173 Services Netherlands` | a paid plan that includes it |

Every other field of [the API's answer](https://docs.internetdata.io/api?utm_source=readme&utm_medium=referral&utm_campaign=google-sheets-plugin) works too, by its path, such as `location.currency_code` or `vpn.last_seen`. For an AS and a domain, name the API's own fields, such as `"name, country"` or `"is_registered, has_mx"`.

A field your plan leaves out is an error that says so, never a blank or `FALSE`. A blank is an answer: the VPN provider of an address that is no VPN. The [pricing page](https://internetdata.io/pricing?utm_source=readme&utm_medium=referral&utm_campaign=google-sheets-plugin) says which plan answers what, at the volume you need.

## Costs

Each address you look up counts against your organization's quota. The script keeps the newest thousand or so answers, for up to six hours, so a formula that runs again soon mostly costs nothing. For a list that shouldn't change, copy the results and paste them back with **Paste special** > **Values only**.

## Sharing a sheet

Anyone who can edit the sheet can open its script and read the key there. Share it for viewing or commenting, or give it a key of its own, which you can delete in the console.

## What it sends

The addresses, AS numbers and domains your formulas name, with your API key, to `https://api.internetdata.io`.

## Development

`node --test 'test/*.test.mjs'` runs the formulas against stand-ins for Google's services. `INTERNETDATA_API_KEY=... node scripts/live.mjs` runs a few against the real API.

## Other Libraries

There are official InternetData client libraries available for many languages including PHP, Python, Go, Java, and Ruby. See our GitHub at https://github.com/internetdata for more.

## About InternetData

Geolocation, anonymity, ownership, network, service and domain data for any IP address, AS or domain, by API or as databases you download.

[<picture><source media="(prefers-color-scheme: dark)" srcset="https://s3.internetdata.io/internetdata-public/brand/logo-dark.svg"><img src="https://s3.internetdata.io/internetdata-public/brand/logo.svg" alt="InternetData" height="40"/></picture>](https://internetdata.io/?utm_source=readme&utm_medium=referral&utm_campaign=google-sheets-plugin)

## License

This project is licensed under the [MIT License](LICENSE).
