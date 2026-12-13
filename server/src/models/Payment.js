import mongoose from 'mongoose';

export const PAYMENT_METHODS = ['Cash', 'UPI', 'Bank Transfer'];

// A payment is an individual, preserved transaction. It is never edited or
// deleted; corrections are Adjustment records. Excess over the outstanding
// amount simply becomes customer credit through the billing derivation.
const paymentSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
    amountPaise: { type: Number, required: true, min: 1 },
    // India calendar date, YYYY-MM-DD. The payment counts only in its own month.
    date: { type: String, required: true },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    remarks: { type: String, trim: true, maxlength: 200, default: '' },
    // Idempotency key of the bulk submission that created this payment.
    bulkRequestId: { type: String, required: true },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

// A resubmitted bulk payload can never create a second payment for the same customer.
paymentSchema.index({ bulkRequestId: 1, customer: 1 }, { unique: true });
paymentSchema.index({ customer: 1, date: 1 });
paymentSchema.index({ date: 1 });

paymentSchema.methods.toJSONView = function toJSONView() {
  return {
    id: this._id.toString(),
    customerId: this.customer.toString(),
    amountPaise: this.amountPaise,
    date: this.date,
    method: this.method,
    remarks: this.remarks || '',
    createdAt: this.createdAt,
  };
};

export const Payment = mongoose.model('Payment', paymentSchema);
