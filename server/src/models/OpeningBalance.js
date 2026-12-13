import mongoose from 'mongoose';

// Immutable record of the balance a customer owed before DairyDesk took over.
// It is created once, with the customer, and is NEVER edited or deleted.
// Corrections are made only through Adjustment records (see Adjustment.js).
const openingBalanceSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
    amountPaise: { type: Number, required: true },
    // The month this balance belongs to: it becomes the opening outstanding
    // of the customer's first bill, counted exactly once.
    effectiveMonth: { type: Number, required: true, min: 1, max: 12 },
    effectiveYear: { type: Number, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

// Exactly one opening balance per customer.
openingBalanceSchema.index({ customer: 1 }, { unique: true });

export const OpeningBalance = mongoose.model('OpeningBalance', openingBalanceSchema);
