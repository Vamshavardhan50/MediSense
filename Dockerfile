# MediSense AI - Production Dockerfile v2.1
# Multi-stage build for optimal image size and performance

# Stage 1: Build Dependencies
FROM node:20-alpine AS dependencies
WORKDIR /app

# Install system dependencies for better security and performance
RUN apk add --no-cache \
    libc6-compat \
    python3 \
    make \
    g++ \
    && rm -rf /var/cache/apk/*

# Copy package files and install dependencies
COPY package*.json ./
RUN npm ci --only=production --ignore-scripts && npm cache clean --force

# Stage 2: Build Application
FROM node:20-alpine AS builder
WORKDIR /app

# Copy dependencies from previous stage
COPY --from=dependencies /app/node_modules ./node_modules
COPY . .

# Install dev dependencies and build
RUN npm install && npm run build

# Stage 3: Production Image
FROM node:20-alpine AS production
WORKDIR /app

# Create non-root user for security
RUN addgroup -g 1001 -S nodejs && \
    adduser -S medisense -u 1001

# Install only production dependencies
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY package*.json ./
COPY server.ts ./

# Install TypeScript execution for server.ts
RUN npm install --save tsx

# Set security and performance environment variables
ENV NODE_ENV=production \
    PORT=3000 \
    NODE_OPTIONS="--max-old-space-size=1024" \
    UV_THREADPOOL_SIZE=128 \
    FORCE_COLOR=0

# Health check for Cloud Run
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD node -e "const http = require('http'); \
    const options = { host: 'localhost', port: 3000, path: '/api/health', timeout: 2000 }; \
    const req = http.request(options, (r) => { \
        r.statusCode === 200 ? process.exit(0) : process.exit(1); \
    }); \
    req.on('error', () => process.exit(1)); \
    req.on('timeout', () => process.exit(1)); \
    req.end();"

# Switch to non-root user
USER medisense

# Expose port
EXPOSE 3000

# Optimize for Cloud Run
CMD ["npx", "tsx", "server.ts"]