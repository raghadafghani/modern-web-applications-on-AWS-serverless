# ShopLite

ShopLite is the small online store you build in SVS402: Building modern web applications on
AWS serverless.

```
api/   Products and orders API. Express on AWS Lambda Web Functions, data in Aurora DSQL.
web/   Storefront. Next.js 16 App Router, server-rendered, calls the API.
```

The file `CHECKPOINT` tells you which module this copy of the code matches.

## Run the API

```bash
cd api
npm install
npm run migrate     # create the tables
npm run seed        # load six products
npm run dev         # http://localhost:3001
curl -s localhost:3001/health
```

The API connects to Aurora DSQL when `DSQL_ENDPOINT` is set (in the workshop IDE it is already
in `api/.env`). To use a local PostgreSQL instead, set `DATABASE_URL`, for example
`postgres://postgres:pw@localhost:55432/postgres`. Tests always use `DATABASE_URL`:

```bash
DATABASE_URL=postgres://postgres:pw@localhost:55432/postgres npm test
```

## Run the storefront

```bash
cd web
npm install
PRODUCTS_API_URL=http://localhost:3001 npm run dev   # http://localhost:3000
```

## Deploy the API

```bash
cd api
aws lambda-web deploy --name shoplite-api --code . --create --env "DSQL_ENDPOINT=$DSQL_ENDPOINT"
```

`--create` confirms creating the function without a prompt. `deploy` leaves `.env` files out of
the package, so `--env` sets `DSQL_ENDPOINT` on the Web Function. The command prints the HTTPS
endpoint of your Web Function and a console link. The package includes `node_modules` as it is,
so run `npm install` once beforehand (with the dev server stopped), not before every deploy.

## Architecture this repo automates

```
Shopper -> Amplify Gen 3 (Next.js) -> Lambda Web Functions (Express) -> Aurora DSQL
```

Optional: CloudFront sits in front of the API, caches `GET /products`, and calls an `IamAuth` endpoint.

The workshop used CloudFormation for two different jobs:

- `svs402-ide` built the workshop editor, and in that account it also created the first Aurora DSQL cluster. That stack is the workshop environment. It is not part of this automation.
- Module 06 used `cloudfront.yaml` to put CloudFront in front of the API. That file was never required for the storefront itself. This repo keeps the same template as optional `infra/cloudfront.yaml`.

A new environment uses `infra/app.yaml` for Aurora DSQL and the API execution role. CloudFormation Git sync is unnecessary: the GitHub workflow deploys the templates when they change.

This AWS account already has the workshop DSQL cluster, `shoplite-api`, and `shoplite-web`. Running `scripts/deploy.sh` with the default names creates a second DSQL cluster in `shoplite-app` and points the existing API at it. The Amplify step then stops with an error, because the workshop's `shoplite_db` integration still points at the old cluster. Use different `STACK_NAME`, `API_NAME`, `APP_NAME`, and `INTEGRATION_NAME` values for a parallel environment.

## One-time GitHub automation setup

1. From a machine that can create IAM resources:

```bash
AWS_REGION=us-east-1 bash scripts/bootstrap-github-oidc.sh
```

2. In the GitHub repository, add the secret `AWS_DEPLOY_ROLE_ARN` with the role ARN printed by that script.
3. Optional repository variables: `AWS_REGION`, `STACK_NAME`, `API_NAME`, `APP_NAME`, `AMPLIFY_ENV`, `ENABLE_CLOUDFRONT`.

After that, every push to `main` runs `.github/workflows/deploy.yml`.

## Deploy from a laptop

```bash
AWS_REGION=us-east-1 bash scripts/deploy.sh
```

The script:

1. Creates or updates the `shoplite-app` stack: Aurora DSQL and the API execution role.
2. Runs migrations, and seeds the catalog only when the products table is empty.
3. Deploys `shoplite-api`.
4. Creates the Amplify app if needed, connects DSQL, sets `PRODUCTS_API_URL`, builds, and deploys the storefront.

Set `ENABLE_CLOUDFRONT=true` to also deploy `infra/cloudfront.yaml`, attach the CloudFront resource policy, and switch the API endpoint to `IamAuth`.

`infra/app.yaml` keeps the DSQL cluster if the stack is deleted. Remove the cluster separately when you no longer need the data.
