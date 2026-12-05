import express from 'express';
import Product from '../models/model.product.js';
import Sale from '../models/model.sale.js';
import authMiddleware from '../middleware/middleware.auth.js';

const router = express.Router();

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

// POST /api/sales — Record a sale (supports inventory items, permanent price update, and unlisted items)
router.post('/', authMiddleware, async (req, res) => {
  try {
    const {
      customerName,
      customerPhone,
      items,
      paymentMode,
      paymentStatus,
      amountPaid,
      note,
    } = req.body;

    if (!items || items.length === 0) {
      return res.status(400).json({ message: 'At least one item is required.' });
    }

    const saleItems = [];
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

        // Indigenous products have no stock limit & no stock deduction
        if (!product.isIndigenous && product.totalStock < qty) {
          return res.status(400).json({
            message: `Insufficient stock for ${product.name}. Available: ${product.totalStock}`,
          });
        }

        const price = Number(item.sellingPrice ?? product.sellingPrice ?? 0);
        const costPerUnit = product.isIndigenous ? 0 : Number(product.purchasePrice || 0);
        const lineRevenue = qty * price;
        const lineCost = qty * costPerUnit;
        const useGst = item.gstIncluded !== undefined ? Boolean(item.gstIncluded) : Boolean(product.gstIncluded);
        const useGstRate = item.gstRate !== undefined ? Number(item.gstRate) : Number(product.gstRate || 0);
        const gstInfo = computeInclusiveGst(lineRevenue, useGst, useGstRate);

        subtotal += lineRevenue;
        totalCost += lineCost;
        totalTaxableAmount += gstInfo.taxableAmount;
        totalGstAmount += gstInfo.gstAmount;

        if (!product.isIndigenous) {
          product.totalStock -= qty;
        }
        // Permanently update selling price in Inventory only if explicitly requested
        if (item.updatePricePermanently === true && !isNaN(price) && price >= 0) {
          product.sellingPrice = price;
        }
        await product.save();

        saleItems.push({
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
          profit: lineRevenue - lineCost,
        });
      } else {
        // Unlisted / Custom Item (not yet in Inventory)
        const customName = String(item.productName || '').trim();
        if (!customName) {
          return res.status(400).json({ message: 'Product name is required for unlisted item.' });
        }

        const price = Number(item.sellingPrice || 0);
        const lineRevenue = qty * price;
        const gstInfo = computeInclusiveGst(lineRevenue, Boolean(item.gstIncluded), Number(item.gstRate || 0));

        subtotal += lineRevenue;
        totalTaxableAmount += gstInfo.taxableAmount;
        totalGstAmount += gstInfo.gstAmount;

        saleItems.push({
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
        });
      }
    }

    const totalAmount = subtotal;
    const totalProfit = totalAmount - totalCost;
    const paid =
      paymentStatus === 'Pending'
        ? 0
        : amountPaid !== undefined && amountPaid !== ''
        ? Number(amountPaid)
        : totalAmount;

    const sale = new Sale({
      customerName: customerName || 'Walk-in Customer',
      customerPhone: customerPhone || '',
      items: saleItems,
      subtotal,
      totalAmount,
      totalTaxableAmount: Number(totalTaxableAmount.toFixed(2)),
      totalGstAmount: Number(totalGstAmount.toFixed(2)),
      totalCost,
      totalProfit,
      paymentMode: paymentMode || 'Cash',
      paymentStatus: paymentStatus || 'Paid',
      amountPaid: paid,
      amountDue: Math.max(0, totalAmount - paid),
      note: note || '',
    });

    await sale.save();
    res.status(201).json({ message: 'Sale recorded.', sale });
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
    sale.totalProfit = sale.totalAmount - sale.totalCost;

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
      if (startDate) query.saleDate.$gte = new Date(startDate);
      if (endDate) query.saleDate.$lte = new Date(endDate);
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
