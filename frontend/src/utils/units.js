export const PRODUCT_UNITS = [
  { value: 'pcs', label: 'pcs (Pieces)' },
  { value: 'box', label: 'box (Box)' },
  { value: 'pkt', label: 'pkt (Packet)' },
  { value: 'kg', label: 'kg (Kilogram)' },
  { value: 'g', label: 'g (Gram)' },
  { value: 'ft', label: 'ft (Feet)' },
  { value: 'inch', label: 'inch (Inches)' },
  { value: 'meter', label: 'meter (Meter)' },
  { value: 'sqft', label: 'sqft (Sq. Ft — Net / Sheet)' },
  { value: 'cft', label: 'cft (Cubic Ft — Sand / Chips)' },
  { value: 'cbm', label: 'cbm (Cubic Meter — Blocks)' },
  { value: 'liter', label: 'liter (Litre)' },
  { value: 'bag', label: 'bag (Bag)' },
  { value: 'bundle', label: 'bundle (Bundle)' },
  { value: 'roll', label: 'roll (Roll)' },
  { value: 'sheet', label: 'sheet (Sheet)' },
  { value: 'set', label: 'set (Set)' },
  { value: 'pair', label: 'pair (Pair)' },
  { value: 'ton', label: 'ton (Ton)' },
  { value: 'brass', label: 'brass (Brass)' },
];

export const UNIT_VALUES = PRODUCT_UNITS.map((u) => u.value);

export const GST_SLABS = [5, 12, 18, 28];

/**
 * Splits a GST-inclusive amount into base taxable value, CGST, SGST, and total GST.
 */
export function calcInclusiveGst(amount, gstRate) {
  const total = Number(amount || 0);
  const rate = Number(gstRate || 0);
  if (!rate || rate <= 0 || total <= 0) {
    return { taxable: Number(total.toFixed(2)), gst: 0, cgst: 0, sgst: 0 };
  }
  const taxable = Number((total / (1 + rate / 100)).toFixed(2));
  const gst = Number((total - taxable).toFixed(2));
  const cgst = Number((gst / 2).toFixed(2));
  const sgst = Number((gst - cgst).toFixed(2));
  return { taxable, gst, cgst, sgst };
}

export const AAC_BLOCK_PRESETS = [
  { key: '3', label: '3" (89/CBM)', sizeName: '3" Block', pcsPerCbm: 89 },
  { key: '4', label: '4" (67/CBM)', sizeName: '4" Block', pcsPerCbm: 67 },
  { key: '5', label: '5" (53/CBM)', sizeName: '5" Block', pcsPerCbm: 53 },
  { key: '6', label: '6" (44/CBM)', sizeName: '6" Block', pcsPerCbm: 44 },
  { key: '8', label: '8" (33/CBM)', sizeName: '8" Block', pcsPerCbm: 33 },
  { key: '10', label: '10" (26/CBM)', sizeName: '10" Block', pcsPerCbm: 26 },
];

/**
 * Infers which AAC block size preset (3, 4, 5, 6, 8, 10) matches a product's name/size text.
 * Defaults to 4" (67 blocks per CBM).
 */
export function inferBlockPreset({ name = '', size = '' } = {}) {
  const combined = `${size} ${name}`.toLowerCase();

  // Check explicit block counts in text or dimensionNote (e.g. "67/CBM", "89 pcs")
  for (const preset of AAC_BLOCK_PRESETS) {
    const countRe = new RegExp(`\\b${preset.pcsPerCbm}\\s*/\\s*cbm\\b`, 'i');
    if (countRe.test(combined)) return preset;
  }

  // Match thickness keywords in inches or mm (3"=75mm, 4"=100mm, 5"=125mm, 6"=150mm, 8"=200mm, 10"=250mm)
  const rules = [
    { re: /\b(?:10\s*(?:inch|in|")?|250\s*mm|600\s*[x×*]\s*200\s*[x×*]\s*250)\b/, key: '10' },
    { re: /\b(?:8\s*(?:inch|in|")?|200\s*mm|600\s*[x×*]\s*200\s*[x×*]\s*200)\b/, key: '8' },
    { re: /\b(?:6\s*(?:inch|in|")?|150\s*mm|600\s*[x×*]\s*200\s*[x×*]\s*150)\b/, key: '6' },
    { re: /\b(?:5\s*(?:inch|in|")?|125\s*mm|600\s*[x×*]\s*200\s*[x×*]\s*125)\b/, key: '5' },
    { re: /\b(?:4\s*(?:inch|in|")?|100\s*mm|600\s*[x×*]\s*200\s*[x×*]\s*100)\b/, key: '4' },
    { re: /\b(?:3\s*(?:inch|in|")?|75\s*mm|600\s*[x×*]\s*200\s*[x×*]\s*75)\b/, key: '3' },
  ];
  for (const rule of rules) {
    if (rule.re.test(combined)) {
      const found = AAC_BLOCK_PRESETS.find((p) => p.key === rule.key);
      if (found) return found;
    }
  }

  return AAC_BLOCK_PRESETS[1]; // default 4" (67 blocks/CBM)
}

export function createInitialBlockState(product = {}, currentRate = null) {
  const preset = inferBlockPreset(product);
  const unit = String(product.unit || 'pcs').toLowerCase();
  const numericRate = Number(currentRate ?? product.sellingPrice ?? product.purchasePrice ?? 0);

  let defaultCbmRate = '3950';
  if (unit === 'cbm' && numericRate >= 500) {
    defaultCbmRate = String(numericRate);
  } else if (unit !== 'cbm' && product.dimensionNote && numericRate > 0) {
    defaultCbmRate = String(Math.round(numericRate * preset.pcsPerCbm));
  }

  return {
    blockPreset: preset.key,
    blockPcsPerCbm: String(preset.pcsPerCbm),
    blockCbmRate: defaultCbmRate,
    blockCbm: '',
    blockPcs: '',
    blockLastEdited: 'cbm',
  };
}
