import mongoose from 'mongoose';

const customerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    mobile: { type: String, required: true, trim: true, maxlength: 20 },
    // Current applicable rate. Integer paise per litre. Historical sales keep
    // their own snapshot, so changing this never rewrites history.
    milkRatePaise: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
    loginEnabled: { type: Boolean, default: true },
    // The customer's authentication User document (one-to-one).
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

customerSchema.index({ mobile: 1 }, { unique: true });

customerSchema.methods.toJSONView = function toJSONView() {
  return {
    id: this._id.toString(),
    name: this.name,
    mobile: this.mobile,
    milkRatePaise: this.milkRatePaise,
    status: this.status,
    loginEnabled: this.loginEnabled,
    hasLogin: Boolean(this.userId),
    createdAt: this.createdAt,
  };
};

export const Customer = mongoose.model('Customer', customerSchema);
