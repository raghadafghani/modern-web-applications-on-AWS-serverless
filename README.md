# ShopLite

ShopLite is a small online store: a Next.js storefront, an Express API, and an Amazon Aurora DSQL
database, all running on serverless AWS services.

> **Attribution.** The architecture was learned from the AWS workshop
> [Building modern web applications on AWS serverless](https://catalog.us-east-1.prod.workshops.aws/workshops/db5d015b-544e-4243-b398-e54e8ef6d393/en-US).
> All of the automation in this repository, including the CI/CD pipeline, the OIDC setup, the deploy
> scripts, and the infrastructure as code, was built by the project author, Raghad Afghani, based on
> that learning. It was not copied from the workshop.

This repository holds the app code plus the automation that deploys it to AWS. After a one-time
setup, every push to `main` builds and deploys the whole app without manual steps.

The storefront in `web/` can be customized freely: change the pages, components, and styles. Any
push to `main` triggers an automatic deploy through GitHub Actions, so UI changes appear on the
live site after each push, with no manual steps.

| Folder | What it is |
|---|---|
| `api/` | Products and orders API. An Express app that runs on AWS Lambda Web Functions and stores data in Amazon Aurora DSQL. |
| `web/` | Storefront. A Next.js 16 App Router app, rendered on the server, hosted on AWS Amplify Gen 3. |
| `infra/` | CloudFormation templates: the database and API role, the optional CloudFront distribution, and the GitHub deploy role. |
| `scripts/` | `deploy.sh` deploys everything. `bootstrap-github-oidc.sh` is the one-time GitHub setup. |
| `.github/workflows/` | The GitHub Actions workflow that runs `deploy.sh`. |
| `docs/images/` | Architecture diagrams and live deployment screenshots used in this README. |

## Contents

1. [Architecture overview](#architecture-overview)
2. [Live deployment screenshots](#live-deployment-screenshots)
3. [Architecture step by step](#architecture-step-by-step)
4. [Security, roles, and permissions](#security-roles-and-permissions)
5. [Repository layout](#repository-layout)
6. [Run locally](#run-locally)
7. [Prerequisites for deploying](#prerequisites-for-deploying)
8. [One-time setup: connect GitHub to AWS](#one-time-setup-connect-github-to-aws)
9. [Configure GitHub variables](#configure-github-variables)
10. [Trigger a deploy](#trigger-a-deploy)
11. [How redeploys work](#how-redeploys-work)
12. [Deploy from a laptop](#deploy-from-a-laptop)
13. [Optional: CloudFront in front of the API](#optional-cloudfront-in-front-of-the-api)
14. [Clean up](#clean-up)

## Architecture overview

![ShopLite architecture on AWS Lambda Web Functions, Amazon Aurora DSQL, AWS Amplify Gen 3, and Amazon CloudFront in us-east-1](docs/images/architecture.svg)

**Goal.** Run a complete online store without managing any servers. Each piece of the system is a
managed AWS service that scales on its own and is billed by use: Amplify Gen 3 delivers the
storefront, Lambda Web Functions run the API, and Aurora DSQL stores the data. IAM controls every
connection between them, so there are no database passwords and no long-lived AWS keys in GitHub.

A shopper opens the storefront. The storefront calls the API over HTTPS. The API reads and writes
Amazon Aurora DSQL. The order history page reads Aurora DSQL directly, view-only. Optionally,
Amazon CloudFront sits in front of the API.

| AWS service | Job in ShopLite |
|---|---|
| AWS Amplify Gen 3 | Hosts the Next.js storefront and gives it access to Aurora DSQL through an integration. |
| AWS Lambda Web Functions | Runs the Express API as a normal HTTP server with an HTTPS endpoint. |
| Amazon Aurora DSQL | Stores products, orders, and order items. Access uses short-lived IAM tokens, with no database password. |
| Amazon CloudFront (optional) | Caches `GET /products` at the edge and signs its requests to the API. |
| AWS IAM | Lets the API connect to Aurora DSQL and write logs, and lets GitHub deploy without stored AWS keys. |
| AWS CloudFormation | Creates the Aurora DSQL cluster, the API role, and the optional CloudFront distribution. |

**Least privilege.** Each identity gets only the permissions it needs. The live app cannot deploy
infrastructure, and the deploy role is not used to serve shopper traffic.

| Identity | Least-privilege permissions |
|---|---|
| GitHub Actions | Can request an OIDC token and read the repository. It cannot use a stored AWS access key. |
| GitHub deploy role | Can be assumed only by this repository. It can deploy this app. It is not used at runtime. |
| API execution role | Can connect only to this Aurora DSQL cluster and write only this function's logs. |
| Amplify compute role | Can connect to Aurora DSQL for the read-only order history page. |
| CloudFront (optional) | Can call only this API endpoint, with signed requests. |

## Live deployment screenshots

These screenshots show the production deploy of ShopLite in `us-east-1`. CloudFront is optional and
is not enabled in this environment, so there is no CloudFront screenshot.

| Screenshot | What it shows |
|---|---|
| ![CloudFormation stacks for ShopLite production](docs/images/screenshot-cloudformation-stacks.png) | CloudFormation stacks `shoplite-prod-app` (`CREATE_COMPLETE`) and `shoplite-github-oidc` (`UPDATE_COMPLETE`). The app stack holds Aurora DSQL and the API role. The OIDC stack holds the GitHub deploy role. |
| ![Amplify Gen 3 app shoplite-prod-web](docs/images/screenshot-amplify-app.png) | Amplify Gen 3 hosts the storefront as `shoplite-prod-web`. The last deployment succeeded. |
| ![Live ShopLite catalog on Amplify](docs/images/screenshot-storefront-catalog.jpg) | The live storefront at `https://preview-2ugd--shoplite-prod-web.amplify.app` serving the catalog from the API. |
| ![GitHub Actions deploy succeeded](docs/images/screenshot-github-actions-deploy.png) | GitHub Actions completed **Deploy ShopLite**. The storefront was pointed at the Lambda Web Function API. |
| ![CloudFormation resources in shoplite-prod-app](docs/images/screenshot-cloudformation-resources.png) | Stack `shoplite-prod-app` created two resources: the API execution role and the Aurora DSQL cluster. |
| ![API execution role trust policy](docs/images/screenshot-api-role-trust.png) | The API execution role trusts only `lambda.amazonaws.com`. |
| ![API execution role least-privilege policy](docs/images/screenshot-api-role-permissions.png) | The API role can connect only to this Aurora DSQL cluster and write logs only for `shoplite-prod-api`. |
| ![Aurora DSQL cluster shoplite-prod-app](docs/images/screenshot-aurora-dsql-cluster.png) | Aurora DSQL cluster `shoplite-prod-app` is Active in `us-east-1`, with a single-region endpoint. |
| ![Amplify DSQL integration shoplite-prod-db](docs/images/screenshot-amplify-dsql-integration.png) | Amplify integration `shoplite-prod-db` connects the `preview` environment to Aurora DSQL. |
| ![Lambda Web Function shoplite-prod-api](docs/images/screenshot-lambda-web-function.png) | Lambda Web Function `shoplite-prod-api` is Active and serves the ShopLite API. |

## Architecture step by step

ShopLite was built in stages. Each diagram below highlights the parts that stage adds or changes,
and greys out the rest.

### Part 1: Development environment and local setup

**Goal.** Have a working development environment and a running starter app before anything is
deployed. While learning the architecture, this was a browser-based code editor hosted on AWS, so
no local installation was needed. The editor came with Node.js, the AWS CLI, and access to the
Aurora DSQL cluster. In this repository the same work runs on a laptop with Node.js 24, as
described in [Run locally](#run-locally). The starter API and storefront were started locally and
checked before moving on. Nothing runs on AWS in this part, so there is no architecture diagram.

### Part 2: Products API on a Web Function

**Goal.** Serve the product catalog from a real database through an API that scales without
servers. AWS Lambda Web Functions run the existing Express app as a normal HTTP server and give it
an HTTPS endpoint. Amazon Aurora DSQL is a serverless SQL database that authenticates with
short-lived IAM tokens instead of a password. In this part the API connects to Aurora DSQL with one
shared connection pool, the `products` table is created and seeded with six products, and the
`GET /products` and `GET /products/:id` routes are added. The API is then deployed with
`aws lambda-web deploy`, and its execution role allows only database connections and log writes.

![ShopLite architecture with the API and database highlighted](docs/images/architecture-module-02.svg)

### Part 3: Server-rendered storefront

**Goal.** Show the catalog in the first HTML response, so shoppers and search engines see real
content immediately. The storefront is a Next.js 16 App Router app whose Server Components fetch
products from the API on the server. In this part the catalog page, the product detail page, and a
shared API client in `web/lib/api.ts` are added. A slower "Recommended for you" section streams in
after the rest of the page through a Suspense boundary. At this stage the storefront still ran in
the development environment.

![ShopLite architecture with the storefront highlighted](docs/images/architecture-module-03.svg)

### Part 4: Caching and the order write

**Goal.** Let shoppers place orders safely, and keep catalog pages fast. Prices, stock checks, and
the order write belong to the API, so the browser can never set its own prices. In this part the
`orders` and `order_items` tables are added, and `POST /orders` writes the order, its line items,
and the stock decrease in one database transaction that rolls back completely if any item is out of
stock. The storefront caches its product reads with the tag `products`, and the checkout Server
Action expires that tag so the updated stock appears right away.

![ShopLite architecture with the order write and caching highlighted](docs/images/architecture-module-04.svg)

### Part 5: Full-stack hosting on AWS Amplify Gen 3

**Goal.** Host the server-rendered storefront on AWS and give it secure access to the database.
Amplify Gen 3 builds and serves the Next.js app on a global CDN, and its DSQL integration injects
the database connection settings and grants the app's IAM role permission to connect. In this part
the Next.js adapter is configured, the Amplify app is created, and the app is connected to the
Aurora DSQL cluster. A read-only order history page is added that queries the database directly
with Drizzle, and the storefront is deployed with `PRODUCTS_API_URL` pointing at the API.

![ShopLite architecture with Amplify Gen 3 hosting highlighted](docs/images/architecture-module-05.svg)

### Part 6 (optional): CloudFront in front of the API

**Goal.** Deliver API responses from edge locations close to shoppers, and stop direct public
access to the API. Amazon CloudFront caches `GET /products` at the edge for 60 seconds, which takes
repeated catalog reads off the API and the database. Single products, orders, and errors are never
cached, because they show live stock or private data. In this part the API sends cache headers,
the CloudFront distribution is created with origin access control, and the storefront is pointed at
the CloudFront URL. The API endpoint is then locked so that only that distribution can call it.

![ShopLite architecture with CloudFront highlighted](docs/images/architecture-module-06.svg)

## Security, roles, and permissions

ShopLite keeps deploy access and runtime access on separate IAM roles. GitHub stores only the
deploy role ARN. Database access uses short-lived IAM tokens. There is no database password and
no long-lived AWS access key in the repository.

### Least-privilege permissions

Each identity gets only the permissions it needs. The live app cannot deploy infrastructure, and
the deploy role is not used to serve shopper traffic.

| Identity | Least-privilege permissions |
|---|---|
| GitHub Actions | Can request an OIDC token and read the repository. It cannot use a stored AWS access key. |
| GitHub deploy role | Can be assumed only by this repository. It can deploy this app. It is not used at runtime. |
| API execution role | Can connect only to this Aurora DSQL cluster and write only this function's logs. |
| Amplify compute role | Can connect to Aurora DSQL for the read-only order history page. |
| CloudFront (optional) | Can call only this API endpoint, with signed requests. |

### Deploy path

| Step | What happens |
|---|---|
| 1 | A developer pushes to `main`, or starts **Deploy ShopLite** from the Actions tab. |
| 2 | GitHub Actions requests an OIDC token. The workflow permissions are only `id-token: write` and `contents: read`. |
| 3 | AWS STS exchanges that token for the deploy role, using `AssumeRoleWithWebIdentity`. |
| 4 | The deploy role updates CloudFormation, then deploys the Lambda Web Function and the Amplify storefront. |
| 5 | CloudFormation creates or updates the Aurora DSQL cluster and the API execution role. |

### Runtime path

| From | To | How it is authorized |
|---|---|---|
| Shopper | Amplify Gen 3 / Next.js storefront | Public HTTPS |
| Storefront catalog and checkout | Lambda Web Function API | HTTPS to `PRODUCTS_API_URL` |
| API | Aurora DSQL | IAM token auth with the API execution role |
| Storefront order history | Aurora DSQL | IAM token auth with the Amplify DSQL integration role |
| CloudFront (optional) | Lambda Web Function API | Origin Access Control and SigV4-signed requests |

### IAM roles

| Role | Who can assume it | Used for | Not used for |
|---|---|---|---|
| GitHub deploy role | GitHub Actions in this repository, through OIDC | CloudFormation, API deploy, Amplify deploy, optional CloudFront | Serving shopper traffic |
| API execution role | `lambda.amazonaws.com` | DSQL connections and this function's logs | Creating infrastructure or deploying code |
| Amplify compute role | Amplify Gen 3, through the DSQL integration | Read-only order history queries | Writing orders or changing stock |

### GitHub OIDC trust policy

The trust policy is in `infra/github-oidc-role.yaml`. Both subject formats are accepted for this
repository only, because GitHub may send either the name-only claim or the immutable claim.

| Condition | Value | Why it is there |
|---|---|---|
| Federated principal | Account OIDC provider `token.actions.githubusercontent.com` | Only GitHub Actions can present a token |
| `aud` | `sts.amazonaws.com` | The token must be issued for AWS STS |
| `sub` | `repo:OWNER/REPO:*` | Name-only subject, limited to this repository |
| `sub` | `repo:OWNER@OWNER-ID/REPO@REPO-ID:*` | Immutable subject, so a renamed or recreated repository cannot reuse the old name |

The GitHub secret `AWS_DEPLOY_ROLE_ARN` stores the role ARN. It does not store an access key.

### API execution role permissions

These permissions are in `infra/app.yaml` and are scoped to this app.

| Permission | Resource | Purpose |
|---|---|---|
| `dsql:DbConnectAdmin`, `dsql:DbConnect` | This Aurora DSQL cluster ARN | Open a database connection |
| `logs:CreateLogGroup`, `logs:CreateLogStream`, `logs:PutLogEvents` | `/aws/lambda/web/<api-name>` and `/aws/lambda/web/<api-name>.local` | Write function logs |

The deploy role is limited to the services the pipeline needs: CloudFormation, Aurora DSQL, IAM
for the app role, Lambda Web Functions, the deploy bucket, Amplify Gen 3, optional CloudFront,
and a few log read actions. Several of those deploy actions still use `Resource: "*"`, because
the resource ARNs do not exist until the deploy creates them.

### Aurora DSQL authorization and tokens

| Item | Behavior |
|---|---|
| Database password | None. IAM decides who may connect. |
| API database user | `admin`, which requires `dsql:DbConnectAdmin` on the cluster |
| Storefront database access | Amplify injects `PGHOST` and `PGUSER` and grants the app role permission to connect |
| Who creates the token | The Aurora DSQL connector signs a short-lived token with the current role credentials |
| Token use | The token is the password for opening a connection |
| Default token lifetime | 15 minutes |
| After the token expires | An already open connection stays valid. A new connection needs a new token. |
| Connection lifetime | Aurora DSQL closes connections after 60 minutes. The API recycles pooled connections at 55 minutes. |

### Optional CloudFront lock

| Control | Effect |
|---|---|
| Origin Access Control | CloudFront signs origin requests with SigV4 |
| Web Function resource policy | Only this distribution can invoke the API endpoint |
| Endpoint auth type `IamAuth` | Direct calls to the API URL are refused |

## Repository layout

```
api/
  app.js                 Express routes and the CloudFront cache headers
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
  cloudfront.yaml        Optional CloudFront distribution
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

Storefront, in a second terminal. Edit the files in `web/app/` to customize the UI, and the dev
server reloads the change:

```bash
cd web
npm install
PRODUCTS_API_URL=http://localhost:3001 npm run dev   # http://localhost:3000
```

To publish a UI change, commit it and push to `main`. GitHub Actions builds and deploys the
storefront automatically, and the change appears on the live site when the deploy finishes. The
storefront URL is printed in the deploy log.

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
| `ENABLE_CLOUDFRONT` | `false` | Set to `true` to put CloudFront in front of the API |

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

This is the optional Part 6 of the architecture. It is off by default. To turn it on, set the variable `ENABLE_CLOUDFRONT` to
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
- The optional CloudFront step used a separate template. This repository keeps its own version as `infra/cloudfront.yaml`.

A new environment uses `infra/app.yaml` for Aurora DSQL and the API role. CloudFormation Git sync is
not needed, because the GitHub workflow deploys the templates whenever they change.
