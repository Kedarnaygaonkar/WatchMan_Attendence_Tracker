import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import path from 'path';
import { config } from './config';
import { errorHandler } from './middleware/errorHandler';
import { connectDB } from './config/database';

// MongoDB connection is handled via middleware for serverless compatibility

// Routes
import authRoutes from './routes/auth';
import societiesRoutes from './routes/societies';
import watchmenRoutes from './routes/watchmen';
import shiftsRoutes from './routes/shifts';
import assignmentsRoutes from './routes/assignments';
import attendanceRoutes from './routes/attendance';
import dashboardRoutes from './routes/dashboard';
import reportsRoutes from './routes/reports';
import replacementsRoutes from './routes/replacements';
import gatesRoutes from './routes/gates';
import scanRoutes from './routes/scan';
import deliveryRoutes from './routes/delivery';
import agenciesRoutes from './routes/agencies';
import expensesRoutes from './routes/expenses';
import supervisorsRoutes from './routes/supervisors';
import supervisorScanRoutes from './routes/supervisorScan';

const app = express();

// Trust Vercel / reverse-proxy X-Forwarded-For headers so rate limiters key per real client IP
app.set('trust proxy', 1);

// ── Database Connection Middleware (Serverless Safe) ──
app.use(async (req, res, next) => {
  if (req.path === '/' || req.path === '/api/health') {
    await connectDB();
    next();
    return;
  }
  const connected = await connectDB();
  if (!connected) {
    res.status(503).json({
      success: false,
      message: 'Service temporarily unavailable (database connection pending). Please retry.',
    });
    return;
  }
  next();
});

// ── Security middleware ───────────────────────────────────────────────
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' }, // Allow serving uploads
}));

app.use(cors({
  origin: (origin, callback) => {
    // Allow localhost, the explicit FRONTEND_URL, any vercel.app domain, or tools without origin (like Postman)
    if (!origin || origin.includes('localhost') || origin.includes('vercel.app') || origin === config.cors.frontendUrl) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// ── Rate limiting ─────────────────────────────────────────────────────
const attendanceLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 300, // Supports society Wi-Fi / mobile carrier CGNAT bursts during shift change
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many scan requests from this network. Please retry shortly.' },
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many API requests. Please slow down.' },
});

// ── Body parsers ──────────────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ── Static files (uploads) ────────────────────────────────────────────
app.use('/uploads', express.static(path.resolve(config.uploads.dir)));

// ── Root & Health check ───────────────────────────────────────────────
app.get('/', (_req, res) => {
  res.json({ success: true, message: 'Watchman Tracker API is live!' });
});

app.get('/api/health', (_req, res) => {
  const dbConnected = mongoose.connection.readyState === 1;
  res.status(dbConnected ? 200 : 503).json({
    success: dbConnected,
    message: dbConnected ? 'Watchman Tracker API is running' : 'Database disconnected',
    dbConnected,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date(),
  });
});

// ── API Routes ────────────────────────────────────────────────────────
app.use('/api', apiLimiter);
app.use('/api/auth', authRoutes);
app.use('/api/agencies', agenciesRoutes);
app.use('/api/societies', societiesRoutes);
app.use('/api/watchmen', watchmenRoutes);
app.use('/api/shifts', shiftsRoutes);
app.use('/api/assignments', assignmentsRoutes);
app.use('/api/attendance', attendanceLimiter, attendanceRoutes);
app.use('/api/gates', gatesRoutes);
app.use('/api/scan', attendanceLimiter, scanRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/replacements', replacementsRoutes);
app.use('/api/delivery', deliveryRoutes);
app.use('/api/expenses', expensesRoutes);
app.use('/api/supervisors', supervisorsRoutes);
app.use('/api/supervisor-scan', attendanceLimiter, supervisorScanRoutes);

// ── 404 handler ───────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ success: false, message: 'Route not found' });
});

// ── Global error handler ──────────────────────────────────────────────
app.use(errorHandler);

// ── Start server (Only locally, Vercel uses the exported app) ──
if (process.env.VERCEL !== '1') {
  app.listen(config.port, () => {
    console.log('');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('  🛡️  Watchman Tracker API');
    console.log(`  🚀 Running on http://localhost:${config.port}`);
    console.log(`  📁 Uploads: ${path.resolve(config.uploads.dir)}`);
    console.log(`  🌍 Environment: ${config.nodeEnv}`);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  });
}

export default app;
