# MediSense AI - Healthcare Deployment Script
# Optimized for Google Cloud Run (us-west1)

PROJECT_ID=$(gcloud config get-value project)
SERVICE_NAME="medisense-ai"
REGION="us-west1"
IMAGE_TAG="gcr.io/$PROJECT_ID/$SERVICE_NAME:v2.0"

echo "🚀 Starting MediSense AI v2.0 Deployment..."

# 1. Build & Push Optimized Image
docker build -t $IMAGE_TAG .
docker push $IMAGE_TAG

# 2. Deploy to Cloud Run with Optimized Resources
# Fix 1: Cold Start (min-instances 1)
# Fix 2: Memory (1GB) & CPU (1)
gcloud run deploy $SERVICE_NAME \
  --image $IMAGE_TAG \
  --region $REGION \
  --platform managed \
  --allow-unauthenticated \
  --min-instances 1 \
  --max-instances 10 \
  --memory 1Gi \
  --cpu 1 \
  --port 3000 \
  --set-env-vars="APP_ENV=production,LOG_LEVEL=info" \
  --set-secrets="GEMINI_API_KEY=GEMINI_API_KEY:latest,FIREBASE_PRIVATE_KEY=FIREBASE_PRIVATE_KEY:latest" \
  --timeout 300 \
  --concurrency 80

echo "✅ Deployment Complete!"
echo "📍 URL: $(gcloud run services describe $SERVICE_NAME --region $REGION --format='value(status.url)')"
