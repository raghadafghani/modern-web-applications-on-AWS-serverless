#!/usr/bin/env bash
# One-time account setup: GitHub OIDC provider + deploy role.
# Run this with credentials that can create IAM resources.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
AWS_REGION="${AWS_REGION:-us-east-1}"
GITHUB_ORG="${GITHUB_ORG:-raghadafghani}"
GITHUB_REPO="${GITHUB_REPO:-modern-web-applications-on-AWS-serverless}"
STACK_NAME="${OIDC_STACK_NAME:-shoplite-github-oidc}"

export AWS_REGION
export AWS_DEFAULT_REGION="$AWS_REGION"
export AWS_PAGER=""

ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)"
PROVIDER_ARN="arn:aws:iam::${ACCOUNT_ID}:oidc-provider/token.actions.githubusercontent.com"

if ! aws iam get-open-id-connect-provider --open-id-connect-provider-arn "$PROVIDER_ARN" >/dev/null 2>&1; then
  echo "Creating GitHub OIDC provider"
  aws iam create-open-id-connect-provider \
    --url https://token.actions.githubusercontent.com \
    --client-id-list sts.amazonaws.com
else
  echo "GitHub OIDC provider already exists"
fi

aws cloudformation deploy \
  --region "$AWS_REGION" \
  --stack-name "$STACK_NAME" \
  --template-file "$ROOT/infra/github-oidc-role.yaml" \
  --capabilities CAPABILITY_NAMED_IAM \
  --parameter-overrides \
    "GitHubOrg=${GITHUB_ORG}" \
    "GitHubRepo=${GITHUB_REPO}" \
    "OidcProviderArn=${PROVIDER_ARN}" \
  --no-fail-on-empty-changeset

ROLE_ARN="$(
  aws cloudformation describe-stacks \
    --region "$AWS_REGION" \
    --stack-name "$STACK_NAME" \
    --query "Stacks[0].Outputs[?OutputKey=='DeployRoleArn'].OutputValue" \
    --output text
)"

echo
echo "Add this GitHub Actions secret on ${GITHUB_ORG}/${GITHUB_REPO}:"
echo "  AWS_DEPLOY_ROLE_ARN=${ROLE_ARN}"
echo "Optional repository variables:"
echo "  AWS_REGION=${AWS_REGION}"
echo "  ENABLE_CLOUDFRONT=false"
