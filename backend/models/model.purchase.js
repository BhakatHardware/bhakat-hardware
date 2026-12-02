import mongoose from 'mongoose';

const purchaseItemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  productName: { type: String, required: true },
  productSku: { type: String, default: '' },
  unit: { type: String, default: 'pcs' },
  quantity: { type: Number, required: true, min: 0.01 },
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
  discount: { type: Number, default: 0 },
  shippingCost: { type: Number, default: 0 },
  totalAmount: { type: Number, required: true, default: 0 },

  paymentMode: {
    type: String,
    enum: ['Cash', 'UPI', 'Credit', 'Bank Transfer', 'Cheque', 'Other'],
    default: 'Cash',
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

// Auto-generate purchase number
purchaseSchema.pre('save', async function () {
  if (!this.purchaseNumber) {
    const count = await mongoose.model('Purchase').countDocuments();
    const date = new Date();
    const year = date.getFullYear().toString().slice(-2);
    const month = String(date.getMonth() + 1).padStart(2, '0');
    this.purchaseNumber = `PUR-${year}${month}-${String(count + 1).padStart(4, '0')}`;
  }
});

export default mongoose.model('Purchase', purchaseSchema);
