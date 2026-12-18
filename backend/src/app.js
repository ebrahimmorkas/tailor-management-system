// Must come before anything that loads a model (Audit Trail recorder).
import './models/common/registerAuditPlugin.js';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import logger from './utils/logger.js';
import common from './utils/common.js';
import { requestContext } from './middlewares/requestContext.js';
import vendorDetection from './middlewares/vendorDetection.js';
import ensureVendorDataCached from './middlewares/ensureVendorDataCached.js';
import { notFound, errorHandler } from './middlewares/errorHandler.js';
import getStorageProviderConfig from './config/storageProviderConfig.js';
import authRoutes from './routes/authRoutes.js';
import moduleMasterRoutes from './routes/moduleMasterRoutes.js';
import companyMasterRoutes from './routes/companyMasterRoutes.js';
import measurementMasterRoutes from './routes/measurementMasterRoutes.js';
import customerRoutes from './routes/customerRoutes.js';
import customerMeasurementRoutes from './routes/customerMeasurementRoutes.js';
import companySettingsRoutes from './routes/companySettingsRoutes.js';
import typesOfClothesRoutes from './routes/typesOfClothesRoutes.js';
import roleMasterRoutes from './routes/roleMasterRoutes.js';
import embroideryMasterRoutes from './routes/embroideryMasterRoutes.js';
import makkhiMasterRoutes from './routes/makkhiMasterRoutes.js';
import fabricMasterRoutes from './routes/fabricMasterRoutes.js';
import fabricStockRoutes from './routes/fabricStockRoutes.js';
import flowMasterRoutes from './routes/flowMasterRoutes.js';
import usersRoutes from './routes/usersRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import workMasterRoutes from './routes/workMasterRoutes.js';
import workAssignmentRoutes from './routes/workAssignmentRoutes.js';
import myWorkRoutes from './routes/myWorkRoutes.js';
import auditTrailRoutes from './routes/auditTrailRoutes.js';

const app = express();

// In production the backend sits behind the frontend host's /api rewrite and
// the hosting platform's proxy. Trusting the proxy makes req.hostname read
// X-Forwarded-Host (the domain the customer actually typed) - vendorDetection
// needs that.
app.set('trust proxy', true);

// Must be the first middleware - everything below runs inside its
// AsyncLocalStorage context, so the logger can reach the request.
app.use(requestContext);
app.use(logger.requestLogger);

// The frontend reaches this API on its own origin (Vite proxy in development,
// the frontend host's /api rewrite when live), so no other origin needs
// access. To let one in, list it in CORS_ALLOWED_ORIGINS (comma separated).
const corsAllowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

app.use(cors({
    origin: corsAllowedOrigins.length > 0 ? corsAllowedOrigins : false,
    credentials: true,
}));

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
// The refresh-token cookie (see utils/cookieOptions.js).
app.use(cookieParser(process.env.COOKIE_SECRET));

// Used by the hosting platform (and the dev start page) to check the process
// is up. Must stay above vendorDetection - it is called on addresses that
// are no vendor's domain.
app.get('/api/health', (req, res) => {
    res.json({
        success: true,
        message: 'OK',
        data: {
            status: 'ok',
            database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected'
        }
    });
});

// Files stored by the 'local' storage provider, served read-only. Above
// vendorDetection: a file's URL is public, like a Cloudinary / S3 URL. Only
// files the upload service wrote (random names, checked formats) are here.
//   - no directory listing, no dotfiles, no redirects
//   - nosniff: browsers use the stored Content-Type, never guess one (a
//     file can't be turned into a script or page)
//   - names are random and never reused, so files are cached for a year
const localStorage = getStorageProviderConfig().local;
app.use(localStorage.publicPath, express.static(localStorage.basePath, {
    index: false,
    dotfiles: 'deny',
    redirect: false,
    // A missing file is answered 404 here, without a vendor lookup.
    fallthrough: false,
    immutable: true,
    maxAge: '365d',
    setHeaders: (res, filePath) => {
        try {
            res.setHeader('X-Content-Type-Options', 'nosniff');
            // Nothing served here may run code or load anything else. PDFs
            // are left out: the browser's own PDF viewer needs to run on them.
            if (!filePath.toLowerCase().endsWith('.pdf')) {
                res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'");
            }
        } catch (err) {
            logger.logWarning('Could not set headers on a stored file', { error: err });
        }
    }
}));
// express.static's own errors carry the server's file path in their message
// - never send that. Anything that is not a plain "not there / not allowed"
// goes to errorHandler (logged, 500 with a reference).
// eslint-disable-next-line no-unused-vars
app.use(localStorage.publicPath, (err, req, res, next) => {
    try {
        if (err.status === 404 || err.status === 403 || err.status === 400) {
            return common.sendError(res, 404, 'File not found.');
        }
        next(err);
    } catch (handlerErr) {
        logger.logException('Exception while serving a stored file', { error: handlerErr });
    }
});

// Every route below belongs to a vendor: find it from the domain, then load
// WebsiteMaster / CompanyMaster / CompanySettings onto the request.
app.use('/api', vendorDetection, ensureVendorDataCached);

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/modules', moduleMasterRoutes);
app.use('/api/company-master', companyMasterRoutes);
app.use('/api/measurement-master', measurementMasterRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/customer-measurements', customerMeasurementRoutes);
app.use('/api/company-settings', companySettingsRoutes);
app.use('/api/types-of-clothes', typesOfClothesRoutes);
app.use('/api/role-master', roleMasterRoutes);
app.use('/api/embroidery-master', embroideryMasterRoutes);
app.use('/api/makkhi-master', makkhiMasterRoutes);
app.use('/api/fabric-master', fabricMasterRoutes);
app.use('/api/fabric-stock', fabricStockRoutes);
app.use('/api/flow-master', flowMasterRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/work-master', workMasterRoutes);
app.use('/api/work-assignments', workAssignmentRoutes);
app.use('/api/my-work', myWorkRoutes);
app.use('/api/audit-trail', auditTrailRoutes);

// Must stay after every route.
app.use(notFound);
app.use(errorHandler);

export default app;
