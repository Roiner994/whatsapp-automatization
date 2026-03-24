#!/bin/bash

# Load environment variables
if [ -f .env ]; then
  export $(grep -v '^#' .env | xargs)
else
  echo "Error: .env file not found"
  exit 1
fi

# Check for required variables
if [ -z "$N8N_API_URL" ] || [ -z "$N8N_API_KEY" ]; then
  echo "Error: N8N_API_URL or N8N_API_KEY not set in .env"
  exit 1
fi

WORKFLOW_FILE="workflow.json"

if [ ! -f "$WORKFLOW_FILE" ]; then
  echo "Error: $WORKFLOW_FILE not found"
  exit 1
fi

# Extract workflow ID from the file
WORKFLOW_ID=$(grep -o '"id": "[^"]*"' "$WORKFLOW_FILE" | head -1 | cut -d'"' -f4)

if [ -z "$WORKFLOW_ID" ]; then
  echo "Error: Could not find workflow ID in $WORKFLOW_FILE"
  exit 1
fi

echo "Deploying workflow $WORKFLOW_ID to $N8N_API_URL..."

# Clean the URL (remove trailing slash)
BASE_URL=$(echo "$N8N_API_URL" | sed 's:/*$::')

# Send the update request
RESPONSE=$(curl -s -X PUT "$BASE_URL/api/v1/workflows/$WORKFLOW_ID" \
  -H "X-N8N-API-KEY: $N8N_API_KEY" \
  -H "Content-Type: application/json" \
  -d @"$WORKFLOW_FILE")

# Check if successful
if echo "$RESPONSE" | grep -q '"id"'; then
  echo "Successfully deployed workflow!"
else
  echo "Error deploying workflow:"
  echo "$RESPONSE"
  exit 1
fi
