#!/usr/bin/env bash
set -euo pipefail

# Installs and starts the Amazon CloudWatch Agent on an Ubuntu EC2 instance
# using infrastructure/aws/cloudwatch-agent-config.json.
# Requires IAM role with CloudWatchAgentServerPolicy attached to the EC2 instance.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONFIG_SRC="${SCRIPT_DIR}/../aws/cloudwatch-agent-config.json"
CONFIG_DST="/opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json"
CW_DEB="/tmp/amazon-cloudwatch-agent.deb"

if [ ! -f "$CONFIG_SRC" ]; then
  echo "[MenuCloud] ERROR: Config file not found at $CONFIG_SRC"
  exit 1
fi

echo "[MenuCloud] Downloading Amazon CloudWatch Agent (Ubuntu amd64)..."
ARCH="$(dpkg --print-architecture)"
if [ "$ARCH" = "arm64" ]; then
  AGENT_URL="https://amazoncloudwatch-agent.s3.amazonaws.com/ubuntu/arm64/latest/amazon-cloudwatch-agent.deb"
else
  AGENT_URL="https://amazoncloudwatch-agent.s3.amazonaws.com/ubuntu/amd64/latest/amazon-cloudwatch-agent.deb"
fi
curl -fsSL "$AGENT_URL" -o "$CW_DEB"

echo "[MenuCloud] Installing Amazon CloudWatch Agent..."
sudo dpkg -i -E "$CW_DEB"
rm -f "$CW_DEB"

echo "[MenuCloud] Applying MenuCloud CloudWatch configuration..."
sudo cp "$CONFIG_SRC" "$CONFIG_DST"

sudo /opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl \
  -a fetch-config \
  -m ec2 \
  -s \
  -c "file:${CONFIG_DST}"

echo "[MenuCloud] CloudWatch Agent status:"
sudo /opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl -m ec2 -a status
