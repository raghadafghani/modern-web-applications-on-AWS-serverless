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
