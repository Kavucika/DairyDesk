import mongoose from 'mongoose';

// A customer-reported incorrect milk entry. The customer can only create the
// report; the owner reviews it, corrects the underlying record if needed
// (via an Adjustment for finalized months), and resolves the report.
const customerIssueReportSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
    // The date the customer is reporting about (YYYY-MM-DD, IST).
    reportedDate: { type: String, required: true },
    description: { type: String, required: true, trim: true, maxlength: 1000 },
    status: { type: String, enum: ['Open', 'Resolved'], default: 'Open', index: true },
    resolutionNote: { type: String, trim: true, maxlength: 500, default: '' },
    resolvedAt: { type: Date, default: null },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

customerIssueReportSchema.index({ status: 1, createdAt: -1 });

customerIssueReportSchema.methods.toJSONView = function toJSONView(customer) {
  return {
    id: this._id.toString(),
    customerId: this.customer.toString(),
    customerName: customer ? customer.name : null,
    reportedDate: this.reportedDate,
    description: this.description,
    status: this.status,
    resolutionNote: this.resolutionNote || '',
    submittedAt: this.createdAt,
    resolvedAt: this.resolvedAt,
  };
};

export const CustomerIssueReport = mongoose.model('CustomerIssueReport', customerIssueReportSchema);
