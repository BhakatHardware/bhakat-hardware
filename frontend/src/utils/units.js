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
