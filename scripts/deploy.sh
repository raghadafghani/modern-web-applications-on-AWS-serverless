#!/usr/bin/env bash
# Deploy the ShopLite architecture: app stack, API, Amplify storefront.
# Optional CloudFront is off unless ENABLE_CLOUDFRONT=true.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
AWS_REGION="${AWS_REGION:-us-east-1}"
STACK_NAME="${STACK_NAME:-shoplite-app}"
API_NAME="${API_NAME:-shoplite-api}"
APP_NAME="${APP_NAME:-shoplite-web}"
AMPLIFY_ENV="${AMPLIFY_ENV:-preview}"
ENABLE_CLOUDFRONT="${ENABLE_CLOUDFRONT:-false}"
INTEGRATION_NAME="${INTEGRATION_NAME:-shoplite_db}"
CF_STACK_NAME="${CF_STACK_NAME:-${STACK_NAME}-cloudfront}"

export AWS_REGION
export AWS_DEFAULT_REGION="$AWS_REGION"
export AWS_PAGER=""
unset DATABASE_URL || true

need() {
  command -v "$1" >/dev/null 2>&1 || {
    echo "missing required command: $1" >&2
    exit 1
  }
}

need aws
need npm
need node
need curl

aws lambda-web help >/dev/null
aws amplifygen3 help >/dev/null

echo "Deploying ${STACK_NAME} in ${AWS_REGION}"

aws cloudformation deploy \
  --region "$AWS_REGION" \
  --stack-name "$STACK_NAME" \
  --template-file "$ROOT/infra/app.yaml" \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides "ApiFunctionName=${API_NAME}" \
  --no-fail-on-empty-changeset

stack_output() {
  aws cloudformation describe-stacks \
    --region "$AWS_REGION" \
    --stack-name "$STACK_NAME" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" \
    --output text
}

DSQL_ENDPOINT="$(stack_output DsqlEndpoint)"
DSQL_CLUSTER_ARN="$(stack_output DsqlClusterArn)"
API_ROLE_ARN="$(stack_output ApiExecutionRoleArn)"

if [[ -z "$DSQL_ENDPOINT" || "$DSQL_ENDPOINT" == "None" ]]; then
  echo "stack ${STACK_NAME} did not return DsqlEndpoint" >&2
  exit 1
fi

echo "DSQL endpoint: ${DSQL_ENDPOINT}"

cd "$ROOT/api"
npm ci
export DSQL_ENDPOINT
npm run migrate

PRODUCT_COUNT="$(
  node --input-type=module -e '
    import { pool } from "./db/pool.js";
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM products");
    console.log(rows[0].n);
    await pool.end();
  '
)"
if [[ "$PRODUCT_COUNT" == "0" ]]; then
  echo "Catalog is empty; seeding products"
  npm run seed
else
  echo "Catalog already has ${PRODUCT_COUNT} products; skipping seed"
fi

# --create is required in non-interactive environments such as GitHub Actions.
# Omitting --auth-type preserves IamAuth after the optional CloudFront lock.
aws lambda-web deploy \
  --name "$API_NAME" \
  --code . \
  --region "$AWS_REGION" \
  --create \
  --execution-role-arn "$API_ROLE_ARN" \
  --env "DSQL_ENDPOINT=${DSQL_ENDPOINT}"

API_DOMAIN="$(
  aws lambda-web get-web-function-endpoint \
    --function-name "$API_NAME" \
    --endpoint-name dev \
    --region "$AWS_REGION" \
    --query domainName \
    --output text
)"
PRODUCTS_API_URL="https://${API_DOMAIN}"
echo "API URL: ${PRODUCTS_API_URL}"

if [[ "$ENABLE_CLOUDFRONT" == "true" ]]; then
  aws cloudformation deploy \
    --region "$AWS_REGION" \
    --stack-name "$CF_STACK_NAME" \
    --template-file "$ROOT/infra/cloudfront.yaml" \
    --parameter-overrides "WebFunctionDomainName=${API_DOMAIN}" \
    --no-fail-on-empty-changeset

  CF_DOMAIN="$(
    aws cloudformation describe-stacks \
      --region "$AWS_REGION" \
      --stack-name "$CF_STACK_NAME" \
      --query "Stacks[0].Outputs[?OutputKey=='DistributionDomainName'].OutputValue" \
      --output text
  )"
  CF_ARN="$(
    aws cloudformation describe-stacks \
      --region "$AWS_REGION" \
      --stack-name "$CF_STACK_NAME" \
      --query "Stacks[0].Outputs[?OutputKey=='DistributionArn'].OutputValue" \
      --output text
  )"
  ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)"
  POLICY_FILE="$(mktemp)"
  sed \
    -e "s|REGION|${AWS_REGION}|g" \
    -e "s|ACCOUNT_ID|${ACCOUNT_ID}|g" \
    -e "s|API_NAME|${API_NAME}|g" \
    -e "s|DISTRIBUTION_ARN|${CF_ARN}|g" \
    "$ROOT/infra/cloudfront-resource-policy.json" > "$POLICY_FILE"
  aws lambda-web put-resource-policy \
    --resource-arn "arn:aws:lambda:${AWS_REGION}:${ACCOUNT_ID}:web-function/${API_NAME}" \
    --policy "file://${POLICY_FILE}" \
    --region "$AWS_REGION"
  aws lambda-web update-web-function-endpoint \
    --function-name "$API_NAME" \
    --endpoint-name dev \
    --auth-type IamAuth \
    --region "$AWS_REGION"
  aws lambda-web wait web-function-endpoint-updated \
    --function-name "$API_NAME" \
    --endpoint-name dev \
    --region "$AWS_REGION"
  PRODUCTS_API_URL="https://${CF_DOMAIN}"
  echo "CloudFront URL: ${PRODUCTS_API_URL}"
  rm -f "$POLICY_FILE"
fi

cd "$ROOT/web"
if ! aws amplifygen3 app get --app "$APP_NAME" >/dev/null 2>&1; then
  aws amplifygen3 create --name "$APP_NAME"
fi

# With --arn, an existing integration is reused only if it points at this same cluster.
# If it points at another cluster, the command fails instead of leaving the storefront
# reading a different database than the API writes to.
if ! aws amplifygen3 integration connect dsql \
  --name "$INTEGRATION_NAME" \
  --arn "$DSQL_CLUSTER_ARN" \
  --app "$APP_NAME" \
  --env "$AMPLIFY_ENV"; then
  cat >&2 <<EOF
Amplify integration '${INTEGRATION_NAME}' could not be connected to ${DSQL_CLUSTER_ARN}.
If it already points at another DSQL cluster (for example from an earlier deploy or the
workshop), either deploy with a new APP_NAME and INTEGRATION_NAME, or repoint it with
'aws amplifygen3 integration edit --name ${INTEGRATION_NAME}'.
EOF
  exit 1
fi

aws amplifygen3 var set PRODUCTS_API_URL "$PRODUCTS_API_URL" --app "$APP_NAME" --env "$AMPLIFY_ENV"
npm ci
npm run build
aws amplifygen3 deploy --prebuilt --app "$APP_NAME" --env "$AMPLIFY_ENV" --logs --yes

echo "PRODUCTS_API_URL=${PRODUCTS_API_URL}"
