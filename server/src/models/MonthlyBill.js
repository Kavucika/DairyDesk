import mongoose from 'mongoose';

// One bill per customer per month (unique index). Bills are generated as
// "pending" by the month-end batch and become official only when the owner
// finalizes them. A finalized bill is never modified - corrections are
// Adjustment records that take effect in a later month.
const monthlyBillSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true },
    openingOutstandingPaise: { type: Number, required: true },
    milkChargesPaise: { type: Number, required: true, min: 0 },
    paymentsPaise: { type: Number, required: true, min: 0 },
    // Opening + Charges - Payments. Negative means the customer has credit.
    closingOutstandingPaise: { type: Number, required: true },
    status: { type: String, enum: ['pending', 'finalized'], default: 'pending', index: true },
    generatedAt: { type: Date, default: Date.now },
    finalizedAt: { type: Date, default: null },
    finalizedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

monthlyBillSchema.index({ customer: 1, month: 1, year: 1 }, { unique: true });
monthlyBillSchema.index({ month: 1, year: 1, status: 1 });

monthlyBillSchema.methods.toJSONView = function toJSONView(customer) {
  return {
    id: this._id.toString(),
    customerId: this.customer.toString(),
    customerName: customer ? customer.name : null,
    month: this.month,
    year: this.year,
    openingOutstandingPaise: this.openingOutstandingPaise,
    milkChargesPaise: this.milkChargesPaise,
    paymentsPaise: this.paymentsPaise,
    closingOutstandingPaise: this.closingOutstandingPaise,
    isCredit: this.closingOutstandingPaise < 0,
    status: this.status,
    generatedAt: this.generatedAt,
    finalizedAt: this.finalizedAt,
  };
};

export const MonthlyBill = mongoose.model('MonthlyBill', monthlyBillSchema);
