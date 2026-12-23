/**
 * Lays out the sheet we share as "Make a copy". It's no part of what a user needs: paste it beside Code.gs in the
 * template's own script, run internetdataTemplate once, allow it, and delete it again before the sheet is shared.
 */
function internetdataTemplate() {
    const book = SpreadsheetApp.getActive();
    book.rename('InternetData for Google Sheets');
    const page = (name, at) => {
        const old = book.getSheetByName(name);
        const sheet = book.insertSheet(at);
        if (old !== null) {
            book.deleteSheet(old);
        }
        return sheet.setName(name).setHiddenGridlines(true);
    };
    const heading = (range) => range.setFontWeight('bold').setBackground('#e8efff');

    const start = page('Start here', 0);
    start.getRange('B2').setValue('InternetData for Google Sheets').setFontSize(18).setFontWeight('bold');
    start.getRange('B3').setValue('Formulas that look up IP addresses, networks and domains.').setFontColor('#5b6470');
    [
        ['1', 'Make this sheet yours: File > Make a copy.'],
        ['2', 'Create a free API key, with no card, at https://app.internetdata.io'],
        ['3', 'In your copy, open Extensions > Apps Script, then Project Settings (the gear on the left).'],
        ['4', 'Under Script Properties, add one named INTERNETDATA_API_KEY with your key as its value, and save.'],
        ['5', 'Open the next sheet, and type your own addresses over the ones there.'],
    ].forEach((step, i) => {
        start.getRange(5 + i, 1).setValue(step[0]).setHorizontalAlignment('right').setFontWeight('bold');
        start.getRange(5 + i, 2).setValue(step[1]).setWrap(true);
    });
    start.getRange('B11').setValue('Every formula and field: https://docs.internetdata.io/integrations/google-sheets');
    start.setColumnWidth(1, 40).setColumnWidth(2, 720);

    const addresses = page('IP addresses', 1);
    addresses.getRange('A1:F1').setValues([['Address', 'country', 'asn', 'as_name', 'is_tor', 'is_relay']]);
    addresses.getRange('A2:A6').setValues([['8.8.8.8'], ['185.65.134.1'], ['171.25.193.25'], ['81.2.69.142'], ['2606:4700:4700::1111']]);
    // The header row names the fields, so changing a heading changes the column under it.
    addresses.getRange('B2').setFormula('=INTERNETDATA_IPS(A2:A101, B1:F1)');
    addresses.setColumnWidth(1, 220).setColumnWidth(4, 300);

    const more = page('Networks and domains', 2);
    more.getRange('A1:D1').setValues([['Network', 'name', 'country', 'domain']]);
    more.getRange('A2:A3').setValues([['AS15169'], ['AS13335']]);
    more.getRange('B2').setFormula('=INTERNETDATA_ASN(A2, $B$1:$D$1)').copyTo(more.getRange('B3'));
    more.getRange('A6:D6').setValues([['Domain', 'is_registered', 'has_mx', 'has_a']]);
    more.getRange('A7:A8').setValues([['github.com'], ['example.com']]);
    more.getRange('B7').setFormula('=INTERNETDATA_DOMAIN(A7, $B$6:$D$6)').copyTo(more.getRange('B8'));
    more.setColumnWidth(1, 180).setColumnWidth(2, 220);

    heading(addresses.getRange('A1:F1'));
    heading(more.getRange('A1:D1'));
    heading(more.getRange('A6:D6'));
    addresses.setFrozenRows(1);
    book.getSheets().slice(3).forEach((sheet) => book.deleteSheet(sheet));
    book.setActiveSheet(start);
}
