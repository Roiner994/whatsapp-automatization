#!/bin/bash
if [ -f .env ]; then
  export $(cat .env | xargs)
else
  echo "Error: .env file not found"
  exit 1
fi

echo "Checking n8n connection..."
echo "URL: $N8N_API_URL"

# Test /healthz endpoint (public)
echo "Testing health endpoint..."
HEALTH_STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$N8N_API_URL/healthz")

if [ "$HEALTH_STATUS" -eq 200 ]; then
  echo "✅ n8n Health check passed (200 OK)"
else
  echo "❌ n8n Health check failed (Status: $HEALTH_STATUS)"
fi

# Test /api/v1/workflows (authenticated)
echo "Testing API authentication..."
WORKFLOWS_RESPONSE=$(curl -s -w "%{http_code}" -X GET "$N8N_API_URL/api/v1/workflows" \
  -H "X-N8N-API-KEY: $N8N_API_KEY")
HTTP_CODE="${WORKFLOWS_RESPONSE: -3}"
BODY="${WORKFLOWS_RESPONSE%???}"

if [ "$HTTP_CODE" -eq 200 ]; then
  COUNT=$(echo "$BODY" | grep -o 'id' | wc -l | xargs)
  echo "✅ Authentication successful! Found $COUNT workflows."
  echo "Sample output: ${BODY:0:100}..."
else
  echo "❌ Authentication failed (Status: $HTTP_CODE)"
  echo "Response: $BODY"
fi
