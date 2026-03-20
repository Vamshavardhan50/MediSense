#!/bin/bash
# MediSense AI - Environment & Secrets Setup Script

PROJECT_ID=$(gcloud config get-value project)

echo "🔐 Setting up Google Secret Manager for $PROJECT_ID..."

# Function to create and set secret
set_secret() {
  local name=$1
  local value=$2
  
  # Check if secret exists
  if ! gcloud secrets describe "$name" > /dev/null 2>&1; then
    gcloud secrets create "$name" --replication-policy="automatic"
  fi
  
  echo -n "$value" | gcloud secrets versions add "$name" --data-file=-
}

# 1. Create Secrets (Sensitive Data)
# Note: Replace these with actual values or prompt the user
set_secret "GEMINI_API_KEY" "your_actual_gemini_key"
set_secret "FIREBASE_PRIVATE_KEY" "your_firebase_private_key"

# 2. Grant Cloud Run access to Secret Manager
PROJECT_NUMBER=$(gcloud projects describe $PROJECT_ID --format='value(projectNumber)')
SERVICE_ACCOUNT="$PROJECT_NUMBER-compute@developer.gserviceaccount.com"

gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:$SERVICE_ACCOUNT" \
  --role="roles/secretmanager.secretAccessor"

echo "✅ Secret Manager configured and permissions granted."
