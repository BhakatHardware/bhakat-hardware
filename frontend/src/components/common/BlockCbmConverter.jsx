import { Blocks, ArrowLeftRight } from 'lucide-react';
import { AAC_BLOCK_PRESETS } from '../../utils/units';

const fmtMoney = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/**
 * Reusable two-way CBM <-> Loose Pieces converter for blocks on Sale & Purchase screens.
 * Uses exact blocks-per-CBM counts (3"=89, 4"=67, 5"=53, 6"=44, 8"=33, 10"=26, or custom)
 * relative to a shared CBM Rate (default Rs.3,950/CBM), computing both loose piece rate
 * and exact line Qty/Rate whether inventory is tracked in 'cbm' or 'pcs'.
 */
export default function BlockCbmConverter({
  item,
  rate = 0,
  mode = 'sale',
  disabled = false,
  onApply,
}) {
  const rateField = mode === 'purchase' ? 'purchasePrice' : 'sellingPrice';
  const isCbmStockUnit = String(item.unit || '').toLowerCase() === 'cbm';

  const presetKey = item.blockPreset || '4';
  const matchedPreset = AAC_BLOCK_PRESETS.find((p) => p.key === presetKey);
  const pcsPerCbm =
    presetKey === 'custom'
      ? Math.max(0, Number(item.blockPcsPerCbm || 0))
      : matchedPreset?.pcsPerCbm || 67;

  const cbmRateRaw =
    item.blockCbmRate !== undefined
      ? item.blockCbmRate
      : isCbmStockUnit && Number(rate) > 0
      ? String(rate)
      : '3950';
  const cbmRateNum = Math.max(0, Number(cbmRateRaw || 0));

  const sizeLabel =
    presetKey === 'custom'
      ? `Custom (${pcsPerCbm || '?'}/CBM)`
      : `${matchedPreset?.sizeName || '4" Block'} (${pcsPerCbm}/CBM)`;

  const perPiecePrice = pcsPerCbm > 0 && cbmRateNum > 0 ? cbmRateNum / pcsPerCbm : 0;

  const currentCbmDisplay =
    item.blockCbm !== undefined && item.blockCbm !== ''
      ? item.blockCbm
      : item.quantity !== '' && item.quantity !== undefined && Number(item.quantity) > 0
      ? isCbmStockUnit
        ? String(item.quantity)
        : pcsPerCbm > 0
        ? String(Number((Number(item.quantity) / pcsPerCbm).toFixed(4)))
        : ''
      : '';

  const currentPcsDisplay =
    item.blockPcs !== undefined && item.blockPcs !== ''
      ? item.blockPcs
      : !isCbmStockUnit && item.quantity !== '' && item.quantity !== undefined && Number(item.quantity) > 0
      ? String(item.quantity)
      : currentCbmDisplay !== '' && pcsPerCbm > 0
      ? String(Number((Number(currentCbmDisplay) * pcsPerCbm).toFixed(2)))
      : '';

  const resolveContext = (nextState = {}) => {
    const key = nextState.blockPreset ?? presetKey;
    const nextCbmRate = Math.max(0, Number((nextState.blockCbmRate ?? cbmRateRaw) || 0));
    if (key === 'custom') {
      const cnt = Math.max(0, Number(nextState.blockPcsPerCbm ?? item.blockPcsPerCbm ?? 0));
      return { cnt, cbmRate: nextCbmRate, label: `Custom (${cnt || '?'}/CBM)` };
    }
    const found = AAC_BLOCK_PRESETS.find((p) => p.key === key) || AAC_BLOCK_PRESETS[1];
    return { cnt: found.pcsPerCbm, cbmRate: nextCbmRate, label: `${found.sizeName} (${found.pcsPerCbm}/CBM)` };
  };

  const computeRowRate = (cbmRate, cnt) => {
    if (cbmRate <= 0) return 0;
    if (isCbmStockUnit) return Number(cbmRate.toFixed(2));
    return cnt > 0 ? Number((cbmRate / cnt).toFixed(6)) : 0;
  };

  const buildDimNote = (pcsVal, cbmVal, label, cbmRate, source) => {
    const p = Number(pcsVal);
    const c = Number(cbmVal);
    if (!(p > 0 && c > 0)) return '';
    const rateTag = cbmRate > 0 ? ` @ ₹${cbmRate.toLocaleString('en-IN')}/CBM` : '';
    return source === 'pcs'
      ? `${p} pcs · ${label} (${Number(c.toFixed(4))} CBM${rateTag})`
      : `${Number(c.toFixed(4))} CBM · ${p} pcs (${label}${rateTag})`;
  };

  const applyFromCbm = (rawCbm, nextState = {}) => {
    const { cnt, cbmRate, label } = resolveContext(nextState);
    const nextRowRate = computeRowRate(cbmRate, cnt);
    const hasExplicitRateEdit = Object.prototype.hasOwnProperty.call(nextState, 'blockCbmRate');
    const ratePatch =
      nextRowRate > 0
        ? { [rateField]: nextRowRate }
        : hasExplicitRateEdit
        ? { [rateField]: '' }
        : {};

    if (rawCbm === '' || rawCbm === null || rawCbm === undefined) {
      onApply({
        ...nextState,
        blockCbm: '',
        blockPcs: '',
        blockLastEdited: 'cbm',
        quantity: '',
        ...ratePatch,
        dimensionNote: '',
      });
      return;
    }

    const cbmNum = Math.max(0, Number(rawCbm));
    const storedCbm = cbmNum > 0 ? Number(cbmNum.toFixed(6)) : 0;
    const computedPcs = cnt > 0 && cbmNum > 0 ? Number((cbmNum * cnt).toFixed(2)) : '';
    const nextQty = isCbmStockUnit ? (storedCbm > 0 ? storedCbm : '') : (computedPcs !== '' ? computedPcs : '');

    onApply({
      ...nextState,
      blockCbm: String(rawCbm),
      blockPcs: computedPcs !== '' ? String(computedPcs) : '',
      blockLastEdited: 'cbm',
      quantity: nextQty,
      ...ratePatch,
      dimensionNote: buildDimNote(computedPcs, storedCbm, label, cbmRate, 'cbm'),
    });
  };

  const applyFromPcs = (rawPcs, nextState = {}) => {
    const { cnt, cbmRate, label } = resolveContext(nextState);
    const nextRowRate = computeRowRate(cbmRate, cnt);
    const hasExplicitRateEdit = Object.prototype.hasOwnProperty.call(nextState, 'blockCbmRate');
    const ratePatch =
      nextRowRate > 0
        ? { [rateField]: nextRowRate }
        : hasExplicitRateEdit
        ? { [rateField]: '' }
        : {};

    if (rawPcs === '' || rawPcs === null || rawPcs === undefined) {
      onApply({
        ...nextState,
        blockPcs: '',
        blockCbm: '',
        blockLastEdited: 'pcs',
        quantity: '',
        ...ratePatch,
        dimensionNote: '',
      });
      return;
    }

    const pcsNum = Math.max(0, Number(rawPcs));
    const computedCbm = cnt > 0 && pcsNum > 0 ? Number((pcsNum / cnt).toFixed(6)) : 0;
    const nextQty = isCbmStockUnit ? (computedCbm > 0 ? computedCbm : '') : (pcsNum > 0 ? pcsNum : '');

    onApply({
      ...nextState,
      blockPcs: String(rawPcs),
      blockCbm: computedCbm > 0 ? String(Number(computedCbm.toFixed(4))) : '',
      blockLastEdited: 'pcs',
      quantity: nextQty,
      ...ratePatch,
      dimensionNote: buildDimNote(pcsNum, computedCbm, label, cbmRate, 'pcs'),
    });
  };

  const handleSizeOrRateChange = (nextState) => {
    if ((item.blockLastEdited || 'cbm') === 'pcs' && currentPcsDisplay !== '') {
      applyFromPcs(currentPcsDisplay, nextState);
    } else if (currentCbmDisplay !== '') {
      applyFromCbm(currentCbmDisplay, nextState);
    } else {
      const { cnt, cbmRate } = resolveContext(nextState);
      const nextRowRate = computeRowRate(cbmRate, cnt);
      const hasExplicitRateEdit = Object.prototype.hasOwnProperty.call(nextState, 'blockCbmRate');
      onApply({
        ...nextState,
        ...(nextRowRate > 0
          ? { [rateField]: nextRowRate }
          : hasExplicitRateEdit
          ? { [rateField]: '' }
          : {}),
      });
    }
  };

  const effectiveLineTotal =
    Number(currentCbmDisplay) > 0 && cbmRateNum > 0
      ? Number(((Number(currentCbmDisplay)) * cbmRateNum).toFixed(2))
      : Number(currentPcsDisplay) > 0 && perPiecePrice > 0
      ? Number((Number(currentPcsDisplay) * perPiecePrice).toFixed(2))
      : 0;

  return (
    <div
      style={{
        marginBottom: 12,
        padding: '12px 14px',
        borderRadius: 10,
        background: '#ecfdf5',
        border: '1px solid #a7f3d0',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 6,
          marginBottom: 8,
        }}
      >
        <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#065f46', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <Blocks size={13} /> Block Converter (CBM ↔ Loose Pieces)
        </span>
        {pcsPerCbm > 0 && (
          <span style={{ fontSize: '0.71rem', fontWeight: 700, color: '#047857' }}>
            1 CBM = {pcsPerCbm} pcs
            {perPiecePrice > 0 ? ` · ₹${cbmRateNum.toLocaleString('en-IN')} ÷ ${pcsPerCbm} = ${fmtMoney(perPiecePrice)}/pc` : ''}
          </span>
        )}
      </div>

      {/* Block Size Presets (3, 4, 5, 6, 8, 10) */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 10 }}>
        {AAC_BLOCK_PRESETS.map((p) => {
          const active = presetKey === p.key;
          return (
            <button
              key={p.key}
              type="button"
              disabled={disabled}
              onClick={() =>
                handleSizeOrRateChange({
                  blockPreset: p.key,
                  blockPcsPerCbm: String(p.pcsPerCbm),
                })
              }
              style={{
                padding: '4px 9px',
                fontSize: '0.71rem',
                fontWeight: 700,
                borderRadius: 6,
                cursor: disabled ? 'not-allowed' : 'pointer',
                border: active ? '1.5px solid #059669' : '1px solid #a7f3d0',
                background: active ? '#059669' : '#ffffff',
                color: active ? '#ffffff' : '#065f46',
              }}
            >
              {p.label}
            </button>
          );
        })}
        <button
          type="button"
          disabled={disabled}
          onClick={() =>
            handleSizeOrRateChange({
              blockPreset: 'custom',
              blockPcsPerCbm: item.blockPcsPerCbm || '40',
            })
          }
          style={{
            padding: '4px 9px',
            fontSize: '0.71rem',
            fontWeight: 700,
            borderRadius: 6,
            cursor: disabled ? 'not-allowed' : 'pointer',
            border: presetKey === 'custom' ? '1.5px solid #059669' : '1px solid #a7f3d0',
            background: presetKey === 'custom' ? '#059669' : '#ffffff',
            color: presetKey === 'custom' ? '#ffffff' : '#065f46',
          }}
        >
          Custom
        </button>
      </div>

      {presetKey === 'custom' && (
        <div style={{ maxWidth: 200, marginBottom: 10 }}>
          <label className="input-label" style={{ fontSize: '0.68rem', color: '#065f46' }}>
            Blocks per 1 CBM
          </label>
          <input
            className="input-field"
            type="number"
            min="1"
            step="any"
            disabled={disabled}
            placeholder="e.g. 40"
            value={item.blockPcsPerCbm || ''}
            onChange={(e) =>
              handleSizeOrRateChange({
                blockPreset: 'custom',
                blockPcsPerCbm: e.target.value,
              })
            }
            style={{ padding: '6px 9px', fontWeight: 700, background: '#ffffff' }}
          />
        </div>
      )}

      {/* CBM Rate + Two-way Conversion Inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
        <div className="sm:col-span-3">
          <label className="input-label" style={{ fontSize: '0.7rem', color: '#065f46' }}>
            Rate / CBM (₹)
          </label>
          <input
            className="input-field"
            type="number"
            min="0"
            step="any"
            disabled={disabled}
            placeholder="3950"
            value={cbmRateRaw}
            onChange={(e) => handleSizeOrRateChange({ blockCbmRate: e.target.value })}
            style={{ fontWeight: 700, borderColor: '#6ee7b7', background: '#ffffff' }}
          />
        </div>

        <div className="sm:col-span-4">
          <label className="input-label" style={{ fontSize: '0.7rem', color: '#065f46' }}>
            CBM (Cubic Meter Qty)
          </label>
          <input
            className="input-field"
            type="number"
            min="0"
            step="any"
            disabled={disabled}
            placeholder="e.g. 10"
            value={currentCbmDisplay}
            onChange={(e) => applyFromCbm(e.target.value)}
            style={{ fontWeight: 700, borderColor: '#6ee7b7', background: '#ffffff' }}
          />
        </div>

        <div className="hidden sm:flex sm:col-span-1 items-center justify-center pb-2.5" style={{ color: '#059669' }}>
          <ArrowLeftRight size={16} />
        </div>

        <div className="sm:col-span-4">
          <label className="input-label" style={{ fontSize: '0.7rem', color: '#065f46' }}>
            Loose Pieces (Blocks)
          </label>
          <input
            className="input-field"
            type="number"
            min="0"
            step="any"
            disabled={disabled}
            placeholder="e.g. 25"
            value={currentPcsDisplay}
            onChange={(e) => applyFromPcs(e.target.value)}
            style={{ fontWeight: 700, borderColor: '#6ee7b7', background: '#ffffff' }}
          />
        </div>
      </div>

      {Number(item.quantity || 0) > 0 && Number(currentPcsDisplay || 0) > 0 && (
        <div style={{ marginTop: 8, fontSize: '0.76rem', fontWeight: 700, color: '#065f46' }}>
          {mode === 'purchase' ? 'Receiving:' : 'Estimated Price:'}{' '}
          <span style={{ color: '#047857' }}>
            {Number(currentPcsDisplay)} pcs × {perPiecePrice > 0 ? fmtMoney(perPiecePrice) : 'Rate/pc'}
            {effectiveLineTotal > 0 ? ` = ${fmtMoney(effectiveLineTotal)}` : ''}
          </span>{' '}
          <span style={{ color: '#065f46', fontWeight: 600 }}>
            ({currentCbmDisplay ? Number(Number(currentCbmDisplay).toFixed(4)) : Number(Number(item.quantity).toFixed(4))} CBM · {sizeLabel})
          </span>
        </div>
      )}
    </div>
  );
}
