import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import logger from './utils/logger.js';
import { requestContext } from './middlewares/requestContext.js';
import vendorDetection from './middlewares/vendorDetection.js';
import ensureVendorDataCached from './middlewares/ensureVendorDataCached.js';
import { notFound, errorHandler } from './middlewares/errorHandler.js';
import authRoutes from './routes/authRoutes.js';
import moduleMasterRoutes from './routes/moduleMasterRoutes.js';
import companyMasterRoutes from './routes/companyMasterRoutes.js';
import measurementMasterRoutes from './routes/measurementMasterRoutes.js';
import customerRoutes from './routes/customerRoutes.js';
import companySettingsRoutes from './routes/companySettingsRoutes.js';
import typesOfClothesRoutes from './routes/typesOfClothesRoutes.js';
import roleMasterRoutes from './routes/roleMasterRoutes.js';
import embroideryMasterRoutes from './routes/embroideryMasterRoutes.js';
import makkhiMasterRoutes from './routes/makkhiMasterRoutes.js';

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

// Every route below belongs to a vendor: find it from the domain, then load
// WebsiteMaster / CompanyMaster / CompanySettings onto the request.
app.use('/api', vendorDetection, ensureVendorDataCached);

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/modules', moduleMasterRoutes);
app.use('/api/company-master', companyMasterRoutes);
app.use('/api/measurement-master', measurementMasterRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/company-settings', companySettingsRoutes);
app.use('/api/types-of-clothes', typesOfClothesRoutes);
app.use('/api/role-master', roleMasterRoutes);
app.use('/api/embroidery-master', embroideryMasterRoutes);
app.use('/api/makkhi-master', makkhiMasterRoutes);

// Must stay after every route.
app.use(notFound);
app.use(errorHandler);

export default app;
