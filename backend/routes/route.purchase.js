import express from 'express';
import Product from '../models/model.product.js';
import Purchase from '../models/model.purchase.js';
import authMiddleware from '../middleware/middleware.auth.js';

const router = express.Router();

// POST /api/purchases — Record a purchase and add stock to inventory
router.post('/', authMiddleware, async (req, res) => {
  try {
    const {
      supplierName,
      supplierPhone,
      supplierInvoiceNo,
      items,
      discount = 0,
      shippingCost = 0,
      paymentMode = 'Cash',
      paymentStatus = 'Paid',
      amountPaid,
      note,
      purchaseDate,
    } = req.body;

    if (!items || items.length === 0) {
      return res.status(400).json({ message: 'At least one item is required.' });
    }

    const purchaseItems = [];
    let subtotal = 0;

    for (const item of items) {
      const product = await Product.findById(item.productId);
      if (!product) {
        return res.status(404).json({ message: `Product ${item.productId} not found.` });
      }

      const qty = Number(item.quantity);
      if (!qty || qty <= 0 || isNaN(qty)) {
        return res.status(400).json({ message: `Valid quantity required for ${product.name}.` });
      }

      const costPerUnit = item.purchasePrice !== undefined && item.purchasePrice !== ''
        ? Number(item.purchasePrice)
        : Number(product.purchasePrice || 0);

      const lineCost = qty * costPerUnit;
      subtotal += lineCost;

      // Update inventory stock and latest purchase price (and selling price if provided)
      product.totalStock = (product.totalStock || 0) + qty;
      product.purchasePrice = costPerUnit;
      if (item.sellingPrice !== undefined && item.sellingPrice !== '' && !isNaN(Number(item.sellingPrice))) {
        product.sellingPrice = Number(item.sellingPrice);
      }
      await product.save();

      purchaseItems.push({
        product: product._id,
        productName: product.name,
        productSku: product.sku || '',
        unit: product.unit || 'pcs',
        quantity: qty,
        purchasePrice: costPerUnit,
        sellingPrice: item.sellingPrice !== undefined && item.sellingPrice !== '' ? Number(item.sellingPrice) : product.sellingPrice,
        totalCost: lineCost,
      });
    }

    const disc = Number(discount || 0);
    const ship = Number(shippingCost || 0);
    const totalAmount = Math.max(0, subtotal - disc + ship);

    let paid = totalAmount;
    if (paymentStatus === 'Pending') {
      paid = 0;
    } else if (paymentStatus === 'Partial') {
      paid = Math.min(totalAmount, Math.max(0, Number(amountPaid || 0)));
    } else if (amountPaid !== undefined && amountPaid !== '') {
      paid = Math.min(totalAmount, Math.max(0, Number(amountPaid)));
    }

    const amountDue = Math.max(0, totalAmount - paid);
    const computedStatus = amountDue === 0 ? 'Paid' : paid === 0 ? 'Pending' : 'Partial';

    const purchase = new Purchase({
      supplierName: supplierName?.trim() || 'Walk-in Supplier',
      supplierPhone: supplierPhone?.trim() || '',
      supplierInvoiceNo: supplierInvoiceNo?.trim() || '',
      items: purchaseItems,
      subtotal,
      discount: disc,
      shippingCost: ship,
      totalAmount,
      paymentMode: paymentMode || 'Cash',
      paymentStatus: computedStatus,
      amountPaid: paid,
      amountDue,
      note: note?.trim() || '',
      purchaseDate: purchaseDate ? new Date(purchaseDate) : new Date(),
    });

    await purchase.save();
    res.status(201).json({ message: 'Purchase recorded & inventory updated.', purchase });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// GET /api/purchases — List all purchases with optional filters
router.get('/', authMiddleware, async (req, res) => {
  try {
    const { page = 1, limit = 50, startDate, endDate, paymentStatus, search } = req.query;
    const query = {};

    if (startDate || endDate) {
      query.purchaseDate = {};
      if (startDate) query.purchaseDate.$gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        query.purchaseDate.$lte = end;
      }
    }

    if (paymentStatus) query.paymentStatus = paymentStatus;

    if (search && search.trim()) {
      const s = search.trim();
      query.$or = [
        { purchaseNumber: { $regex: s, $options: 'i' } },
        { supplierName: { $regex: s, $options: 'i' } },
        { supplierInvoiceNo: { $regex: s, $options: 'i' } },
        { 'items.productName': { $regex: s, $options: 'i' } },
      ];
    }

    const purchases = await Purchase.find(query)
      .sort({ purchaseDate: -1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));

    const total = await Purchase.countDocuments(query);

    res.json({ purchases, total, page: Number(page), pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// GET /api/purchases/product/:productId — Get purchase history for a specific product
router.get('/product/:productId', authMiddleware, async (req, res) => {
  try {
    const purchases = await Purchase.find({ 'items.product': req.params.productId })
      .sort({ purchaseDate: -1 });

    const history = purchases.map((p) => {
      const item = p.items.find((i) => i.product.toString() === req.params.productId);
      return {
        purchaseId: p._id,
        purchaseNumber: p.purchaseNumber,
        purchaseDate: p.purchaseDate,
        supplierName: p.supplierName,
        supplierInvoiceNo: p.supplierInvoiceNo,
        quantity: item?.quantity || 0,
        purchasePrice: item?.purchasePrice || 0,
        totalCost: item?.totalCost || 0,
      };
    });

    res.json(history);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// GET /api/purchases/:id — Get single purchase
router.get('/:id', authMiddleware, async (req, res) => {
  try {
    const purchase = await Purchase.findById(req.params.id).populate('items.product', 'name sku unit');
    if (!purchase) return res.status(404).json({ message: 'Purchase not found.' });
    res.json(purchase);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// PUT /api/purchases/:id — Pay due amount on a purchase bill
router.put('/:id', authMiddleware, async (req, res) => {
  try {
    const { addPayment, note } = req.body;
    const purchase = await Purchase.findById(req.params.id);
    if (!purchase) return res.status(404).json({ message: 'Purchase not found.' });

    if (addPayment !== undefined && Number(addPayment) > 0) {
      const payment = Number(addPayment);
      purchase.amountPaid = Math.min(purchase.totalAmount, (purchase.amountPaid || 0) + payment);
      purchase.amountDue = Math.max(0, purchase.totalAmount - purchase.amountPaid);
      purchase.paymentStatus = purchase.amountDue === 0 ? 'Paid' : 'Partial';
    }

    if (note !== undefined) {
      purchase.note = note;
    }

    await purchase.save();
    res.json({ message: 'Purchase payment updated.', purchase });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// DELETE /api/purchases/:id — Delete purchase (optionally revert stock)
router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    const purchase = await Purchase.findById(req.params.id);
    if (!purchase) return res.status(404).json({ message: 'Purchase not found.' });

    if (req.query.revertStock === 'true') {
      for (const item of purchase.items) {
        const product = await Product.findById(item.product);
        if (product) {
          product.totalStock = Math.max(0, (product.totalStock || 0) - item.quantity);
          await product.save();
        }
      }
    }

    await Purchase.findByIdAndDelete(req.params.id);
    res.json({ message: 'Purchase record removed.' });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

export default router;
