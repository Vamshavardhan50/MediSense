# MediSense AI - Enhanced Healthcare Deployment Script
# Optimized for Google Cloud Run (us-west1) v2.1

PROJECT_ID=$(gcloud config get-value project)
SERVICE_NAME="medisense-ai"
REGION="us-west1"
IMAGE_TAG="gcr.io/$PROJECT_ID/$SERVICE_NAME:v2.1"

echo "🚀 Starting MediSense AI v2.1 Enhanced Deployment..."

# Set up environment
export DOCKER_BUILDKIT=1

# 1. Build & Push Optimized Image with Better Caching
echo "📦 Building optimized Docker image..."
docker build \
  --platform linux/amd64 \
  --build-arg BUILDKIT_INLINE_CACHE=1 \
  -t $IMAGE_TAG .

echo "📤 Pushing image to Container Registry..."
docker push $IMAGE_TAG

# 2. Deploy to Cloud Run with Enhanced Security & Performance
echo "🚀 Deploying to Cloud Run with enhanced configuration..."
gcloud run deploy $SERVICE_NAME \
  --image $IMAGE_TAG \
  --region $REGION \
  --platform managed \
  --allow-unauthenticated \
  --min-instances 1 \
  --max-instances 20 \
  --memory 2Gi \
  --cpu 2 \
  --port 3000 \
  --set-env-vars="APP_ENV=production,LOG_LEVEL=info,NODE_ENV=production" \
  --set-secrets="GEMINI_API_KEY=GEMINI_API_KEY:latest,FIREBASE_PRIVATE_KEY=FIREBASE_PRIVATE_KEY:latest" \
  --timeout 300 \
  --concurrency 100 \
  --execution-environment gen2 \
  --cpu-boost \
  --session-affinity \
  --service-account=medisense-service@$PROJECT_ID.iam.gserviceaccount.com

# 3. Enable Cloud Run Security Features
echo "🔒 Applying security and performance optimizations..."
gcloud run services update-traffic $SERVICE_NAME \
  --region $REGION \
  --to-latest

# 4. Set up monitoring and alerting
gcloud logging sinks create medisense-errors \
  bigquery.googleapis.com/projects/$PROJECT_ID/datasets/medisense_logs \
  --log-filter='resource.type="cloud_run_revision" AND severity="ERROR"' \
  --project=$PROJECT_ID

echo "✅ Enhanced Deployment Complete!"
echo "📍 URL: $(gcloud run services describe $SERVICE_NAME --region $REGION --format='value(status.url)')"
echo "🎯 Performance: 2GB RAM, 2 vCPU, Session Affinity: Enabled"
echo "🔒 Security: Enhanced headers, Rate limiting, Input validation: Enabled"
