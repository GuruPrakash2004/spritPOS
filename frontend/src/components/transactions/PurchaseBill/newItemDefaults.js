// What the "Add to Item Master" window starts with for a bill line that matched no item: the bill's data worked into Item Master's fields, and the
// choices guessed from the shop's own lists (group, UOM, package, brand). The bill has no MRP, group or item code, so those are left for the user.

/** Upper. */
const upper = (s) => String(s || '').toUpperCase();

// "Breezer Tangy Cranberry Flavour 275MLx24Btls(0057)" -> "BREEZER TANGY CRANBERRY FLAVOUR 275ML": the shop's item names end with the size.
/** Item name from bill. */
export const itemNameFromBill = (description, packMl) => {
  let name = upper(description).replace(/(\d+(?:\.\d+)?)\s*ML\s*X\s*\d+\s*BTLS?\s*(?:\(\s*\d+\s*\))?/, '$1ML').replace(/\s+/g, ' ').trim();
  if (packMl && !new RegExp(`\\b${Math.round(packMl)}\\s*ML\\b`).test(name)) name = `${name} ${Math.round(packMl)}ML`;
  return name;
};

// The Item Type (Wine / Beer / IML / Others) a bill line most likely is.
/** Item type of. */
export const itemTypeOf = (description) => (/\bBEER|LAGER|STOUT|CIDER\b/i.test(description) ? 'Beer' : /\bWINE\b/i.test(description) ? 'Wine' : 'IML');

// lists = { groups: [{ code, name, active }], uoms: [...], packages: [{ code, litres_per_bottle }], brands: [{ code, name }] }
/** New item defaults. */
export function newItemDefaults(line, rate, lists) {
  const text = upper(line.description);
  const type = itemTypeOf(line.description);
  const groups = (lists.groups || []).filter(g => g.active !== false);
  const group = groups.filter(g => g.name && new RegExp(`\\b${upper(g.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(text)).sort((a, b) => b.name.length - a.name.length)[0]
    ?? groups.find(g => upper(g.name) === (type === 'Beer' ? 'BEER' : type === 'Wine' ? 'WINE' : ''));
  const uoms = (lists.uoms || []).filter(u => u.active !== false && u.code !== '-');
  const uom = uoms.find(u => upper(u.code) === 'BTL') ?? uoms[0];
  const pack = line.pack_ml ? (lists.packages || []).find(p => Math.round(Number(p.litres_per_bottle) * 1000) === Math.round(line.pack_ml)) : null;
  const brand = (lists.brands || []).filter(b => b.name && b.name !== '-' && new RegExp(`^${upper(b.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(text))
    .sort((a, b) => b.name.length - a.name.length)[0];
  return {
    code: '', name: itemNameFromBill(line.description, line.pack_ml), group: group?.code ?? '', liqtype: type, uom: uom?.code ?? '', package: pack?.code ?? '',
    brand: brand?.code ?? '', bottles_per_case: String(line.bpcBill || 12), mrp: '', purchase_rate: rate ? String(rate) : '', hsn_code: '2208', cgst_per: '0', sgst_per: '0',
  };
}
