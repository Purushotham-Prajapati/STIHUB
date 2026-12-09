import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import cookieParser from 'cookie-parser';

import authRoutes from './routes/authRoutes.js';
import galleryRoutes from './routes/galleryRoutes.js';
import sectionRoutes from './routes/sectionRoutes.js';
import sliderRoutes from './routes/sliderRoutes.js';
import engagementRoutes from './routes/engagementRoutes.js';
import newsRoutes from './routes/newsRoutes.js';
import livelihoodRoutes from './routes/livelihoodRoutes.js';
import { getGoogleAuthUrl, googleOAuthCallback } from './controllers/galleryController.js';
import SliderItem from './models/SliderItem.js';
import EngagementCard from './models/EngagementCard.js';
import LivelihoodItem from './models/LivelihoodItem.js';
import LivelihoodSetting from './models/LivelihoodSetting.js';
import NewsReport from './models/NewsReport.js';
import connectDB from './config/db.js';

const app = express();

// Security Middleware
app.use(helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" }
}));
app.use(cors({
    origin: (origin, callback) => {
        // Allow requests with no origin (like mobile apps, curl, or same-origin server calls)
        if (!origin) return callback(null, true);
        // Always allow localhost and any vercel deployment domain or custom domains
        if (
            origin.includes('localhost') ||
            origin.includes('127.0.0.1') ||
            origin.endsWith('.vercel.app') ||
            origin.includes('stihub')
        ) {
            return callback(null, true);
        }
        return callback(null, true);
    },
    credentials: true
}));

// Rate limiting — configured to allow chunked uploads without false-positive 429 throttling
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 10000, // 10,000 requests per 15 minutes to support chunked file uploads & admin use
    skip: (req) => {
        // Always bypass rate limiter for file upload chunks, streaming and status checks
        return req.originalUrl?.includes('/gallery/upload-') ||
               req.originalUrl?.includes('/gallery/cancel-upload') ||
               req.originalUrl?.includes('/gallery/finalize-upload') ||
               req.originalUrl?.includes('/gallery/stream-drive');
    },
    message: 'Too many requests from this IP, please try again after 15 minutes'
});
app.use('/api', limiter);

// Body parser
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));

// Cookie parser for JWT
app.use(cookieParser());

// Serverless-resilient MongoDB connection middleware (skip for stateless streaming & health routes)
app.use(async (req, res, next) => {
    const reqUrl = req.originalUrl || req.url || '';
    if (
        reqUrl === '/' ||
        reqUrl.includes('/gallery/stream-drive/') ||
        reqUrl.includes('/gallery/google-drive-status') ||
        reqUrl.includes('/google-auth-url')
    ) {
        return next();
    }
    try {
        await connectDB();
        next();
    } catch (err) {
        console.error('Serverless DB connection error:', err.message);
        res.status(500).json({
            message: 'Database connection failed. Please ensure MONGODB_URI is configured and MongoDB Network Access allows 0.0.0.0/0.',
            error: err.message
        });
    }
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/gallery', galleryRoutes);
app.use('/api/sections', sectionRoutes);
app.use('/api/slider-items', sliderRoutes);
app.use('/api/engagement', engagementRoutes);
app.use('/api/news', newsRoutes);
app.use('/api/livelihoods', livelihoodRoutes);

// Direct Google Drive OAuth aliases
app.get('/api/google-auth-url', getGoogleAuthUrl);
app.get('/api/google-oauth-callback', googleOAuthCallback);

// Combined homepage bootstrap endpoint (collapses 4 public API round-trips into 1)
app.get('/api/home-data', async (req, res, next) => {
    try {
        const [sliders, engagement, headerDoc, livelihoodItems, news] = await Promise.all([
            SliderItem.find({ active: true }).sort({ order: 1 }).lean(),
            EngagementCard.find({}).sort({ order: 1 }).lean(),
            LivelihoodSetting.findOne().lean(),
            LivelihoodItem.find({ active: true }).sort({ order: 1, createdAt: 1 }).lean(),
            NewsReport.find({}).sort({ order: 1, createdAt: -1 }).lean(),
        ]);

        const header = headerDoc
            ? { title: headerDoc.title, subtitle: headerDoc.subtitle }
            : { title: 'Livelihood Capitals', subtitle: 'Sustainable livelihood solutions tailored for rural communities' };

        res.setHeader('Cache-Control', 'public, max-age=15, s-maxage=15, stale-while-revalidate=60');
        res.json({
            sliders,
            engagement,
            livelihoods: { header, items: livelihoodItems },
            news,
        });
    } catch (error) {
        next(error);
    }
});


// Base route
app.get('/', (req, res) => {
    res.send('STIHUB API is running...');
});

// Error handlers
app.use((req, res, next) => {
    const error = new Error(`Not Found - ${req.originalUrl}`);
    res.status(404);
    next(error);
});

app.use((err, req, res, next) => {
    const statusCode = res.statusCode === 200 ? 500 : res.statusCode;
    res.status(statusCode);
    res.json({
        message: err.message,
        stack: process.env.NODE_ENV === 'production' ? null : err.stack,
    });
});

export default app;
