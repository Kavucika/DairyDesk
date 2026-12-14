import mongoose from 'mongoose';

export const ADJUSTMENT_ENTITY_TYPES = [
  'opening-balance',
  'daily-sale',
  'payment',
  'bill',
];

// Append-only correction record. This is the ONLY way finalized figures change:
// the original transaction or bill is never rewritten. An adjustment carries
// both the original and corrected values (or a signed delta in paise), the
// reason, who made it and when - a full audit trail.
const adjustmentSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
    entityType: { type: String, enum: ADJUSTMENT_ENTITY_TYPES, required: true },
    entityId: { type: mongoose.Schema.Types.ObjectId, default: null },
    // Month the adjustment takes effect in (YYYY-MM style fields).
    effectiveMonth: { type: Number, required: true, min: 1, max: 12 },
    effectiveYear: { type: Number, required: true },
    originalValuePaise: { type: Number, default: null },
    correctedValuePaise: { type: Number, default: null },
    deltaPaise: { type: Number, required: true },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

adjustmentSchema.index({ customer: 1, effectiveYear: 1, effectiveMonth: 1 });

adjustmentSchema.methods.toJSONView = function toJSONView() {
  return {
    id: this._id.toString(),
    customerId: this.customer.toString(),
    entityType: this.entityType,
    entityId: this.entityId ? this.entityId.toString() : null,
    effectiveMonth: this.effectiveMonth,
    effectiveYear: this.effectiveYear,
    originalValuePaise: this.originalValuePaise,
    correctedValuePaise: this.correctedValuePaise,
    deltaPaise: this.deltaPaise,
    reason: this.reason,
    createdBy: this.createdBy.toString(),
    createdAt: this.createdAt,
  };
};

export const Adjustment = mongoose.model('Adjustment', adjustmentSchema);
