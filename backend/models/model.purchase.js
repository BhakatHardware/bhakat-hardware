import mongoose from 'mongoose';

const purchaseItemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  productName: { type: String, required: true },
  productSku: { type: String, default: '' },
  unit: { type: String, default: 'pcs' },
  dimensionNote: { type: String, default: '' },
  quantity: { type: Number, required: true, min: 0.0001 },
  purchasePrice: { type: Number, required: true, min: 0 },
  sellingPrice: { type: Number },
  totalCost: { type: Number, required: true, min: 0 },
});

const purchaseSchema = new mongoose.Schema({
  purchaseNumber: { type: String, unique: true },
  supplierName: { type: String, default: 'Walk-in Supplier', trim: true },
  supplierPhone: { type: String, default: '', trim: true },
  supplierInvoiceNo: { type: String, default: '', trim: true },
  items: [purchaseItemSchema],

  // Totals
  subtotal: { type: Number, required: true, default: 0 },
  shippingCost: { type: Number, default: 0 },
  totalAmount: { type: Number, required: true, default: 0 },

  paymentMode: {
    type: String,
    enum: ['Cash', 'UPI', 'Credit', 'Bank Transfer', 'Cheque', 'Other'],
    default: 'Cash',
  },
  cashBox: {
    type: String,
    enum: ['owner', 'manager'],
    default: 'owner',
  },
  paymentStatus: {
    type: String,
    enum: ['Paid', 'Partial', 'Pending'],
    default: 'Paid',
  },
  amountPaid: { type: Number, default: 0 },
  amountDue: { type: Number, default: 0 },

  note: { type: String, default: '' },
  purchaseDate: { type: Date, default: Date.now },
}, { timestamps: true });

// Auto-generate unique purchase number
purchaseSchema.pre('save', async function () {
  if (!this.purchaseNumber) {
    const PurchaseModel = mongoose.model('Purchase');
    let count = await PurchaseModel.countDocuments();
    const date = new Date();
    const year = date.getFullYear().toString().slice(-2);
    const month = String(date.getMonth() + 1).padStart(2, '0');
    let candidate = `PUR-${year}${month}-${String(count + 1).padStart(4, '0')}`;
    while (await PurchaseModel.exists({ purchaseNumber: candidate })) {
      count++;
      candidate = `PUR-${year}${month}-${String(count + 1).padStart(4, '0')}`;
    }
    this.purchaseNumber = candidate;
  }
});

export default mongoose.model('Purchase', purchaseSchema);
