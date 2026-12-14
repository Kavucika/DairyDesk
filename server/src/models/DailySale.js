import mongoose from 'mongoose';

// One record per customer per date (unique index enforces this).
// Quantities are integer milli-litres; amount is derived from quantity x ratePaise.
// ratePaise is a snapshot of the customer's rate when the entry was saved;
// later rate changes never modify this record's rate.
const dailySaleSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
    // India calendar date, YYYY-MM-DD.
    date: { type: String, required: true },
    morningMilliLitres: { type: Number, required: true, min: 0 },
    eveningMilliLitres: { type: Number, required: true, min: 0 },
    ratePaise: { type: Number, required: true, min: 0 },
  },
  { timestamps: true }
);

dailySaleSchema.index({ customer: 1, date: 1 }, { unique: true });
dailySaleSchema.index({ date: 1 });

dailySaleSchema.methods.toJSONView = function toJSONView() {
  const totalMl = this.morningMilliLitres + this.eveningMilliLitres;
  return {
    id: this._id.toString(),
    customerId: this.customer.toString(),
    date: this.date,
    morningMilliLitres: this.morningMilliLitres,
    eveningMilliLitres: this.eveningMilliLitres,
    totalMilliLitres: totalMl,
    ratePaise: this.ratePaise,
    amountPaise: Math.round((totalMl * this.ratePaise) / 1000),
  };
};

export const DailySale = mongoose.model('DailySale', dailySaleSchema);
