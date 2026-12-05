import mongoose from 'mongoose';

const productSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  category: {
    type: String,
    default: 'General Hardware',
    trim: true,
  },
  subCategory: { type: String, default: '' },
  size: { type: String, default: '' },           // e.g., "3/4 inch", "2mm"
  unit: { type: String, required: true, default: 'pcs', trim: true },        // pcs, kg, meter, bag, etc. (mandatory)
  location: { type: String, default: '', trim: true }, // optional shelf/rack/godown location
  isIndigenous: { type: Boolean, default: false }, // self-manufactured: no stock/purchase tracking, sold by rate & qty
  purchasePrice: { type: Number, default: 0 },   // purchase/cost price per unit (can change anytime)
  sellingPrice: { type: Number, default: 0 },    // selling price per unit (GST-inclusive when gstIncluded is true)
  gstIncluded: { type: Boolean, default: false }, // whether sellingPrice already includes GST
  gstRate: { type: Number, default: 0 },         // GST slab percentage (e.g. 5, 12, 18, 28)
  totalStock: { type: Number, default: 0 },      // stock quantity in hand
  avgPurchasePrice: { type: Number, default: 0 }, // synced with purchasePrice for backward compatibility
  description: { type: String, default: '' },
  imageUrl: { type: String, default: '' },
  isActive: { type: Boolean, default: true },
  sku: { type: String, unique: true, sparse: true },
}, { timestamps: true });

// Keep avgPurchasePrice in sync with purchasePrice
productSchema.pre('save', function () {
  if (this.purchasePrice !== undefined) {
    this.avgPurchasePrice = this.purchasePrice;
  }
});

// Auto-generate unique SKU
productSchema.pre('save', async function () {
  if (!this.sku) {
    const ProductModel = mongoose.model('Product');
    const prefix = (this.category || 'GE').slice(0, 2).toUpperCase();
    let count = await ProductModel.countDocuments();
    let candidate = `${prefix}-${String(count + 1).padStart(4, '0')}`;
    while (await ProductModel.exists({ sku: candidate })) {
      count++;
      candidate = `${prefix}-${String(count + 1).padStart(4, '0')}`;
    }
    this.sku = candidate;
  }
});

export default mongoose.model('Product', productSchema);
