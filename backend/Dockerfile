# ============================================
# ETHERAI CLOUD MATRIX - DOCKERFILE
# ============================================
# Stage 1: Build
FROM node:18-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

# Stage 2: Production
FROM node:18-alpine

WORKDIR /app

# Security: Run as non-root user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S etherai -u 1001 -G nodejs

COPY package*.json ./
RUN npm ci --production

COPY --chown=etherai:nodejs ./

# Create logs directory
RUN mkdir -p logs && chown etherai:nodejs logs

# Expose port
EXPOSE 3001

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
    CMD node -e "require('http').get('http://localhost:3001/api/health', (r) => process.exit(r.statusCode === 200 ? 0 : 1))" || exit 1

# Switch to non-root user
USER etherai

# Start with PM2
CMD ["node", "server.js"]
