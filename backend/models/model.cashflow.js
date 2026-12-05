import mongoose from 'mongoose';

const cashflowSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['Cash In', 'Cash Out', 'Cash Withdraw', 'Cash Deposit'],
    required: true,
  },
  direction: {
    type: String,
    enum: ['in', 'out'],
    required: true,
  },
  amount: {
    type: Number,
    required: true,
    min: 0.01,
  },
  title: {
    type: String,
    trim: true,
    default: '',
  },
  category: {
    type: String,
    enum: ['general', 'worker_permanent', 'worker_temporary'],
    default: 'general',
  },
  workerName: {
    type: String,
    trim: true,
    default: '',
  },
  attendanceType: {
    type: String,
    enum: ['', 'Full Day', 'Half Day', 'Temporary'],
    default: '',
  },
  note: {
    type: String,
    trim: true,
    default: '',
  },
  entryDate: {
    type: Date,
    default: Date.now,
  },
}, { timestamps: true });

export default mongoose.model('Cashflow', cashflowSchema);
