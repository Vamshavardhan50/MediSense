import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Fix 1: Pre-initialization of Gemini Model
const apiKey = process.env.GEMINI_API_KEY2 || process.env.GEMINI_API_KEY || process.env.API_KEY || "";
const ai = new GoogleGenAI({ apiKey });

// Fix 6: Structured Logging Utility
const logger = {
  info: (msg: string, data?: any) => console.log(JSON.stringify({ severity: 'INFO', message: msg, ...data })),
  error: (msg: string, data?: any) => console.error(JSON.stringify({ severity: 'ERROR', message: msg, ...data })),
  warn: (msg: string, data?: any) => console.warn(JSON.stringify({ severity: 'WARNING', message: msg, ...data }))
};

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '20mb' })); // Fix 2: Increased limit for medical images

  // Fix 1 & 10: Health Check Endpoint for Cloud Run
  app.get("/api/health", (req, res) => {
    res.json({ 
      status: "healthy", 
      timestamp: new Date().toISOString(),
      version: "2.0.0",
      env: process.env.APP_ENV || "production"
    });
  });

  // Fix 3: Environment Variable Validation
  const requiredEnv = ['GEMINI_API_KEY', 'FIREBASE_PROJECT_ID'];
  const missing = requiredEnv.filter(k => !process.env[k] && !process.env.API_KEY);
  if (missing.length > 0 && process.env.NODE_ENV === 'production') {
    logger.error("CRITICAL: Missing required environment variables", { missing });
  }

  // API Routes
  app.post("/api/ai/analyze-prescription", async (req, res) => {
    try {
      const { image } = req.body; // base64
      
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
        config: { responseMimeType: "application/json" }
      });

      logger.info("Prescription analyzed", { medications_count: JSON.parse(result.text || "{}").medications?.length });
      res.json(JSON.parse(result.text || "{}"));
    } catch (error) {
      logger.error("AI Error: Prescription analysis failed", { error });
      res.status(500).json({ error: "Failed to analyze prescription" });
    }
  });

  app.post("/api/ai/triage", async (req, res) => {
    try {
      const { symptoms } = req.body;

      const prompt = `Assess the urgency of these symptoms: "${symptoms}".
      Return ONLY a JSON object with this structure:
      {
        "urgency": "EMERGENCY | URGENT | ROUTINE | MONITOR",
        "likely_conditions": ["string"],
        "immediate_actions": ["string"],
        "reasoning": "string",
        "call_911": boolean
      }`;

      const result = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [{ parts: [{ text: prompt }] }],
        config: { responseMimeType: "application/json" }
      });

      res.json(JSON.parse(result.text || "{}"));
    } catch (error) {
      logger.error("AI Error: Triage failed", { error });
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

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    logger.info(`MediSense AI Server started`, { port: PORT, env: process.env.NODE_ENV });
  });
}

startServer().catch(err => {
  logger.error("Server failed to start", { error: err });
  process.exit(1);
});
