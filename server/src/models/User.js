import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const SALT_ROUNDS = 12;

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    // Owner logs in with email; customers log in with mobile.
    email: { type: String, trim: true, lowercase: true, sparse: true },
    mobile: { type: String, trim: true, sparse: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['owner', 'customer'], required: true },
    // For customers only: the business record this login belongs to.
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null },
    loginEnabled: { type: Boolean, default: true },
  },
  { timestamps: true }
);

userSchema.methods.setPassword = async function setPassword(plain) {
  this.passwordHash = await bcrypt.hash(plain, SALT_ROUNDS);
};

userSchema.methods.verifyPassword = async function verifyPassword(plain) {
  if (!plain || !this.passwordHash) return false;
  return bcrypt.compare(plain, this.passwordHash);
};

userSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email || null,
    mobile: this.mobile || null,
    role: this.role,
    customerId: this.customerId ? this.customerId.toString() : null,
    loginEnabled: this.loginEnabled,
  };
};

export const User = mongoose.model('User', userSchema);
