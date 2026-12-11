// Reading a pasted Google Sheet link, the same way as SheetSettings.ParseSheet on the server (which has the last word).

/** The address of a sheet's page from its ID. */
export const sheetUrl = id => `https://docs.google.com/spreadsheets/d/${id}/edit`;

/** { id } for a good link or ID (empty id for an empty box), or { error } with a sentence that says what is wrong. */
export function parseSheet(pasted) {
  const text = String(pasted || '').trim().replace(/^[<"']+|[>"']+$/g, '').trim();
  if (!text) return { id: '' };
  if (/\/spreadsheets\/d\/e\//i.test(text)) return { error: 'That is a "Publish to web" link. Use the link from the sheet\'s address bar or its Share button.' };
  let id = text;
  if (text.includes('/')) {
    const link = /(?:^|\/\/)docs\.google\.com\/(?:a\/[^/]+\/)?spreadsheets\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]+)/i.exec(text)
      || /(?:^|\/\/)drive\.google\.com\/(?:u\/\d+\/)?open\?(?:[^#]*&)?id=([A-Za-z0-9_-]+)/i.exec(text);
    if (!link) return { error: 'That is not a Google Sheet link. It should start with https://docs.google.com/spreadsheets/d/' };
    id = link[1];
  }
  return /^[A-Za-z0-9_-]{20,200}$/.test(id) ? { id } : { error: 'That is not a Google Sheet link or ID.' };
}
