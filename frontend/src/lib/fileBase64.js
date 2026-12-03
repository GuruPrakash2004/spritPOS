// A File as base64 text (no "data:" prefix), the way the backend's upload endpoints take files (attachments, company files, purchase-import).
/** To base64. */
export const toBase64 = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
  r.onerror = () => reject(new Error('The file could not be read.'));
  r.readAsDataURL(file);
});
