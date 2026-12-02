import bcrypt from 'bcryptjs';
import Vendor from '../src/models/Vendor.js';
import User from '../src/models/User.js';
import { runSeed, getArg } from './seedUtils.js';

// Creates a vendor's admin account (role 'owner'). Run after seedVendor.
//
//   node seeds/seedUser.js --domain=localhost --name="Owner Name" --username=admin
//        --email=owner@example.com --phone=9876543210
//
// The password is NOT passed on the command line or written in this file - it
// is read from SEED_ADMIN_PASSWORD in .env. Remove that line from .env once
// the admin has been created.
//
// The admin can log in with the username, the email or the phone number.
//
// Safe to re-run: an admin that already exists (same vendor + email) is left
// exactly as it is, password included - this script never resets a password.
runSeed('seedUser', async () => {
    const domain = getArg('domain', 'localhost').toLowerCase();
    const email = getArg('email', `admin@${domain.includes('.') ? domain : `${domain}.test`}`).toLowerCase();
    const admin = {
        name: getArg('name', 'Admin'),
        username: getArg('username', 'admin').toLowerCase(),
        email,
        phone_no: getArg('phone', '9999999999')
    };

    const vendor = await Vendor.findOne({ domain });
    if (!vendor) {
        throw new Error(`Vendor ${domain} not found. Run seedVendor first.`);
    }

    const existing = await User.findOne({ vendorId: vendor._id, email: admin.email, status: { $ne: 'D' } });
    if (existing) {
        // Accounts created before the 'admin' role was renamed to 'owner'.
        if (existing.role !== 'owner' && existing.role !== 'user') {
            await User.updateOne({ _id: existing._id }, { $set: { role: 'owner' } });
            return { message: `admin ${admin.email} already exists for ${domain} - role updated to owner` };
        }
        return { message: `admin ${admin.email} already exists for ${domain} - left unchanged` };
    }

    const password = process.env.SEED_ADMIN_PASSWORD;
    if (!password || password.length < 8) {
        throw new Error('Set SEED_ADMIN_PASSWORD (at least 8 characters) in .env before running this seed.');
    }

    await User.create({
        ...admin,
        vendorId: vendor._id,
        password: await bcrypt.hash(password, Number(process.env.SALT_ROUNDS) || 12),
        authProvider: 'local',
        role: 'owner',
        status: 'A'
    });

    return { message: `admin ${admin.username} / ${admin.email} created for ${domain}` };
});
