#!/bin/bash
# ============================================================
#  Deploy/sync workflow.json to a running n8n instance
#  Reads N8N_API_URL, N8N_API_KEY, and N8N_WORKFLOW_ID from .env
# ============================================================

# Load environment variables
if [ -f .env ]; then
  export $(grep -v '^#' .env | xargs)
else
  echo "Error: .env file not found"
  exit 1
fi

# Check for required variables
if [ -z "$N8N_API_URL" ] || [ -z "$N8N_API_KEY" ] || [ -z "$N8N_WORKFLOW_ID" ]; then
  echo "Error: N8N_API_URL, N8N_API_KEY, or N8N_WORKFLOW_ID not set in .env"
  exit 1
fi

WORKFLOW_FILE="workflow.json"

if [ ! -f "$WORKFLOW_FILE" ]; then
  echo "Error: $WORKFLOW_FILE not found"
  exit 1
fi

echo "Deploying workflow $N8N_WORKFLOW_ID to $N8N_API_URL..."

# Clean the URL (remove trailing slash)
BASE_URL=$(echo "$N8N_API_URL" | sed 's:/*$::')

# Prepare temporary file by removing read-only fields
TEMP_WORKFLOW=$(mktemp)
jq 'del(.id, .updatedAt, .createdAt, .tags, .active, .versionId, .shared, .activeVersion, .versionCounter, .triggerCount)' "$WORKFLOW_FILE" > "$TEMP_WORKFLOW"

# Send the update request
RESPONSE=$(curl -s -X PUT "$BASE_URL/api/v1/workflows/$N8N_WORKFLOW_ID" \
  -H "X-N8N-API-KEY: $N8N_API_KEY" \
  -H "Content-Type: application/json" \
  --data-binary @"$TEMP_WORKFLOW")

# Cleanup
rm "$TEMP_WORKFLOW"

# Check if successful
if echo "$RESPONSE" | grep -q '"id"'; then
  WF_NAME=$(echo "$RESPONSE" | jq -r '.name // "Unknown"')
  echo "✅ Successfully pushed workflow: $WF_NAME"
  echo "Note: The workflow is currently INACTIVE on n8n."
  echo "Manual activation in the n8n UI is required due to node validation requirements."
else
  echo "Error deploying workflow:"
  echo "$RESPONSE"
  exit 1
fi
