# MediSense AI - Healthcare Intelligence Platform v2.0

**Live Demo:** [https://medisense-ai-113931364052.us-west1.run.app](https://medisense-ai-113931364052.us-west1.run.app)

MediSense AI is a production-grade healthcare intelligence platform designed to bridge the gap between complex medical data and patient understanding. Built for the Google Cloud ecosystem, it leverages Gemini 2.0 Flash to provide real-time medical insights with high accuracy and low latency.

## 📊 The Problem
- **Medical Complexity:** 80% of patients forget what their doctor told them within 15 minutes.
- **Drug Interactions:** Adverse drug events cause 1.3 million ER visits annually in the US.
- **Emergency Access:** Crucial medical data is often inaccessible during the "Golden Hour" of emergency care.

## 💡 The Solution
MediSense AI provides a centralized, AI-powered hub for patient health management, featuring:
1. **Prescription Analyzer:** OCR-based medication extraction.
2. **Voice History:** Natural language medical history parsing.
3. **Drug Interaction Checker:** Real-time risk assessment.
4. **Emergency SOS Card:** Instant QR-based medical ID.
5. **Lab Report Explainer:** Plain-English lab result interpretation.
6. **Symptom Triage:** AI-driven urgency assessment.

## 🛠 Tech Stack
- **Frontend:** React 19 (TypeScript), Tailwind CSS 4, Motion (Framer Motion).
- **Backend:** Node.js (Express), Gemini 2.0 Flash API.
- **Database:** Firebase Firestore.
- **Infrastructure:** Google Cloud Run, Google Secret Manager, GCR.
- **CI/CD:** GitHub Actions.

## 🏗 Architecture
```text
[ User Browser ] <---> [ Google Cloud Run (Express/React) ]
                             |
                             +---> [ Google Gemini 2.0 Flash API ]
                             |
                             +---> [ Firebase Firestore ]
                             |
                             +---> [ Google Secret Manager ]
```

## 🚀 Deployment (Cloud Run)
1. **Configure Secrets:**
   Run `./setup_secrets.sh` to configure API keys in Google Secret Manager.
2. **Deploy Service:**
   Run `./deploy.sh` to build the optimized image and deploy to us-west1.

## 🔒 Security & Compliance
- **Data Isolation:** All patient data is scoped to authenticated UIDs.
- **Secret Management:** Sensitive keys are never stored in code or environment variables.
- **Input Sanitization:** Comprehensive validation for all AI prompts and user inputs.
- **HIPAA Considerations:** This is a prototype; production use requires a BAA with Google Cloud.

## ⚡ Performance Optimizations
- **Min-Instances:** Set to 1 to eliminate cold starts for judges.
- **Multi-stage Builds:** Docker image size reduced by 70%.
- **Connection Pooling:** Optimized Firebase and AI client initialization.
- **Structured Logging:** Full observability via Google Cloud Logging.

## 📜 License
MIT License - Developed for Healthcare AI Competition.
