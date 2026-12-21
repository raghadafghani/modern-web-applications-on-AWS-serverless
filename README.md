# ShopLite

ShopLite is a small online store. It is the app built in the AWS workshop
[Building modern web applications on AWS serverless](https://catalog.us-east-1.prod.workshops.aws/workshops/db5d015b-544e-4243-b398-e54e8ef6d393/en-US).

This repository holds the finished app code plus the automation that deploys it to AWS. After a
one-time setup, every push to `main` builds and deploys the whole app without manual steps.

| Folder | What it is |
|---|---|
| `api/` | Products and orders API. An Express app that runs on AWS Lambda Web Functions and stores data in Amazon Aurora DSQL. |
| `web/` | Storefront. A Next.js 16 App Router app, rendered on the server, hosted on AWS Amplify Gen 3. |
| `infra/` | CloudFormation templates: the database and API role, the optional CloudFront distribution, and the GitHub deploy role. |
| `scripts/` | `deploy.sh` deploys everything. `bootstrap-github-oidc.sh` is the one-time GitHub setup. |
| `.github/workflows/` | The GitHub Actions workflow that runs `deploy.sh`. |
| `docs/images/` | Architecture diagrams copied from the workshop materials. |

## Contents

1. [Architecture overview](#architecture-overview)
2. [Architecture by module](#architecture-by-module)
3. [Repository layout](#repository-layout)
4. [Run locally](#run-locally)
5. [Prerequisites for deploying](#prerequisites-for-deploying)
6. [One-time setup: connect GitHub to AWS](#one-time-setup-connect-github-to-aws)
7. [Configure GitHub variables](#configure-github-variables)
8. [Trigger a deploy](#trigger-a-deploy)
9. [How redeploys work](#how-redeploys-work)
10. [Deploy from a laptop](#deploy-from-a-laptop)
11. [Optional: CloudFront in front of the API](#optional-cloudfront-in-front-of-the-api)
12. [Clean up](#clean-up)

## Architecture overview

![ShopLite architecture on AWS Lambda Web Functions, Amazon Aurora DSQL, AWS Amplify Gen 3, and Amazon CloudFront in us-east-1](docs/images/architecture.svg)

*Diagram from the workshop introduction.*

A shopper opens the storefront. The storefront calls the API over HTTPS. The API reads and writes
Amazon Aurora DSQL. The order history page reads Aurora DSQL directly, view-only. In the optional
last step, Amazon CloudFront sits in front of the API.

| AWS service | Job in ShopLite |
|---|---|
| AWS Amplify Gen 3 | Hosts the Next.js storefront and gives it access to Aurora DSQL through an integration. |
| AWS Lambda Web Functions | Runs the Express API as a normal HTTP server with an HTTPS endpoint. |
| Amazon Aurora DSQL | Stores products, orders, and order items. Access uses short-lived IAM tokens, with no database password. |
| Amazon CloudFront (optional) | Caches `GET /products` at the edge and signs its requests to the API. |
| AWS IAM | Lets the API connect to Aurora DSQL and write logs, and lets GitHub deploy without stored AWS keys. |
| AWS CloudFormation | Creates the Aurora DSQL cluster, the API role, and the optional CloudFront distribution. |

## Architecture by module

The workshop builds ShopLite in six modules. Each diagram below is the workshop's own diagram for
that module. The parts that the module adds or changes are highlighted, and the other parts are greyed out.

### Module 01: Getting started

You open the development environment and run the starter API locally. The workshop materials have
no architecture diagram for this module, because nothing runs on AWS yet.

### Module 02: Products API on a Web Function

The API connects to Aurora DSQL with IAM authentication and is deployed on AWS Lambda Web Functions.

![ShopLite architecture with the parts Module 02 changes highlighted](docs/images/architecture-module-02.svg)

### Module 03: Server-rendered storefront

The Next.js storefront fetches the catalog from the API and renders every page on the server.

![ShopLite architecture with the parts Module 03 changes highlighted](docs/images/architecture-module-03.svg)

### Module 04: Caching and the order write

The API gains `POST /orders`, which writes an order in one transaction. The storefront caches its
product reads and refreshes them after each checkout.

![ShopLite architecture with the parts Module 04 changes highlighted](docs/images/architecture-module-04.svg)

### Module 05: Full-stack on AWS Amplify Gen 3

The storefront is deployed on Amplify Gen 3 and connected to Aurora DSQL. The order history page
reads the database directly.

![ShopLite architecture with the parts Module 05 changes highlighted](docs/images/architecture-module-05.svg)

### Module 06 (optional): CloudFront in front of the API

CloudFront caches `GET /products`, and the API endpoint accepts requests only from that distribution.

![ShopLite architecture with the parts Module 06 changes highlighted](docs/images/architecture-module-06.svg)

## Repository layout

```
api/
  app.js                 Express routes and the Module 06 cache headers
  index.js               Starts the server (locally or on the Web Function)
  db/                    Connection pool, migrations, and seed data
  .env                   DSQL_ENDPOINT for local runs (not a secret, and not deployed)
web/
  app/                   Pages: catalog, product, checkout, order history
  lib/api.ts             Calls the API at PRODUCTS_API_URL
  db/                    Reads order history from Aurora DSQL
  amplify.jsonc          Amplify Gen 3 build settings
infra/
  app.yaml               Aurora DSQL cluster and the API execution role
  cloudfront.yaml        Optional CloudFront distribution (Module 06)
  cloudfront-resource-policy.json
  github-oidc-role.yaml  IAM role that GitHub Actions assumes to deploy
scripts/
  deploy.sh
  bootstrap-github-oidc.sh
.github/workflows/deploy.yml
```

## Run locally

You need Node.js 24.2 or later.

API:

```bash
cd api
npm install
npm run migrate     # create the tables
npm run seed        # load six products
npm run dev         # http://localhost:3001
```

The API connects to Aurora DSQL when `DSQL_ENDPOINT` is set in `api/.env`. To use a local
PostgreSQL instead, set `DATABASE_URL`, for example `postgres://postgres:pw@localhost:55432/postgres`.
Tests always use `DATABASE_URL`:

```bash
DATABASE_URL=postgres://postgres:pw@localhost:55432/postgres npm test
```

Storefront, in a second terminal:

```bash
cd web
npm install
PRODUCTS_API_URL=http://localhost:3001 npm run dev   # http://localhost:3000
```

## Prerequisites for deploying

- An AWS account, with permission to create IAM roles, Aurora DSQL, Lambda Web Functions, Amplify Gen 3, and CloudFront resources in `us-east-1`.
- AWS CLI 2.43 or later. It must include the `lambda-web` and `amplifygen3` commands. Check with `aws lambda-web help` and `aws amplifygen3 help`.
- Node.js 24.2 or later and npm.
- Admin access to this GitHub repository, to add the secret and variables.

## One-time setup: connect GitHub to AWS

GitHub Actions needs permission to deploy to your AWS account. Instead of storing AWS access keys
in GitHub, you create an IAM role that GitHub can assume for a few minutes per deploy. This uses
OpenID Connect (OIDC).

1. Sign in to the AWS CLI on your laptop with credentials that can create IAM resources.
2. Run the bootstrap script:

   ```bash
   AWS_REGION=us-east-1 bash scripts/bootstrap-github-oidc.sh
   ```

   The script creates the GitHub OIDC provider if it does not exist, then creates the stack
   `shoplite-github-oidc` from `infra/github-oidc-role.yaml`. It prints a role ARN.
3. In GitHub, open **Settings → Secrets and variables → Actions → Secrets**, choose
   **New repository secret**, and add:
   - Name: `AWS_DEPLOY_ROLE_ARN`
   - Value: the role ARN printed by the script

This role can be assumed only by this repository. You do this once per AWS account.

## Configure GitHub variables

Variables set the names of the AWS resources. They are optional: when a variable is missing, the
workflow uses the default below. Set them in **Settings → Secrets and variables → Actions →
Variables**. Variables are not secret.

| Variable | Default | Purpose |
|---|---|---|
| `AWS_REGION` | `us-east-1` | Region for every resource |
| `STACK_NAME` | `shoplite-app` | CloudFormation stack with Aurora DSQL and the API role |
| `API_NAME` | `shoplite-api` | Lambda Web Function name |
| `APP_NAME` | `shoplite-web` | Amplify Gen 3 app name |
| `INTEGRATION_NAME` | `shoplite_db` | Amplify integration that connects the app to Aurora DSQL |
| `AMPLIFY_ENV` | `preview` | Amplify environment to deploy to |
| `ENABLE_CLOUDFRONT` | `false` | Set to `true` to deploy Module 06 |

**If this AWS account already has the workshop resources** (`shoplite-api`, `shoplite-web`, and the
workshop Aurora DSQL cluster), set new names before the first deploy, for example:

| Variable | Value |
|---|---|
| `STACK_NAME` | `shoplite-prod-app` |
| `API_NAME` | `shoplite-prod-api` |
| `APP_NAME` | `shoplite-prod-web` |
| `INTEGRATION_NAME` | `shoplite-prod-db` |

With the default names, the deploy would create a new database and point the workshop's API at it,
and then stop at the Amplify step because the workshop's `shoplite_db` integration still points at
the old database.

Set the variables before you run the deploy workflow.

## Trigger a deploy

The workflow `.github/workflows/deploy.yml` runs in two ways:

- **Automatically**, on every push to `main`.
- **Manually**, from the GitHub **Actions** tab: choose **Deploy ShopLite**, then **Run workflow**.

Each run does the same steps, in this order:

1. Creates or updates the CloudFormation stack: an Aurora DSQL cluster and the API execution role.
2. Creates the database tables (migrations). Loads the six products only if the products table is empty.
3. Deploys the API to the Lambda Web Function and sets `DSQL_ENDPOINT` on it.
4. Creates the Amplify app if it does not exist, connects it to the database, and sets `PRODUCTS_API_URL`.
5. Builds the storefront and deploys it to Amplify.
6. If `ENABLE_CLOUDFRONT` is `true`, also deploys CloudFront and locks the API endpoint (see below).

The run log ends with the storefront and API URLs. The first deploy creates a new, empty database,
so orders placed in an earlier environment do not appear.

## How redeploys work

Every deploy is safe to run again. Nothing is recreated if it already exists:

- **CloudFormation stack:** updated in place. The Aurora DSQL cluster is kept even if the stack is deleted.
- **Database:** migrations that already ran are skipped. Products are seeded only when the table is empty, so orders and stock changes are kept.
- **API:** a new revision of the same Web Function is deployed. The endpoint keeps its current authentication type.
- **Amplify app:** reused if it exists.
- **Database integration:** reused only if it points at this stack's cluster. If an integration with the same name points at a different cluster, the deploy stops with an error instead of letting the storefront read one database while the API writes to another. To fix it, use a different `INTEGRATION_NAME`, or repoint the integration with `aws amplifygen3 integration edit`.

Two deploys never run at the same time. A new push waits for the running deploy to finish.

## Deploy from a laptop

You can run the same deploy without GitHub:

```bash
AWS_REGION=us-east-1 bash scripts/deploy.sh
```

To use other names:

```bash
STACK_NAME=shoplite-prod-app API_NAME=shoplite-prod-api \
APP_NAME=shoplite-prod-web INTEGRATION_NAME=shoplite-prod-db \
bash scripts/deploy.sh
```

## Optional: CloudFront in front of the API

This is Module 06. It is off by default. To turn it on, set the variable `ENABLE_CLOUDFRONT` to
`true` (or run `ENABLE_CLOUDFRONT=true bash scripts/deploy.sh`). The deploy then:

1. Creates the CloudFront distribution from `infra/cloudfront.yaml`, with origin access control.
2. Allows only that distribution to call the API, using `infra/cloudfront-resource-policy.json`.
3. Switches the API endpoint to `IamAuth`, so direct calls to the endpoint URL are refused.
4. Points the storefront at the CloudFront URL.

The API sends `Cache-Control: public, max-age=60` for `GET /products`, so CloudFront caches the
catalog list for 60 seconds. Single products, orders, and errors are never cached.

## Clean up

These commands delete the resources. Replace the names with the ones you deployed.

```bash
aws cloudformation delete-stack --stack-name shoplite-prod-app-cloudfront   # only if CloudFront was enabled
aws lambda-web delete-web-function --function-name shoplite-prod-api
aws amplifygen3 app delete --app shoplite-prod-web --yes
aws amplifygen3 integration delete --name shoplite-prod-db --yes
aws cloudformation delete-stack --stack-name shoplite-prod-app
```

Deleting the Amplify app also deletes its environments and deployments. Integrations are not
deleted with the app, so remove the integration separately.

The stack keeps the Aurora DSQL cluster when it is deleted, so order data is not lost. Delete the
cluster separately when you no longer need it:

```bash
aws dsql delete-cluster --identifier <cluster-id>
```

To remove the GitHub deploy role, delete the stack `shoplite-github-oidc`.

## About the workshop CloudFormation

The workshop used CloudFormation for two different jobs:

- The stack `svs402-ide` built the workshop editor (an EC2 instance, its IAM roles, and helper Lambda functions). In the workshop account it also created the first Aurora DSQL cluster. That stack belongs to the workshop environment and is not part of this automation.
- Module 06 used a CloudFront template. This repository keeps it as the optional `infra/cloudfront.yaml`.

A new environment uses `infra/app.yaml` for Aurora DSQL and the API role. CloudFormation Git sync is
not needed, because the GitHub workflow deploys the templates whenever they change.
