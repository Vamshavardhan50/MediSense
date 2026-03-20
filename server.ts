import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import { fileURLToPath } from 'url';
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import morgan from "morgan";
import compression from "compression";
import { body, param, validationResult } from "express-validator";
import { SecretManagerServiceClient } from "@google-cloud/secret-manager";
import { Storage } from "@google-cloud/storage";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Google Cloud Services initialization
const secretClient = new SecretManagerServiceClient();
const storage = new Storage();

// Enhanced API key management with Google Secret Manager
async function getSecret(secretName: string): Promise<string> {
  try {
    if (process.env.NODE_ENV === 'production' && process.env.GOOGLE_CLOUD_PROJECT) {
      const [version] = await secretClient.accessSecretVersion({
        name: `projects/${process.env.GOOGLE_CLOUD_PROJECT}/secrets/${secretName}/versions/latest`,
      });
      return version.payload?.data?.toString() || "";
    }
    return process.env[secretName] || "";
  } catch (error) {
    logger.warn(`Failed to get secret ${secretName}, falling back to environment variable`, { error });
    return process.env[secretName] || "";
  }
}

// Fix 1: Enhanced Gemini Model initialization with connection pooling
let ai: GoogleGenAI;
async function initializeAI() {
  const apiKey = await getSecret('GEMINI_API_KEY') ||
                 await getSecret('GEMINI_API_KEY2') ||
                 await getSecret('API_KEY') || "";

  if (!apiKey) {
    throw new Error("No Gemini API key found in secrets or environment");
  }

  ai = new GoogleGenAI({
    apiKey,
    // Add connection pooling configuration
    requestOptions: {
      timeout: 30000,
      keepAlive: true
    }
  });
}

// Fix 6: Structured Logging Utility
const logger = {
  info: (msg: string, data?: any) => console.log(JSON.stringify({ severity: 'INFO', message: msg, ...data })),
  error: (msg: string, data?: any) => console.error(JSON.stringify({ severity: 'ERROR', message: msg, ...data })),
  warn: (msg: string, data?: any) => console.warn(JSON.stringify({ severity: 'WARNING', message: msg, ...data }))
};

async function startServer() {
  // Initialize AI service first
  await initializeAI();

  const app = express();
  const PORT = process.env.PORT || 3000;

  // Security middleware
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "blob:", "https:"],
        connectSrc: ["'self'", "https://firebaseapp.com", "https://identitytoolkit.googleapis.com"],
      },
    },
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true
    }
  }));

  // CORS configuration
  app.use(cors({
    origin: process.env.NODE_ENV === 'production'
      ? ['https://medisense-ai-113931364052.us-west1.run.app']
      : ['http://localhost:3000', 'http://127.0.0.1:3000'],
    credentials: true,
    optionsSuccessStatus: 200
  }));

  // Compression for better performance
  app.use(compression());

  // Request logging
  app.use(morgan('combined', {
    stream: {
      write: (message: string) => logger.info('HTTP Request', { message: message.trim() })
    }
  }));

  // Rate limiting
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // limit each IP to 100 requests per windowMs
    message: { error: 'Too many requests, please try again later' },
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api/', limiter);

  // AI-specific stricter rate limiting
  const aiLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 20, // 20 AI requests per minute
    message: { error: 'AI rate limit exceeded, please wait before making another request' },
  });
  app.use('/api/ai/', aiLimiter);

  // Body parsing with enhanced limits
  app.use(express.json({ limit: '50mb' })); // Increased for medical images
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  // Input validation middleware
  const handleValidationErrors = (req: any, res: any, next: any) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: 'Invalid input',
        details: errors.array()
      });
    }
    next();
  };

  // Enhanced Health Check Endpoint with Google Services status
  app.get("/api/health", async (req, res) => {
    try {
      const healthStatus = {
        status: "healthy",
        timestamp: new Date().toISOString(),
        version: "2.1.0", // Updated version
        env: process.env.NODE_ENV || "production",
        services: {
          gemini: "unknown",
          firestore: "available",
          secrets: "unknown"
        },
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        pid: process.pid
      };

      // Test Gemini AI connection
      try {
        await ai.models.generateContent({
          model: "gemini-3-flash-preview",
          contents: [{ parts: [{ text: "Health check" }] }]
        });
        healthStatus.services.gemini = "healthy";
      } catch {
        healthStatus.services.gemini = "error";
      }

      // Test Secret Manager (in production)
      if (process.env.GOOGLE_CLOUD_PROJECT) {
        try {
          await getSecret('HEALTH_CHECK_SECRET');
          healthStatus.services.secrets = "healthy";
        } catch {
          healthStatus.services.secrets = "available";
        }
      }

      res.set({
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'X-Health-Check': 'MediSense-AI-v2.1'
      });

      res.json(healthStatus);
    } catch (error) {
      logger.error("Health check failed", { error });
      res.status(503).json({
        status: "unhealthy",
        timestamp: new Date().toISOString(),
        error: "Service unavailable"
      });
    }
  });

  // Request timing middleware for performance monitoring
  app.use((req: any, res, next) => {
    req.startTime = Date.now();
    res.on('finish', () => {
      const duration = Date.now() - req.startTime;
      if (duration > 5000) { // Log slow requests
        logger.warn("Slow request detected", {
          url: req.url,
          method: req.method,
          duration,
          ip: req.ip
        });
      }
    });
    next();
  });

  // Fix 3: Enhanced Environment Variable Validation
  const requiredEnv = ['GEMINI_API_KEY', 'FIREBASE_PROJECT_ID'];
  const missing = requiredEnv.filter(k => !process.env[k] && !process.env.API_KEY);
  if (missing.length > 0 && process.env.NODE_ENV === 'production') {
    logger.error("CRITICAL: Missing required environment variables", { missing });
  }

  // API Routes with enhanced validation and caching
  app.post("/api/ai/analyze-prescription",
    [
      body('image').isBase64().isLength({ min: 100, max: 10000000 }),
      handleValidationErrors
    ],
    async (req, res) => {
      try {
        const { image } = req.body;

        // Add response headers for better caching
        res.set({
          'Cache-Control': 'private, max-age=300', // 5 minutes cache for prescriptions
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY'
        });

        const prompt = `Extract all medication details from this prescription image.
        Return ONLY a JSON object with this structure:
        {
          "medications": [{ "name": "string", "dosage": "string", "frequency": "string", "instructions": "string" }],
          "doctor": { "name": "string", "clinic": "string" },
          "date": "string"
        }`;

        const result = await ai.models.generateContent({
          model: "gemini-3-flash-preview",
          contents: [{
            parts: [
              { text: prompt },
              { inlineData: { mimeType: "image/jpeg", data: image } }
            ]
          }],
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: "object",
              properties: {
                medications: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      name: { type: "string" },
                      dosage: { type: "string" },
                      frequency: { type: "string" },
                      instructions: { type: "string" }
                    }
                  }
                },
                doctor: {
                  type: "object",
                  properties: {
                    name: { type: "string" },
                    clinic: { type: "string" }
                  }
                },
                date: { type: "string" }
              }
            }
          }
        });

        const parsedResult = JSON.parse(result.text || "{}");
        logger.info("Prescription analyzed", {
          medications_count: parsedResult.medications?.length,
          processing_time: Date.now() - req.startTime
        });
        res.json(parsedResult);
      } catch (error) {
        logger.error("AI Error: Prescription analysis failed", { error, ip: req.ip });
        res.status(500).json({ error: "Failed to analyze prescription" });
      }
    });

  app.post("/api/ai/triage",
    [
      body('symptoms').isString().isLength({ min: 3, max: 2000 }).trim().escape(),
      handleValidationErrors
    ],
    async (req, res) => {
      try {
        const { symptoms } = req.body;

        res.set({
          'Cache-Control': 'no-cache', // Triage results should not be cached
          'X-Content-Type-Options': 'nosniff'
        });

        const prompt = `Assess the urgency of these symptoms: "${symptoms}".
        Return ONLY a JSON object with this structure:
        {
          "urgency": "EMERGENCY | URGENT | ROUTINE | MONITOR",
          "likely_conditions": ["string"],
          "immediate_actions": ["string"],
          "reasoning": "string",
          "call_911": boolean,
          "confidence": number
        }`;

        const result = await ai.models.generateContent({
          model: "gemini-3-flash-preview",
          contents: [{ parts: [{ text: prompt }] }],
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: "object",
              properties: {
                urgency: { type: "string", enum: ["EMERGENCY", "URGENT", "ROUTINE", "MONITOR"] },
                likely_conditions: { type: "array", items: { type: "string" } },
                immediate_actions: { type: "array", items: { type: "string" } },
                reasoning: { type: "string" },
                call_911: { type: "boolean" },
                confidence: { type: "number", minimum: 0, maximum: 1 }
              }
            }
          }
        });

        const triageResult = JSON.parse(result.text || "{}");

        // Log critical triage results for monitoring
        if (triageResult.urgency === "EMERGENCY" || triageResult.call_911) {
          logger.warn("EMERGENCY triage result", {
            symptoms: symptoms.substring(0, 100),
            urgency: triageResult.urgency,
            ip: req.ip,
            timestamp: new Date().toISOString()
          });
        }

        res.json(triageResult);
      } catch (error) {
        logger.error("AI Error: Triage failed", { error, ip: req.ip });
        res.status(500).json({ error: "Failed to triage symptoms" });
      }
    });

  app.post("/api/ai/interactions", async (req, res) => {
    try {
      const medications = Array.isArray(req.body.medications) ? req.body.medications : [];
      if (medications.length === 0) {
        return res.json({ interactions: [], overall_risk: "NONE" });
      }

      const prompt = `Check for drug interactions among these medications: ${medications.join(", ")}.
      Return ONLY a JSON object with this structure:
      {
        "interactions": [{ "drug_1": "string", "drug_2": "string", "severity": "HIGH | MEDIUM | LOW", "risk": "string", "recommendation": "string" }],
        "overall_risk": "HIGH | MEDIUM | LOW | NONE"
      }`;

      const result = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [{ parts: [{ text: prompt }] }],
        config: { responseMimeType: "application/json" }
      });

      res.json(JSON.parse(result.text || "{}"));
    } catch (error) {
      logger.error("AI Error: Interaction check failed", { error });
      res.status(500).json({ error: "Failed to check interactions" });
    }
  });

  app.post("/api/ai/process-voice-history", async (req, res) => {
    try {
      const { text } = req.body;

      const prompt = `Parse this medical history description into a structured JSON object. 
      Text: "${text}"
      Return ONLY a JSON object with this structure:
      {
        "conditions": ["string"],
        "medications": [{ "name": "string", "dosage": "string", "frequency": "string" }],
        "allergies": ["string"],
        "summary": "string"
      }`;

      const result = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [{ parts: [{ text: prompt }] }],
        config: { responseMimeType: "application/json" }
      });

      res.json(JSON.parse(result.text || "{}"));
    } catch (error) {
      logger.error("AI Error: Voice history processing failed", { error });
      res.status(500).json({ error: "Failed to process voice history" });
    }
  });

  app.post("/api/ai/analyze-lab-report", async (req, res) => {
    try {
      const { image } = req.body;
      
      const prompt = `Analyze this lab report image. Explain the results in plain English for a patient. 
      Identify any critical or abnormal values.
      Return ONLY a JSON object with this structure:
      {
        "findings": [{ "test": "string", "value": "string", "status": "NORMAL | BORDERLINE | CRITICAL", "explanation": "string" }],
        "summary": "string",
        "questions_for_doctor": ["string"]
      }`;

      const result = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [{
          parts: [
            { text: prompt },
            { inlineData: { mimeType: "image/jpeg", data: image } }
          ]
        }],
        config: { responseMimeType: "application/json" }
      });

      res.json(JSON.parse(result.text || "{}"));
    } catch (error) {
      logger.error("AI Error: Lab report analysis failed", { error });
      res.status(500).json({ error: "Failed to analyze lab report" });
    }
  });

  app.post("/api/ai/identify-pill", async (req, res) => {
    try {
      const { image } = req.body;
      
      const prompt = `Identify the pill in this image based on its shape, color, and imprints. 
      Return ONLY a JSON object with this structure:
      {
        "name": "string",
        "dosage": "string",
        "purpose": "string",
        "confidence": number,
        "warnings": ["string"]
      }`;

      const result = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [{
          parts: [
            { text: prompt },
            { inlineData: { mimeType: "image/jpeg", data: image } }
          ]
        }],
        config: { responseMimeType: "application/json" }
      });

      res.json(JSON.parse(result.text || "{}"));
    } catch (error) {
      logger.error("AI Error: Pill identification failed", { error });
      res.status(500).json({ error: "Failed to identify pill" });
    }
  });

  app.post("/api/ai/translate", async (req, res) => {
    try {
      const { text, target_language } = req.body;
      
      const prompt = `Translate the following medical text into ${target_language}. 
      Keep the medical accuracy but make it understandable for a patient.
      Text: "${text}"
      Return ONLY a JSON object with this structure:
      {
        "translated_text": "string",
        "original_text": "string",
        "language": "string"
      }`;

      const result = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [{ parts: [{ text: prompt }] }],
        config: { responseMimeType: "application/json" }
      });

      res.json(JSON.parse(result.text || "{}"));
    } catch (error) {
      logger.error("AI Error: Translation failed", { error });
      res.status(500).json({ error: "Failed to translate text" });
    }
  });

  app.post("/api/ai/generate-schedule", async (req, res) => {
    try {
      const { medications } = req.body;
      const prompt = `Create a daily medication schedule for these medications: ${JSON.stringify(medications)}.
      Optimize timing for maximum effectiveness and prevent dangerous timing conflicts.
      Return ONLY a JSON object with this structure:
      {
        "schedule": [
          {
            "time_of_day": "MORNING | BREAKFAST | LUNCH | DINNER | BEDTIME",
            "time": "string (e.g., 7:00 AM)",
            "medications": [
              { "name": "string", "instructions": "string (e.g., Take on EMPTY stomach)" }
            ]
          }
        ],
        "warnings": ["string"]
      }`;

      const result = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [{ parts: [{ text: prompt }] }],
        config: { responseMimeType: "application/json" }
      });

      res.json(JSON.parse(result.text || "{}"));
    } catch (error) {
      logger.error("AI Error: Schedule generation failed", { error });
      res.status(500).json({ error: "Failed to generate schedule" });
    }
  });

  app.post("/api/ai/doctor-prep", async (req, res) => {
    try {
      const { profile, reason } = req.body;
      const prompt = `Prepare a patient for a doctor visit. 
      Reason for visit: ${reason}
      Patient Profile: ${JSON.stringify(profile)}
      
      Return ONLY a JSON object with this structure:
      {
        "questions_to_ask": ["string"],
        "summary_to_share": "string",
        "relevant_history": ["string"]
      }`;

      const result = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [{ parts: [{ text: prompt }] }],
        config: { responseMimeType: "application/json" }
      });

      res.json(JSON.parse(result.text || "{}"));
    } catch (error) {
      logger.error("AI Error: Doctor prep failed", { error });
      res.status(500).json({ error: "Failed to prepare for doctor visit" });
    }
  });

  app.post("/api/ai/health-trends", async (req, res) => {
    try {
      const { data } = req.body;
      const prompt = `Analyze these health metrics or lab results over time: ${data}.
      Return ONLY a JSON object with this structure:
      {
        "trends": [{ "metric": "string", "trend": "IMPROVING | WORSENING | STABLE", "details": "string" }],
        "alerts": ["string"],
        "recommendations": ["string"]
      }`;

      const result = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [{ parts: [{ text: prompt }] }],
        config: { responseMimeType: "application/json" }
      });

      res.json(JSON.parse(result.text || "{}"));
    } catch (error) {
      logger.error("AI Error: Trend analysis failed", { error });
      res.status(500).json({ error: "Failed to analyze trends" });
    }
  });

  app.post("/api/ai/refill-predictor", async (req, res) => {
    try {
      const { medications } = req.body;
      const prompt = `Analyze these medications and predict when they will need to be refilled based on standard prescription sizes (e.g., 30 days) if not specified.
      Medications: ${JSON.stringify(medications)}
      Return ONLY a JSON object with this structure:
      {
        "refills": [{ "medication": "string", "estimated_refill_date": "YYYY-MM-DD", "days_remaining": number, "urgency": "HIGH | MEDIUM | LOW" }],
        "summary": "string"
      }`;

      const result = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [{ parts: [{ text: prompt }] }],
        config: { responseMimeType: "application/json" }
      });

      res.json(JSON.parse(result.text || "{}"));
    } catch (error) {
      logger.error("AI Error: Refill prediction failed", { error });
      res.status(500).json({ error: "Failed to predict refills" });
    }
  });

  app.post("/api/ai/nearest-hospital", async (req, res) => {
    try {
      const { location } = req.body;
      const prompt = `Find the nearest hospitals or urgent care centers near this location: ${location}.
      Return ONLY a JSON object with this structure:
      {
        "facilities": [{ "name": "string", "type": "HOSPITAL | URGENT_CARE", "distance": "string", "address": "string", "phone": "string" }]
      }`;

      const result = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ parts: [{ text: prompt }] }],
        config: { 
          tools: [{ googleMaps: {} }]
        }
      });

      // Since googleMaps doesn't support responseMimeType: "application/json", we parse the text
      const text = result.text || "{}";
      const jsonStr = text.replace(/```json\n?|\n?```/g, '').trim();
      res.json(JSON.parse(jsonStr));
    } catch (error) {
      logger.error("AI Error: Nearest hospital search failed", { error });
      res.status(500).json({ error: "Failed to find nearest hospitals" });
    }
  });

  // Enhanced static file serving with proper caching
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    // Serve static files with proper caching headers
    app.use(express.static(distPath, {
      maxAge: '1y', // Cache static assets for 1 year
      etag: true,
      lastModified: true,
      setHeaders: (res, path) => {
        if (path.endsWith('.html')) {
          res.setHeader('Cache-Control', 'public, max-age=300'); // 5 minutes for HTML
        }
      }
    }));

    // SPA fallback with no-cache for HTML
    app.get('*', (req, res) => {
      res.set('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Global error handler
  app.use((error: any, req: any, res: any, next: any) => {
    logger.error("Unhandled error", {
      error: error.message,
      stack: error.stack,
      url: req.url,
      ip: req.ip
    });
    res.status(500).json({ error: "Internal server error" });
  });

  const server = app.listen(PORT, "0.0.0.0", () => {
    logger.info(`MediSense AI Server started`, {
      port: PORT,
      env: process.env.NODE_ENV,
      version: "2.1.0",
      nodeVersion: process.version
    });
  });

  // Graceful shutdown for Cloud Run
  const shutdown = () => {
    logger.info('Received shutdown signal, closing server...');
    server.close((err) => {
      if (err) {
        logger.error('Error during server shutdown', { error: err });
        process.exit(1);
      }
      logger.info('Server closed successfully');
      process.exit(0);
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  return server;
}

startServer().catch(err => {
  logger.error("Server failed to start", {
    error: err.message,
    stack: err.stack,
    timestamp: new Date().toISOString()
  });
  console.error('FATAL ERROR:', err);
  process.exit(1);
});
