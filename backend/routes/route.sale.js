import express from 'express';
import Product from '../models/model.product.js';
import Sale from '../models/model.sale.js';
import Cashflow from '../models/model.cashflow.js';
import authMiddleware from '../middleware/middleware.auth.js';

const router = express.Router();

const normalizeExtraCharges = (raw) => {
  const packingAmt =
    raw?.packing?.enabled !== false
      ? Math.max(0, Number(Number(raw?.packing?.amount || 0).toFixed(2)))
      : 0;
  const deliveryAmt =
    raw?.delivery?.enabled !== false
      ? Math.max(0, Number(Number(raw?.delivery?.amount || 0).toFixed(2)))
      : 0;
  const otherAmt =
    raw?.other?.enabled !== false
      ? Math.max(0, Number(Number(raw?.other?.amount || 0).toFixed(2)))
      : 0;
  const otherLabel = String(raw?.other?.label || 'Other').trim() || 'Other';
  const total = Number((packingAmt + deliveryAmt + otherAmt).toFixed(2));

  return {
    packing: { enabled: packingAmt > 0, amount: packingAmt },
    delivery: { enabled: deliveryAmt > 0, amount: deliveryAmt },
    other: { enabled: otherAmt > 0, label: otherLabel, amount: otherAmt },
    total,
  };
};

const computeSaleSummary = ({
  subtotal,
  extraChargesTotal,
  discount,
  roundOff,
  totalTaxableAmount,
  totalGstAmount,
  totalCost,
}) => {
  const sub = Number(Number(subtotal || 0).toFixed(2));
  const extra = Math.max(0, Number(Number(extraChargesTotal || 0).toFixed(2)));
  const discountAmt = Math.min(sub + extra, Math.max(0, Number(discount || 0)));
  const roundOffNum = Number(Number(roundOff || 0).toFixed(2));
  const totalAmount = Number(Math.max(0, sub + extra - discountAmt + roundOffNum).toFixed(2));
  // Keep extra pass-through charges (packing/delivery/other) in bill total without inflating item profit
  const totalProfit = Number((totalAmount - extra - Number(totalCost || 0)).toFixed(2));

  let finalTaxable = Number(totalTaxableAmount || 0);
  let finalGst = Number(totalGstAmount || 0);
  const itemsNetAfterDisc = Math.max(0, totalAmount - extra);
  if (itemsNetAfterDisc !== sub && sub > 0 && finalGst > 0) {
    const ratio = Math.max(0, itemsNetAfterDisc / sub);
    finalTaxable = Number((finalTaxable * ratio).toFixed(2));
    finalGst = Number((finalGst * ratio).toFixed(2));
  }

  return {
    subtotal: sub,
    discountAmt: Number(discountAmt.toFixed(2)),
    roundOffNum,
    totalAmount,
    totalProfit,
    totalTaxableAmount: Number(finalTaxable.toFixed(2)),
    totalGstAmount: Number(finalGst.toFixed(2)),
  };
};

const computeInclusiveGst = (lineRevenue, gstIncluded, gstRate) => {
  const rev = Number(lineRevenue || 0);
  const rate = gstIncluded ? Math.max(0, Number(gstRate) || 0) : 0;
  if (!gstIncluded || rate <= 0 || rev <= 0) {
    return {
      gstIncluded: false,
      gstRate: 0,
      taxableAmount: Number(rev.toFixed(2)),
      gstAmount: 0,
    };
  }
  const taxable = Number((rev / (1 + rate / 100)).toFixed(2));
  const gst = Number((rev - taxable).toFixed(2));
  return {
    gstIncluded: true,
    gstRate: rate,
    taxableAmount: taxable,
    gstAmount: gst,
  };
};

const buildPaymentSettlement = ({
  paymentStatus,
  payLater,
  amountPaid,
  cashGiven,
  changeReturned,
  amountPayableToCustomer,
  netPayableAfterCredit,
}) => {
  const hasGiven = cashGiven !== undefined && cashGiven !== '' && cashGiven !== null;
  const given = hasGiven ? Math.max(0, Number(cashGiven)) : null;
  const returned =
    changeReturned !== undefined && changeReturned !== '' && changeReturned !== null
      ? Math.max(0, Number(changeReturned))
      : 0;

  let paid;
  if (given !== null) {
    paid = Math.max(0, Number((given - returned).toFixed(2)));
  } else if (paymentStatus === 'Pending') {
    paid = 0;
  } else if (amountPaid !== undefined && amountPaid !== '') {
    paid = Math.max(0, Number(amountPaid));
  } else {
    paid = netPayableAfterCredit;
  }

  let status = paymentStatus || 'Paid';
  if (given !== null) {
    status = paid >= netPayableAfterCredit ? 'Paid' : paid === 0 ? 'Pending' : 'Partial';
  } else if (status === 'Partial' && paid >= netPayableAfterCredit) {
    status = 'Paid';
  }

  const due = status === 'Paid' ? 0 : Math.max(0, Number((netPayableAfterCredit - paid).toFixed(2)));
  const excessPaid = paid > netPayableAfterCredit ? Number((paid - netPayableAfterCredit).toFixed(2)) : 0;
  const shopPayable =
    given !== null
      ? excessPaid
      : Number(amountPayableToCustomer) > 0
      ? Number(Number(amountPayableToCustomer).toFixed(2))
      : excessPaid;
  const isPayLater = Boolean(payLater) || status === 'Pending' || (status === 'Partial' && due > 0);
  return {
    status,
    paid,
    due,
    shopPayable,
    isPayLater,
    cashGivenVal: given ?? 0,
    changeReturnedVal: given !== null ? returned : 0,
  };
};

const buildInventorySaleItem = (product, item, qty) => {
  const price = Number(item.sellingPrice ?? product.sellingPrice ?? 0);
  const costPerUnit = product.isIndigenous ? 0 : Number(product.purchasePrice || 0);
  const lineRevenue = Number((qty * price).toFixed(2));
  const lineCost = Number((qty * costPerUnit).toFixed(2));
  const useGst = item.gstIncluded !== undefined ? Boolean(item.gstIncluded) : Boolean(product.gstIncluded);
  const useGstRate = item.gstRate !== undefined ? Number(item.gstRate) : Number(product.gstRate || 0);
  const gstInfo = computeInclusiveGst(lineRevenue, useGst, useGstRate);

  return {
    lineRevenue,
    lineCost,
    gstInfo,
    doc: {
      product: product._id,
      productName: product.name,
      productSku: product.sku || '',
      unit: product.unit || 'pcs',
      dimensionNote: item.dimensionNote ? String(item.dimensionNote).trim() : '',
      quantity: qty,
      sellingPrice: price,
      purchasePrice: costPerUnit,
      isUnlisted: false,
      isRecordedInInventory: true,
      gstIncluded: gstInfo.gstIncluded,
      gstRate: gstInfo.gstRate,
      taxableAmount: gstInfo.taxableAmount,
      gstAmount: gstInfo.gstAmount,
      totalRevenue: lineRevenue,
      totalCost: lineCost,
      profit: Number((lineRevenue - lineCost).toFixed(2)),
    },
  };
};

const buildUnlistedSaleItem = (item, qty) => {
  const customName = String(item.productName || '').trim();
  const price = Number(item.sellingPrice || 0);
  const lineRevenue = Number((qty * price).toFixed(2));
  const gstInfo = computeInclusiveGst(lineRevenue, Boolean(item.gstIncluded), Number(item.gstRate || 0));

  return {
    lineRevenue,
    gstInfo,
    doc: {
      product: null,
      productName: customName,
      productSku: 'UNLISTED',
      unit: item.unit || 'pcs',
      dimensionNote: item.dimensionNote ? String(item.dimensionNote).trim() : '',
      quantity: qty,
      sellingPrice: price,
      purchasePrice: 0,
      isUnlisted: true,
      isRecordedInInventory: false,
      gstIncluded: gstInfo.gstIncluded,
      gstRate: gstInfo.gstRate,
      taxableAmount: gstInfo.taxableAmount,
      gstAmount: gstInfo.gstAmount,
      totalRevenue: lineRevenue,
      totalCost: 0,
      profit: lineRevenue,
    },
  };
};

const collectNegativeStockAlerts = (productsIterable) => {
  const seen = new Map();
  for (const prod of productsIterable) {
    if (!prod || prod.isIndigenous) continue;
    const stock = Number(prod.totalStock || 0);
    if (stock < 0) {
      seen.set(prod._id.toString(), {
        productId: prod._id,
        productName: prod.name,
        sku: prod.sku || '',
        unit: prod.unit || 'pcs',
        newStock: stock,
      });
    }
  }
  return Array.from(seen.values());
};

// POST /api/sales — Record a sale (supports inventory items, permanent price update, unlisted items, and negative stock sales)
router.post('/', authMiddleware, async (req, res) => {
  try {
    const {
      customerName,
      customerPhone,
      customerAddress,
      items,
      extraCharges,
      discount,
      roundOff,
      appliedCreditSaleId,
      appliedStoreCredit,
      paymentMode,
      cashBox,
      paymentStatus,
      payLater,
      cashGiven,
      changeReturned,
      amountPaid,
      amountPayableToCustomer,
      customerBalanceNote,
      note,
      saleDate,
    } = req.body;

    if (!items || items.length === 0) {
      return res.status(400).json({ message: 'At least one item is required.' });
    }

    const saleItems = [];
    const touchedProducts = new Map();
    let subtotal = 0;
    let totalCost = 0;
    let totalTaxableAmount = 0;
    let totalGstAmount = 0;

    for (const item of items) {
      const qty = Number(item.quantity);
      if (!qty || qty <= 0 || isNaN(qty)) {
        return res.status(400).json({ message: `Valid quantity required for ${item.productName || 'item'}.` });
      }

      if (item.productId) {
        // Standard Inventory Product (or Indigenous self-manufactured product)
        const product = await Product.findById(item.productId);
        if (!product) {
          return res.status(404).json({ message: `Product ${item.productId} not found.` });
        }

        const built = buildInventorySaleItem(product, item, qty);
        subtotal += built.lineRevenue;
        totalCost += built.lineCost;
        totalTaxableAmount += built.gstInfo.taxableAmount;
        totalGstAmount += built.gstInfo.gstAmount;

        // Allow selling out-of-stock items into negative stock
        if (!product.isIndigenous) {
          product.totalStock = Number((Number(product.totalStock || 0) - qty).toFixed(4));
        }
        // Permanently update selling price in Inventory only if explicitly requested
        if (item.updatePricePermanently === true && !isNaN(built.doc.sellingPrice) && built.doc.sellingPrice >= 0) {
          product.sellingPrice = built.doc.sellingPrice;
        }
        await product.save();
        touchedProducts.set(product._id.toString(), product);

        saleItems.push(built.doc);
      } else {
        // Unlisted / Custom Item (not yet in Inventory)
        if (!String(item.productName || '').trim()) {
          return res.status(400).json({ message: 'Product name is required for unlisted item.' });
        }

        const built = buildUnlistedSaleItem(item, qty);
        subtotal += built.lineRevenue;
        totalTaxableAmount += built.gstInfo.taxableAmount;
        totalGstAmount += built.gstInfo.gstAmount;
        saleItems.push(built.doc);
      }
    }

    const normalizedExtra = normalizeExtraCharges(extraCharges);
    const {
      subtotal: finalSubtotal,
      discountAmt,
      roundOffNum,
      totalAmount,
      totalProfit,
      totalTaxableAmount: finalTaxableAmount,
      totalGstAmount: finalGstAmount,
    } = computeSaleSummary({
      subtotal,
      extraChargesTotal: normalizedExtra.total,
      discount,
      roundOff,
      totalTaxableAmount,
      totalGstAmount,
      totalCost,
    });

    // Apply existing store credit from an earlier return/replacement bill if selected
    let creditUsed = 0;
    let creditInvoice = '';
    if (appliedCreditSaleId && Number(appliedStoreCredit) > 0) {
      const sourceSale = await Sale.findById(appliedCreditSaleId);
      if (sourceSale && Number(sourceSale.storeCreditBalance) > 0) {
        const usable = Math.min(
          Number(sourceSale.storeCreditBalance),
          Number(appliedStoreCredit),
          totalAmount
        );
        if (usable > 0) {
          creditUsed = Number(usable.toFixed(2));
          creditInvoice = sourceSale.invoiceNumber || '';
          sourceSale.storeCreditBalance = Number(
            Math.max(0, Number(sourceSale.storeCreditBalance) - creditUsed).toFixed(2)
          );
          sourceSale.replacements.push({
            date: new Date(),
            note: `Redeemed ₹${creditUsed} on new bill for ${customerName || sourceSale.customerName}`,
            returnedValue: 0,
            replacementValue: totalAmount,
            extraPaid: 0,
            creditIssued: 0,
            creditRedeemed: creditUsed,
          });
          await sourceSale.save();
        }
      }
    }

    const netPayableAfterCredit = Number(Math.max(0, totalAmount - creditUsed).toFixed(2));

    const { status, paid, due, shopPayable, isPayLater, cashGivenVal, changeReturnedVal } = buildPaymentSettlement({
      paymentStatus,
      payLater,
      amountPaid,
      cashGiven,
      changeReturned,
      amountPayableToCustomer,
      netPayableAfterCredit,
    });

    const sale = new Sale({
      customerName: customerName?.trim() || 'Walk-in Customer',
      customerPhone: customerPhone?.trim() || '',
      customerAddress: customerAddress?.trim() || '',
      items: saleItems,
      subtotal: finalSubtotal,
      extraCharges: normalizedExtra,
      discount: discountAmt,
      roundOff: roundOffNum,
      appliedStoreCredit: creditUsed,
      appliedCreditInvoice: creditInvoice,
      totalAmount,
      totalTaxableAmount: finalTaxableAmount,
      totalGstAmount: finalGstAmount,
      totalCost: Number(totalCost.toFixed(2)),
      totalProfit,
      paymentMode: paymentMode || 'Cash',
      cashBox: cashBox === 'manager' ? 'manager' : 'owner',
      paymentStatus: status,
      payLater: isPayLater,
      cashGiven: cashGivenVal,
      changeReturned: changeReturnedVal,
      amountPaid: paid,
      amountDue: due,
      amountPayableToCustomer: shopPayable,
      customerBalanceNote: customerBalanceNote?.trim() || '',
      note: note || '',
      ...(saleDate ? { saleDate: new Date(saleDate) } : {}),
    });

    await sale.save();
    const negativeStockAlerts = collectNegativeStockAlerts(touchedProducts.values());
    res.status(201).json({ message: 'Sale recorded.', sale, negativeStockAlerts });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// POST /api/sales/:saleId/resolve-unlisted/:itemId — Record an unlisted sold item into Inventory
router.post('/:saleId/resolve-unlisted/:itemId', authMiddleware, async (req, res) => {
  try {
    const { saleId, itemId } = req.params;
    const {
      existingProductId,
      name,
      category,
      unit,
      size,
      location,
      purchasePrice,
      sellingPrice,
      totalStock,
      gstIncluded,
      gstRate,
      dismissOnly,
    } = req.body;

    const sale = await Sale.findById(saleId);
    if (!sale) return res.status(404).json({ message: 'Sale not found.' });

    const saleItem = sale.items.id(itemId);
    if (!saleItem) return res.status(404).json({ message: 'Sale item not found.' });

    if (dismissOnly) {
      saleItem.isRecordedInInventory = true;
      await sale.save();
      return res.json({ message: 'Marked as recorded.', sale });
    }

    let linkedProduct = null;

    if (existingProductId) {
      linkedProduct = await Product.findById(existingProductId);
      if (!linkedProduct) return res.status(404).json({ message: 'Selected product not found.' });
    } else {
      const prodName = String(name || saleItem.productName || '').trim();
      const prodUnit = String(unit || saleItem.unit || 'pcs').trim();
      if (!prodName) return res.status(400).json({ message: 'Product name is required.' });
      if (!prodUnit) return res.status(400).json({ message: 'Product unit is required.' });

      const prodHasGst = gstIncluded !== undefined ? Boolean(gstIncluded) : Boolean(saleItem.gstIncluded);
      const prodGstRate = prodHasGst ? Math.max(0, Number(gstRate ?? saleItem.gstRate ?? 0) || 0) : 0;

      linkedProduct = new Product({
        name: prodName,
        category: (category && category.trim()) || 'General Hardware',
        size: size?.trim() || '',
        unit: prodUnit,
        location: location?.trim() || '',
        purchasePrice: purchasePrice !== undefined && purchasePrice !== '' ? Number(purchasePrice) : 0,
        sellingPrice: sellingPrice !== undefined && sellingPrice !== '' ? Number(sellingPrice) : Number(saleItem.sellingPrice || 0),
        gstIncluded: prodHasGst,
        gstRate: prodGstRate,
        totalStock: totalStock !== undefined && totalStock !== '' ? Math.max(0, Number(totalStock)) : 0,
      });
      await linkedProduct.save();
    }

    // Link sale item to the product and recalculate cost/profit
    const costPerUnit = Number(linkedProduct.purchasePrice || 0);
    saleItem.product = linkedProduct._id;
    saleItem.productName = linkedProduct.name;
    saleItem.productSku = linkedProduct.sku || '';
    saleItem.unit = linkedProduct.unit || 'pcs';
    saleItem.purchasePrice = costPerUnit;
    saleItem.totalCost = saleItem.quantity * costPerUnit;
    saleItem.profit = saleItem.totalRevenue - saleItem.totalCost;
    saleItem.isRecordedInInventory = true;

    sale.totalCost = sale.items.reduce((s, it) => s + Number(it.totalCost || 0), 0);
    sale.totalProfit = Number((Number(sale.totalAmount || 0) - Number(sale.extraCharges?.total || 0) - sale.totalCost).toFixed(2));

    await sale.save();
    res.json({ message: 'Item recorded in Inventory & linked to sale!', product: linkedProduct, sale });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// GET /api/sales — List all sales
router.get('/', authMiddleware, async (req, res) => {
  try {
    const { page = 1, limit = 30, startDate, endDate, paymentStatus } = req.query;
    const query = {};

    if (startDate || endDate) {
      query.saleDate = {};
      if (startDate) {
        const s = new Date(startDate);
        s.setHours(0, 0, 0, 0);
        query.saleDate.$gte = s;
      }
      if (endDate) {
        const e = new Date(endDate);
        e.setHours(23, 59, 59, 999);
        query.saleDate.$lte = e;
      }
    }
    if (paymentStatus) query.paymentStatus = paymentStatus;

    const sales = await Sale.find(query)
      .sort({ saleDate: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));

    const total = await Sale.countDocuments(query);
    res.json({ sales, total, page: Number(page), pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// GET /api/sales/popular-products — Sales frequency & total qty sold per product (for counter POS ranking)
router.get('/popular-products', authMiddleware, async (req, res) => {
  try {
    const rows = await Sale.aggregate([
      { $unwind: '$items' },
      { $match: { 'items.product': { $ne: null } } },
      {
        $group: {
          _id: '$items.product',
          timesSold: { $sum: 1 },
          totalQtySold: { $sum: '$items.quantity' },
        },
      },
    ]);
    const stats = {};
    for (const r of rows) {
      stats[String(r._id)] = {
        timesSold: Number(r.timesSold || 0),
        totalQtySold: Number(r.totalQtySold || 0),
      };
    }
    res.json(stats);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// GET /api/sales/store-credits — List sales that have unredeemed customer store credit balance
router.get('/store-credits', authMiddleware, async (req, res) => {
  try {
    const credits = await Sale.find({ storeCreditBalance: { $gt: 0 } })
      .select('invoiceNumber customerName customerPhone customerAddress storeCreditBalance saleDate')
      .sort({ saleDate: -1 });
    res.json(credits);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// POST /api/sales/:id/replacement — Process Return / Exchange / Store Credit Redemption (no cash refund)
router.post('/:id/replacement', authMiddleware, async (req, res) => {
  try {
    const {
      returnedItems = [],
      replacementItems = [],
      extraPaymentMode = 'Cash',
      extraCashBox = 'owner',
      extraPayLater = false,
      note = '',
    } = req.body;

    const sale = await Sale.findById(req.params.id);
    if (!sale) return res.status(404).json({ message: 'Sale not found.' });

    const returnedSummary = [];
    let returnedValue = 0;
    let returnedCostReduction = 0;

    for (const r of returnedItems) {
      const qty = Number(r.quantity || 0);
      if (qty <= 0) continue;
      const saleItem = sale.items.id(r.saleItemId);
      if (!saleItem) {
        return res.status(404).json({ message: 'Returned line item not found on this invoice.' });
      }
      const alreadyReturned = Number(saleItem.returnedQuantity || 0);
      const returnable = Number(saleItem.quantity || 0) - alreadyReturned;
      if (qty > returnable + 0.0001) {
        return res.status(400).json({
          message: `Cannot return ${qty} ${saleItem.unit} of "${saleItem.productName}". Remaining returnable: ${returnable}.`,
        });
      }

      saleItem.returnedQuantity = Number((alreadyReturned + qty).toFixed(4));
      const amt = Number((qty * Number(saleItem.sellingPrice || 0)).toFixed(2));
      returnedValue = Number((returnedValue + amt).toFixed(2));

      const shouldRestock = r.restock !== false;
      if (shouldRestock && saleItem.product) {
        const prod = await Product.findById(saleItem.product);
        if (prod && !prod.isIndigenous) {
          prod.totalStock = Number((Number(prod.totalStock || 0) + qty).toFixed(4));
          await prod.save();
          returnedCostReduction += qty * Number(saleItem.purchasePrice || 0);
        }
      }

      returnedSummary.push({
        productName: saleItem.productName,
        unit: saleItem.unit || 'pcs',
        quantity: qty,
        rate: Number(saleItem.sellingPrice || 0),
        amount: amt,
        restocked: shouldRestock,
      });
    }

    const replacementSummary = [];
    const touchedRepProducts = new Map();
    let replacementValue = 0;
    let replacementCostAdded = 0;

    for (const rep of replacementItems) {
      const qty = Number(rep.quantity || 0);
      if (qty <= 0) continue;
      const rate = Number(rep.sellingPrice || 0);
      const amt = Number((qty * rate).toFixed(2));

      if (rep.productId) {
        const prod = await Product.findById(rep.productId);
        if (!prod) return res.status(404).json({ message: `Replacement product ${rep.productId} not found.` });
        if (!prod.isIndigenous) {
          prod.totalStock = Number((Number(prod.totalStock || 0) - qty).toFixed(4));
          await prod.save();
          touchedRepProducts.set(prod._id.toString(), prod);
        }
        const costPerUnit = prod.isIndigenous ? 0 : Number(prod.purchasePrice || 0);
        const lineCost = Number((qty * costPerUnit).toFixed(2));
        const gstInfo = computeInclusiveGst(amt, Boolean(prod.gstIncluded), Number(prod.gstRate || 0));

        sale.items.push({
          product: prod._id,
          productName: prod.name,
          productSku: prod.sku || '',
          unit: prod.unit || 'pcs',
          quantity: qty,
          sellingPrice: rate,
          purchasePrice: costPerUnit,
          isUnlisted: false,
          isRecordedInInventory: true,
          isReplacement: true,
          gstIncluded: gstInfo.gstIncluded,
          gstRate: gstInfo.gstRate,
          taxableAmount: gstInfo.taxableAmount,
          gstAmount: gstInfo.gstAmount,
          totalRevenue: amt,
          totalCost: lineCost,
          profit: Number((amt - lineCost).toFixed(2)),
        });

        replacementCostAdded += lineCost;
        replacementSummary.push({
          productName: prod.name,
          unit: prod.unit || 'pcs',
          quantity: qty,
          rate,
          amount: amt,
        });
      } else {
        const customName = String(rep.productName || '').trim();
        if (!customName) return res.status(400).json({ message: 'Replacement item name is required.' });
        sale.items.push({
          product: null,
          productName: customName,
          productSku: 'UNLISTED',
          unit: rep.unit || 'pcs',
          quantity: qty,
          sellingPrice: rate,
          purchasePrice: 0,
          isUnlisted: true,
          isRecordedInInventory: false,
          isReplacement: true,
          totalRevenue: amt,
          totalCost: 0,
          profit: amt,
        });
        replacementSummary.push({
          productName: customName,
          unit: rep.unit || 'pcs',
          quantity: qty,
          rate,
          amount: amt,
        });
      }

      replacementValue = Number((replacementValue + amt).toFixed(2));
    }

    if (returnedSummary.length === 0 && replacementSummary.length === 0) {
      return res.status(400).json({ message: 'Select at least one item to return or replace.' });
    }

    // Balance math (No cash refund policy: excess return credit stays on customer's name)
    const existingCredit = Number(sale.storeCreditBalance || 0);
    const availableCredit = Number((existingCredit + returnedValue).toFixed(2));

    let newCreditBalance = 0;
    let creditRedeemed = 0;
    let creditIssued = 0;
    let extraOwed = 0;
    let extraPaidNow = 0;
    let extraDueLater = 0;

    if (replacementValue <= availableCredit) {
      newCreditBalance = Number((availableCredit - replacementValue).toFixed(2));
      if (replacementValue > returnedValue) {
        creditRedeemed = Number((replacementValue - returnedValue).toFixed(2));
      } else if (returnedValue > replacementValue) {
        creditIssued = Number((returnedValue - replacementValue).toFixed(2));
      }
    } else {
      creditRedeemed = existingCredit;
      newCreditBalance = 0;
      extraOwed = Number((replacementValue - availableCredit).toFixed(2));
      if (extraPayLater) {
        extraDueLater = extraOwed;
      } else {
        extraPaidNow = extraOwed;
      }
    }

    sale.storeCreditBalance = newCreditBalance;
    if (extraOwed > 0) {
      sale.subtotal = Number((Number(sale.subtotal || 0) + extraOwed).toFixed(2));
      sale.totalAmount = Number((Number(sale.totalAmount || 0) + extraOwed).toFixed(2));
      sale.amountPaid = Number((Number(sale.amountPaid || 0) + extraPaidNow).toFixed(2));
      sale.amountDue = Number((Number(sale.amountDue || 0) + extraDueLater).toFixed(2));
      if (extraDueLater > 0) {
        sale.payLater = true;
        sale.paymentStatus = Number(sale.amountPaid || 0) > 0 ? 'Partial' : 'Pending';
      }
    }

    sale.totalCost = Number(Math.max(0, Number(sale.totalCost || 0) - returnedCostReduction + replacementCostAdded).toFixed(2));
    sale.totalProfit = Number((Number(sale.totalAmount || 0) - Number(sale.extraCharges?.total || 0) - sale.totalCost).toFixed(2));

    sale.replacements.push({
      date: new Date(),
      note: note?.trim() || '',
      returnedItems: returnedSummary,
      replacementItems: replacementSummary,
      returnedValue,
      replacementValue,
      extraPaid: extraPaidNow,
      extraPaymentMode: extraPaymentMode || 'Cash',
      extraCashBox: extraCashBox === 'manager' ? 'manager' : 'owner',
      creditIssued,
      creditRedeemed,
    });

    await sale.save();

    // If extra cash was paid on a later date than the original saleDate, log Cash In for today's Cashflow
    if (extraPaidNow > 0 && extraPaymentMode === 'Cash') {
      const sDate = new Date(sale.saleDate || sale.createdAt);
      const today = new Date();
      const sameDay =
        sDate.getFullYear() === today.getFullYear() &&
        sDate.getMonth() === today.getMonth() &&
        sDate.getDate() === today.getDate();
      if (!sameDay) {
        await new Cashflow({
          type: 'Cash In',
          cashBox: extraCashBox === 'manager' ? 'manager' : 'owner',
          direction: 'in',
          amount: extraPaidNow,
          title: `Replacement Extra Cash (${sale.invoiceNumber})`,
          note: `Customer ${sale.customerName || ''} paid extra during exchange`,
          entryDate: today,
        }).save();
      }
    }

    const negativeStockAlerts = collectNegativeStockAlerts(touchedRepProducts.values());
    res.json({ message: 'Return & replacement recorded!', sale, negativeStockAlerts });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// POST /api/sales/:id/settle — Collect customer Pay-Later due OR settle shop's payable balance to customer
router.post('/:id/settle', authMiddleware, async (req, res) => {
  try {
    const { action = 'collect_due', amount, paymentMode = 'Cash', cashBox = 'owner', note = '' } = req.body;
    const payAmt = Number(amount || 0);
    if (!payAmt || payAmt <= 0 || isNaN(payAmt)) {
      return res.status(400).json({ message: 'Enter a valid amount greater than 0.' });
    }

    const sale = await Sale.findById(req.params.id);
    if (!sale) return res.status(404).json({ message: 'Sale not found.' });

    const today = new Date();
    const sDate = new Date(sale.saleDate || sale.createdAt);
    const sameDay =
      sDate.getFullYear() === today.getFullYear() &&
      sDate.getMonth() === today.getMonth() &&
      sDate.getDate() === today.getDate();

    if (action === 'collect_due') {
      const due = Number(sale.amountDue || 0);
      if (due <= 0) return res.status(400).json({ message: 'No pending due on this bill.' });
      const collected = Number(Math.min(due, payAmt).toFixed(2));
      sale.amountPaid = Number((Number(sale.amountPaid || 0) + collected).toFixed(2));
      sale.amountDue = Number(Math.max(0, due - collected).toFixed(2));
      sale.paymentStatus = sale.amountDue === 0 ? 'Paid' : 'Partial';
      if (sale.amountDue === 0) sale.payLater = false;
      if (note?.trim()) {
        sale.customerBalanceNote = [sale.customerBalanceNote, `Collected ${collected}: ${note.trim()}`].filter(Boolean).join(' | ');
      }
      await sale.save();

      if (paymentMode === 'Cash' && !sameDay) {
        await new Cashflow({
          type: 'Cash In',
          cashBox: cashBox === 'manager' ? 'manager' : 'owner',
          direction: 'in',
          amount: collected,
          title: `Bill Due Collected (${sale.invoiceNumber})`,
          note: `Customer: ${sale.customerName || 'Walk-in'}${note ? ` · ${note.trim()}` : ''}`,
          entryDate: today,
        }).save();
      }
      return res.json({ message: `Collected ₹${collected} from ${sale.customerName}!`, sale });
    }

    if (action === 'pay_customer') {
      const payable = Number(sale.amountPayableToCustomer || 0);
      if (payable <= 0) return res.status(400).json({ message: 'No customer payable amount on this bill.' });
      const paidBack = Number(Math.min(payable, payAmt).toFixed(2));
      sale.amountPayableToCustomer = Number(Math.max(0, payable - paidBack).toFixed(2));
      if (note?.trim()) {
        sale.customerBalanceNote = [sale.customerBalanceNote, `Paid customer ${paidBack}: ${note.trim()}`].filter(Boolean).join(' | ');
      }
      await sale.save();

      if (paymentMode === 'Cash') {
        await new Cashflow({
          type: 'Cash Out',
          cashBox: cashBox === 'manager' ? 'manager' : 'owner',
          direction: 'out',
          amount: paidBack,
          title: `Paid Customer Balance (${sale.invoiceNumber})`,
          note: `Customer: ${sale.customerName || 'Walk-in'}${note ? ` · ${note.trim()}` : ''}`,
          entryDate: today,
        }).save();
      }
      return res.json({ message: `Settled ₹${paidBack} to ${sale.customerName}!`, sale });
    }

    return res.status(400).json({ message: 'Invalid settlement action.' });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// PUT /api/sales/:id — Edit an existing sale & reconcile inventory stock safely
router.put('/:id', authMiddleware, async (req, res) => {
  try {
    const existingSale = await Sale.findById(req.params.id);
    if (!existingSale) return res.status(404).json({ message: 'Sale not found.' });

    const {
      customerName,
      customerPhone,
      customerAddress,
      items,
      extraCharges,
      discount,
      roundOff,
      paymentMode,
      cashBox,
      paymentStatus,
      payLater,
      cashGiven,
      changeReturned,
      amountPaid,
      amountPayableToCustomer,
      customerBalanceNote,
      note,
      saleDate,
    } = req.body;

    const hasExchange =
      (Array.isArray(existingSale.replacements) && existingSale.replacements.length > 0) ||
      existingSale.items.some((it) => it.isReplacement || Number(it.returnedQuantity) > 0);

    if (hasExchange) {
      // For bills that already have return/exchange logs, preserve items & bill totals while allowing payment/customer/note edits
      const creditUsed = Number(existingSale.appliedStoreCredit || 0);
      const netPayableAfterCredit = Number(Math.max(0, Number(existingSale.totalAmount || 0) - creditUsed).toFixed(2));
      const { status, paid, due, shopPayable, isPayLater, cashGivenVal, changeReturnedVal } = buildPaymentSettlement({
        paymentStatus,
        payLater,
        amountPaid,
        cashGiven,
        changeReturned,
        amountPayableToCustomer,
        netPayableAfterCredit,
      });

      existingSale.customerName = customerName?.trim() || 'Walk-in Customer';
      existingSale.customerPhone = customerPhone?.trim() || '';
      existingSale.customerAddress =
        customerAddress !== undefined ? String(customerAddress || '').trim() : existingSale.customerAddress || '';
      existingSale.paymentMode = paymentMode || existingSale.paymentMode || 'Cash';
      existingSale.cashBox = cashBox ? (cashBox === 'manager' ? 'manager' : 'owner') : existingSale.cashBox || 'owner';
      existingSale.paymentStatus = status;
      existingSale.payLater = isPayLater;
      existingSale.cashGiven = cashGivenVal;
      existingSale.changeReturned = changeReturnedVal;
      existingSale.amountPaid = paid;
      existingSale.amountDue = due;
      existingSale.amountPayableToCustomer = shopPayable;
      existingSale.customerBalanceNote = customerBalanceNote?.trim() || '';
      existingSale.note = note !== undefined ? String(note) : existingSale.note;
      if (saleDate) existingSale.saleDate = new Date(saleDate);

      await existingSale.save();
      return res.json({
        message: 'Sale details updated (exchange items preserved).',
        sale: existingSale,
      });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'At least one item is required.' });
    }

    // Track old non-indigenous inventory quantities already deducted by this bill
    const oldQtyByProduct = new Map();
    for (const oldItem of existingSale.items) {
      if (oldItem.product) {
        const pid = oldItem.product.toString();
        oldQtyByProduct.set(pid, (oldQtyByProduct.get(pid) || 0) + Number(oldItem.quantity || 0));
      }
    }

    const newQtyByProduct = new Map();
    const allProductIds = new Set(oldQtyByProduct.keys());

    for (const item of items) {
      const qty = Number(item.quantity);
      if (!qty || qty <= 0 || isNaN(qty)) {
        return res.status(400).json({ message: `Valid quantity required for ${item.productName || 'item'}.` });
      }
      if (item.productId) {
        const pid = String(item.productId);
        allProductIds.add(pid);
        newQtyByProduct.set(pid, (newQtyByProduct.get(pid) || 0) + qty);
      } else if (!String(item.productName || '').trim()) {
        return res.status(400).json({ message: 'Product name is required for unlisted item.' });
      }
    }

    const productDocs = await Product.find({ _id: { $in: Array.from(allProductIds) } });
    const productMap = new Map(productDocs.map((p) => [p._id.toString(), p]));

    for (const pid of newQtyByProduct.keys()) {
      const product = productMap.get(pid);
      if (!product) {
        return res.status(404).json({ message: `Product ${pid} not found.` });
      }
    }

    const nextItems = [];
    let subtotal = 0;
    let totalCost = 0;
    let totalTaxableAmount = 0;
    let totalGstAmount = 0;

    for (const item of items) {
      const qty = Number(item.quantity);
      if (item.productId) {
        const product = productMap.get(String(item.productId));
        const built = buildInventorySaleItem(product, item, qty);
        subtotal += built.lineRevenue;
        totalCost += built.lineCost;
        totalTaxableAmount += built.gstInfo.taxableAmount;
        totalGstAmount += built.gstInfo.gstAmount;
        nextItems.push(built.doc);
      } else {
        const built = buildUnlistedSaleItem(item, qty);
        subtotal += built.lineRevenue;
        totalTaxableAmount += built.gstInfo.taxableAmount;
        totalGstAmount += built.gstInfo.gstAmount;
        nextItems.push(built.doc);
      }
    }

    const normalizedExtra = normalizeExtraCharges(extraCharges);
    const {
      subtotal: finalSubtotal,
      discountAmt,
      roundOffNum,
      totalAmount,
      totalProfit,
      totalTaxableAmount: finalTaxableAmount,
      totalGstAmount: finalGstAmount,
    } = computeSaleSummary({
      subtotal,
      extraChargesTotal: normalizedExtra.total,
      discount,
      roundOff,
      totalTaxableAmount,
      totalGstAmount,
      totalCost,
    });
    const existingCreditUsed = Number(existingSale.appliedStoreCredit || 0);

    if (existingCreditUsed > totalAmount) {
      return res.status(400).json({
        message: `Bill total (₹${totalAmount}) cannot be less than redeemed store credit (₹${existingCreditUsed}).`,
      });
    }

    // Apply net inventory stock delta (allowing negative stock) & optional permanent selling price updates
    const touchedEditProducts = new Map();
    for (const pid of allProductIds) {
      const product = productMap.get(pid);
      if (!product) continue;
      const oldQty = oldQtyByProduct.get(pid) || 0;
      const newQty = newQtyByProduct.get(pid) || 0;
      let dirty = false;

      if (!product.isIndigenous && newQty !== oldQty) {
        product.totalStock = Number((Number(product.totalStock || 0) + oldQty - newQty).toFixed(4));
        dirty = true;
      }
      const priceUpdateItem = items.find(
        (i) => i.productId && String(i.productId) === pid && i.updatePricePermanently === true
      );
      if (priceUpdateItem && !isNaN(Number(priceUpdateItem.sellingPrice)) && Number(priceUpdateItem.sellingPrice) >= 0) {
        product.sellingPrice = Number(priceUpdateItem.sellingPrice);
        dirty = true;
      }
      if (dirty) await product.save();
      if (newQty > 0) touchedEditProducts.set(pid, product);
    }

    const netPayableAfterCredit = Number(Math.max(0, totalAmount - existingCreditUsed).toFixed(2));
    const { status, paid, due, shopPayable, isPayLater, cashGivenVal, changeReturnedVal } = buildPaymentSettlement({
      paymentStatus,
      payLater,
      amountPaid,
      cashGiven,
      changeReturned,
      amountPayableToCustomer,
      netPayableAfterCredit,
    });

    existingSale.customerName = customerName?.trim() || 'Walk-in Customer';
    existingSale.customerPhone = customerPhone?.trim() || '';
    existingSale.customerAddress =
      customerAddress !== undefined ? String(customerAddress || '').trim() : existingSale.customerAddress || '';
    existingSale.items = nextItems;
    existingSale.subtotal = finalSubtotal;
    existingSale.extraCharges = normalizedExtra;
    existingSale.discount = discountAmt;
    existingSale.roundOff = roundOffNum;
    existingSale.totalAmount = totalAmount;
    existingSale.totalTaxableAmount = finalTaxableAmount;
    existingSale.totalGstAmount = finalGstAmount;
    existingSale.totalCost = Number(totalCost.toFixed(2));
    existingSale.totalProfit = totalProfit;
    existingSale.paymentMode = paymentMode || 'Cash';
    existingSale.cashBox = cashBox === 'manager' ? 'manager' : 'owner';
    existingSale.paymentStatus = status;
    existingSale.payLater = isPayLater;
    existingSale.cashGiven = cashGivenVal;
    existingSale.changeReturned = changeReturnedVal;
    existingSale.amountPaid = paid;
    existingSale.amountDue = due;
    existingSale.amountPayableToCustomer = shopPayable;
    existingSale.customerBalanceNote = customerBalanceNote?.trim() || '';
    existingSale.note = note !== undefined ? String(note) : '';
    if (saleDate) existingSale.saleDate = new Date(saleDate);

    await existingSale.save();
    const negativeStockAlerts = collectNegativeStockAlerts(touchedEditProducts.values());
    res.json({ message: 'Sale updated & inventory synced.', sale: existingSale, negativeStockAlerts });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// GET /api/sales/:id
router.get('/:id', authMiddleware, async (req, res) => {
  try {
    const sale = await Sale.findById(req.params.id).populate('items.product', 'name sku');
    if (!sale) return res.status(404).json({ message: 'Sale not found.' });
    res.json(sale);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// GET /api/sales/product/:productId — Get sales history for a product
router.get('/product/:productId', authMiddleware, async (req, res) => {
  try {
    const sales = await Sale.find({ 'items.product': req.params.productId })
      .sort({ saleDate: -1 });

    const history = sales.map(sale => {
      const item = sale.items.find(i => i.product && i.product.toString() === req.params.productId);
      if (!item) return null;
      return {
        saleId: sale._id,
        invoiceNumber: sale.invoiceNumber,
        saleDate: sale.saleDate,
        customerName: sale.customerName,
        quantity: item.quantity,
        sellingPrice: item.sellingPrice,
        profit: item.profit,
      };
    }).filter(Boolean);

    res.json(history);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

export default router;
