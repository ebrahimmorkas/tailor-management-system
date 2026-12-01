import mongoose from 'mongoose';

// One document per vendor (tenant). A request is matched to its vendor by the
// hostname it arrives on (middlewares/vendorDetection.js), so `domain` must be
// exactly that hostname: no "https://", no port, no trailing slash.
// www.example.com and example.com are different vendors - redirect www to the
// bare domain at the web server.
const vendorSchema = new mongoose.Schema({
  domain: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  isActive: {
    type: Boolean,
    default: true
  },
  isDeleted: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

export default mongoose.model('Vendor', vendorSchema);
