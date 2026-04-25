# EtherAI-Brain - RL & Bayesian Optimization Service
# FastAPI + PyTorch + Optuna
FROM python:3.11-slim

LABEL maintainer="EtherAI AgentTrade OS"
LABEL version="8.2.0"
LABEL description="EtherAI-Brain - RL & Parameter Optimization"

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y \
    libgomp1 \
    libblas3 \
    liblapack3 \
    && rm -rf /var/lib/apt/lists/*

# Copy requirements first
COPY requirements.txt .

# Install Python dependencies (sin cache)
RUN pip install --no-cache-dir -r requirements.txt

# Note: Para producción, descomenta la línea de abajo para usar PyTorch pre-built
# RUN pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu

# Copy application code
COPY . .

# Create models directory
RUN mkdir -p /app/models

# Expose port
EXPOSE 8002

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
    CMD curl -f http://localhost:8002/health || exit 1

# Run
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8002", "--workers", "1"]