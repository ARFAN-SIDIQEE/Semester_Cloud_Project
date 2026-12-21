#!/usr/bin/env bash
set -euo pipefail

# MenuCloud EC2 Deployment Script (Ubuntu 24.04 LTS)
echo "[MenuCloud] Updating system packages..."
sudo apt-get update -y && sudo apt-get upgrade -y

echo "[MenuCloud] Installing Docker & Docker Compose plugin..."
sudo apt-get install -y ca-certificates curl gnupg ufw
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
fi

echo "[MenuCloud] Configuring host firewall (UFW: allow 22, 80, 443)..."
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable

if [ ! -f .env ]; then
  echo "[MenuCloud] ERROR: .env file not found. Copy .env.example to .env and configure MONGODB_URI, AWS_S3_BUCKET, and credentials."
  exit 1
fi

echo "[MenuCloud] Building and starting Docker containers..."
docker compose up -d --build

echo "[MenuCloud] Verifying health endpoint..."
sleep 5
curl -fsS http://127.0.0.1/api/v1/health/ready
echo ""

if [ "${ENABLE_CLOUDWATCH_AGENT:-false}" = "true" ]; then
  echo "[MenuCloud] Installing & configuring Amazon CloudWatch Agent..."
  bash "$(dirname "$0")/setup-cloudwatch-agent.sh"
fi

echo "[MenuCloud] Deployment complete."
