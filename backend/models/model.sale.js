import mongoose from 'mongoose';

// Individual line items in a sale
const saleItemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: false, default: null },
  productName: { type: String, required: true },
  productSku: { type: String, default: '' },
  unit: { type: String, default: 'pcs' },
  dimensionNote: { type: String, default: '' }, // e.g., "4ft x 3ft (1 pc)" or "10x6x2.5 ft"
  quantity: { type: Number, required: true },
  sellingPrice: { type: Number, required: true },  // price at time of sale
  purchasePrice: { type: Number, default: 0 },    // cost per unit at time of sale

  // Unlisted item tracking (sold when not yet in inventory)
  isUnlisted: { type: Boolean, default: false },
  isRecordedInInventory: { type: Boolean, default: true },

  // Inclusive GST details (when sellingPrice includes GST)
  gstIncluded: { type: Boolean, default: false },
  gstRate: { type: Number, default: 0 },
  taxableAmount: { type: Number, default: 0 },
  gstAmount: { type: Number, default: 0 },

  // Return & replacement tracking
  returnedQuantity: { type: Number, default: 0 },
  isReplacement: { type: Boolean, default: false },

  // Computed profit for this line item
  totalRevenue: { type: Number, required: true },
  totalCost: { type: Number, default: 0 },
  profit: { type: Number, default: 0 },
});

const replacementRecordSchema = new mongoose.Schema({
  date: { type: Date, default: Date.now },
  note: { type: String, default: '', trim: true },
  returnedItems: [{
    productName: String,
    unit: String,
    quantity: Number,
    rate: Number,
    amount: Number,
    restocked: { type: Boolean, default: true },
  }],
  replacementItems: [{
    productName: String,
    unit: String,
    quantity: Number,
    rate: Number,
    amount: Number,
  }],
  returnedValue: { type: Number, default: 0 },
  replacementValue: { type: Number, default: 0 },
  extraPaid: { type: Number, default: 0 },
  extraPaymentMode: { type: String, default: 'Cash' },
  extraCashBox: { type: String, enum: ['owner', 'manager'], default: 'owner' },
  creditIssued: { type: Number, default: 0 },
  creditRedeemed: { type: Number, default: 0 },
});

const saleSchema = new mongoose.Schema({
  invoiceNumber: { type: String, unique: true },
  customerName: { type: String, default: 'Walk-in Customer' },
  customerPhone: { type: String, default: '' },
  customerAddress: { type: String, default: '', trim: true },
  items: [saleItemSchema],

  // Totals
  subtotal: { type: Number, required: true },
  extraCharges: {
    packing: {
      enabled: { type: Boolean, default: false },
      amount: { type: Number, default: 0 },
    },
    delivery: {
      enabled: { type: Boolean, default: false },
      amount: { type: Number, default: 0 },
    },
    other: {
      enabled: { type: Boolean, default: false },
      label: { type: String, default: 'Other', trim: true },
      amount: { type: Number, default: 0 },
    },
    total: { type: Number, default: 0 },
  },
  discount: { type: Number, default: 0 },
  roundOff: { type: Number, default: 0 },
  totalAmount: { type: Number, required: true },
  totalTaxableAmount: { type: Number, default: 0 },
  totalGstAmount: { type: Number, default: 0 },
  totalCost: { type: Number, default: 0 },
  totalProfit: { type: Number, default: 0 },

  paymentMode: {
    type: String,
    enum: ['Cash', 'UPI', 'Credit', 'Cheque', 'Other'],
    default: 'Cash'
  },
  cashBox: {
    type: String,
    enum: ['owner', 'manager'],
    default: 'owner'
  },
  paymentStatus: {
    type: String,
    enum: ['Paid', 'Partial', 'Pending'],
    default: 'Paid'
  },
  payLater: { type: Boolean, default: false },
  cashGiven: { type: Number, default: 0 },
  changeReturned: { type: Number, default: 0 },
  amountPaid: { type: Number, default: 0 },
  amountDue: { type: Number, default: 0 },
  amountPayableToCustomer: { type: Number, default: 0 },
  customerBalanceNote: { type: String, default: '', trim: true },

  // No-cash-refund exchange / store credit carried on customer's name
  storeCreditBalance: { type: Number, default: 0 },
  appliedStoreCredit: { type: Number, default: 0 },
  appliedCreditInvoice: { type: String, default: '' },
  replacements: [replacementRecordSchema],

  note: { type: String, default: '' },
  saleDate: { type: Date, default: Date.now },
}, { timestamps: true });

// Auto-generate unique invoice number
saleSchema.pre('save', async function () {
  if (!this.invoiceNumber) {
    const SaleModel = mongoose.model('Sale');
    let count = await SaleModel.countDocuments();
    const date = new Date();
    const year = date.getFullYear().toString().slice(-2);
    const month = String(date.getMonth() + 1).padStart(2, '0');
    let candidate = `BH-${year}${month}-${String(count + 1).padStart(4, '0')}`;
    while (await SaleModel.exists({ invoiceNumber: candidate })) {
      count++;
      candidate = `BH-${year}${month}-${String(count + 1).padStart(4, '0')}`;
    }
    this.invoiceNumber = candidate;
  }
});

export default mongoose.model('Sale', saleSchema);
