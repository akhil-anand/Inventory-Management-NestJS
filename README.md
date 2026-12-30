# Inventory Management

Track stock across warehouses, record receipts and issues, and move units between locations. Every successful change records the authenticated actor, quantity, SKU, locations and time. See [backend flow](BACKEND_FLOW.md) for the schema and transaction design.

**Already running?** Go to [API keys and authentication](#api-keys-and-authentication), then [try a stock movement](#try-it-in-swagger).

| Local resource        | URL                                               |
| --------------------- | ------------------------------------------------- |
| Swagger UI            | [Open interactive API](http://localhost:3400/api) |
| API base              | `http://localhost:3400`                           |
| Database readiness    | [GET /health](http://localhost:3400/health)       |
| OpenAPI specification | [GET /api-json](http://localhost:3400/api-json)   |

## Start locally

Install Node.js 24+, npm and Docker with Compose v2. Start Docker Desktop on Windows. Run **one** of the following setups from the project directory. Setup generates credentials once and refuses to overwrite an existing `.env`.

### Windows PowerShell

```powershell
Set-Location C:\coding\Backend\Inventory-Management-NestJS
npm.cmd ci
if (-not (Test-Path .env)) { npm.cmd run setup }
npm.cmd run docker:up
npm.cmd run generate
npm.cmd run seed
Invoke-RestMethod http://localhost:3400/health
```

### Bash

```bash
npm ci
# Only on first use. Generates private database credentials and three API keys.
test -f .env || npm run setup
npm run docker:up
npm run generate
npm run seed
curl -fsS http://localhost:3400/health
```

Compose starts PostgreSQL, runs migrations once and waits for the non-root API container to become healthy. The optional seed adds BOLT-08 and the NORTH and SOUTH warehouses without overwriting existing data. It creates no stock.

For native development, stop the Compose API before binding the same port.

```bash
docker compose stop app
docker compose up -d --wait db
npm run build
npm run migrate
npm run seed
npm run dev
```

Use `npm start` without watch mode. Use `npm run docker:down` to stop Compose while keeping data. Run `npm run db:studio` to inspect the database. Make stock changes through the API to preserve the ledger.

## API keys and authentication

The local setup script creates three random keys in the **project root's private `.env` file**. Look for `API_KEYS`. Each entry contains an account ID, role and key. The example file contains no usable credentials. There is no login endpoint.

| Account ID     | Read stock and history | Receive, issue and transfer | Manage products and warehouses |
| -------------- | ---------------------- | --------------------------- | ------------------------------ |
| local-viewer   | Yes                    | No                          | No                             |
| local-operator | Yes                    | Yes                         | No                             |
| local-admin    | Yes                    | Yes                         | Yes                            |

### PowerShell

From the project directory, load the admin key into a variable and verify it without printing it. Change `admin` to `operator` or `viewer` to test another role.

```powershell
$key = node --env-file=.env -p "JSON.parse(process.env.API_KEYS).find(a => a.role === 'admin').key"
$headers = @{ 'X-API-Key' = $key }
$base = 'http://localhost:3400'
Invoke-RestMethod "$base/products" -Headers $headers
```

For Swagger, use `Set-Clipboard -Value $key` on a private machine. Clear the clipboard after pasting and avoid sharing terminal output or screenshots containing secrets.

### Swagger and Postman

1. Open [Swagger UI](http://localhost:3400/api), click **Authorize**, paste only the key value, then select **Authorize** and **Close**. Omit quotation marks and the Bearer prefix.
2. Expand **GET /products**, choose **Try it out** and **Execute**. A seeded database includes `BOLT-08`. An empty array means the request succeeded but there are no products yet.
3. In Postman, choose **Authorization → API Key**, enter `X-API-Key` as the key, use a private variable such as `{{inventoryKey}}` for the value and select **Header**.

### Rotate or replace a key

Generate a new value locally with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. Replace only the affected account's key in `API_KEYS`, keeping its ID and role. Run `docker compose up -d --force-recreate --wait app` to load the changed environment, or restart the native Node process. Reauthorize clients. Keep existing database credentials intact.

## Try it in Swagger

Open [Swagger UI](http://localhost:3400/api) and select **Authorize**. Enter the key value for local-admin from API_KEYS in the private .env file. The header name is X-API-Key. [OpenAPI JSON](http://localhost:3400/api-json) and [health](http://localhost:3400/health) are public.

1. POST /movements with the receipt below.
2. GET /stock with sku BOLT-08. NORTH should have 30 units on a fresh database.
3. Submit the same receipt again. Check that NORTH still has 30 units.
4. Send a transfer with a new requestId and both locations. Check GET /movements for the audit record.

```json
{
  "requestId": "5ac1663e-2cb7-42c2-a234-877aeb73f9ea",
  "sku": "BOLT-08",
  "destination": "NORTH",
  "quantity": 30
}
```

### Transfer and issue examples

Continue from the receipt above on a fresh seeded database. Submit each example separately to **POST /movements**. Choose either this walkthrough or the independent Bash example below to reproduce the stated totals.

Move 12 units from NORTH to SOUTH.

```json
{
  "requestId": "554a2f01-ded5-4ca4-a9f0-70d81048ebba",
  "sku": "BOLT-08",
  "source": "NORTH",
  "destination": "SOUTH",
  "quantity": 12
}
```

Issue five units from SOUTH.

```json
{
  "requestId": "36012e90-a232-4e44-9497-f344ff22454c",
  "sku": "BOLT-08",
  "source": "SOUTH",
  "quantity": 5
}
```

Check `GET /stock?sku=BOLT-08`. Expected response after the three movements on empty stock:

```json
[
  {
    "sku": "BOLT-08",
    "warehouse": "NORTH",
    "quantity": 18,
    "reorderPoint": 20,
    "low": true
  },
  {
    "sku": "BOLT-08",
    "warehouse": "SOUTH",
    "quantity": 7,
    "reorderPoint": 20,
    "low": true
  }
]
```

A balance is low when quantity is at or below the product's reorder point. Use `GET /stock?low=true` to list these balances. The API reports low stock when queried. It does not send alerts.

**Retry rule.** Generate a UUID for each new operation with `node -p "crypto.randomUUID()"`. If a response is lost, retry the identical body with the same account and UUID. A successful replay returns the original movement. Reusing a committed UUID with different data or another actor returns 409. The separate `X-Request-ID` header identifies one HTTP attempt in the logs.

### Create your own catalog

Use an admin key. Send each JSON object as the request body for its endpoint.

| Endpoint               | Example JSON                                         |
| ---------------------- | ---------------------------------------------------- |
| POST /products         | `{"sku":"NUT-08","name":"M8 nut","reorderPoint":10}` |
| POST /warehouses       | `{"code":"WEST","name":"West depot"}`                |
| PATCH /products/NUT-08 | `{"reorderPoint":15}`                                |

Receive stock using the new SKU and destination before looking for the pair in the stock report. Names must contain 1–120 characters after trimming. The reorder point defaults to zero.

## Bash walkthrough

The generated configuration puts the admin account first. Preserve the request body if you retry an uncertain submission.

```bash
base=http://localhost:3400
key=$(node --env-file=.env -p 'JSON.parse(process.env.API_KEYS)[0].key')
auth="X-API-Key: $key"
id=$(node -p 'crypto.randomUUID()')
curl -fsS "$base/movements" -H "$auth" --json "{\"requestId\":\"$id\",\"sku\":\"BOLT-08\",\"destination\":\"NORTH\",\"quantity\":30}"
id=$(node -p 'crypto.randomUUID()')
curl -fsS "$base/movements" -H "$auth" --json "{\"requestId\":\"$id\",\"sku\":\"BOLT-08\",\"source\":\"NORTH\",\"destination\":\"SOUTH\",\"quantity\":12}"
curl -fsS "$base/stock?sku=BOLT-08&low=true" -H "$auth"
curl -fsS "$base/movements?warehouse=NORTH&limit=10" -H "$auth"
unset auth key
```

After only these two commands that change stock, NORTH holds 18 units and SOUTH holds 12. Both meet the low-stock threshold of 20. To issue units, provide only source. To correct a mistake, record a compensating movement with a fresh UUID.

## Access and endpoints

| Endpoint                       | Access            | Input                                               |
| ------------------------------ | ----------------- | --------------------------------------------------- |
| GET /health                    | Public            | PostgreSQL readiness                                |
| POST /products                 | Admin             | sku, name, optional reorderPoint                    |
| PATCH /products/{sku}          | Admin             | name or reorderPoint                                |
| POST /warehouses               | Admin             | code and name                                       |
| GET /products, GET /warehouses | All accounts      | limit and offset                                    |
| POST /movements                | Operator or admin | requestId, sku, quantity, source and/or destination |
| GET /movements                 | All accounts      | sku, warehouse, limit, offset                       |
| GET /stock                     | All accounts      | sku, warehouse, low, limit, offset                  |

Viewers have read access across warehouses. Codes use up to 40 uppercase letters, digits, underscores or hyphens, starting with a letter or digit. Quantities are positive integers up to 2,147,483,647. Lists default to 50 rows with a maximum of 100. Stock lists only SKU and location pairs that have received inventory, including depleted pairs.

Invalid input returns 400, missing or invalid credentials 401, denied operations 403 and unknown references 404. A 409 indicates a duplicate catalog ID, conflicting retry, insufficient stock or overflow. Throttling returns 429. Check the X-Request-ID response header against Pino logs for failures.

## Environment and operations

| Variable          | Purpose                                                                                                                     |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------- |
| DATABASE_URL      | PostgreSQL URL for host Node and Prisma. Compose uses the db hostname internally.                                           |
| POSTGRES_PASSWORD | Generated URL-safe password for the local database.                                                                         |
| DB_PORT           | Local database port 55447. Keep DATABASE_URL in sync with it.                                                               |
| PORT              | Published API port or native listening port, default 3400.                                                                  |
| PUBLIC_PORT       | Compose supplies the published port for startup logs. The container listens on 3000.                                        |
| API_KEYS          | JSON array of accounts with unique id, role and unique key of at least 32 characters. Roles are admin, operator and viewer. |
| ORIGIN            | Allowed browser origin, default http://localhost:5173.                                                                      |
| LOG_LEVEL         | Pino verbosity, default info.                                                                                               |

Keep .env private. For deployment use a secret manager, individual credentials and a TLS reverse proxy. Rotate credentials by updating API_KEYS and restarting the API. Preserve actor IDs for audit continuity. The 180 requests per minute per IP limit is process-local. Configure proxy trust and shared throttling before scaling. Use `docker compose logs -f app` for request durations, movement IDs and replay events. Back up the database and test restores.

## Troubleshooting

| Symptom                      | What to check                                                                                                                   |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Port 3400 is busy            | Set PORT in .env to an unused port, rerun `npm run docker:up` and update the URLs in your client.                               |
| Docker fails to start        | Run `docker compose ps -a` and `docker compose logs --tail 50 db migrate app`. The migration container should exit with code 0. |
| 401 Unauthorized             | Use the current key from .env in X-API-Key. Recreate the API container if you changed the environment.                          |
| 403 Forbidden                | Check the permissions table and switch to an account allowed to perform the operation.                                          |
| 400 Invalid input            | Omit unused source or destination fields entirely. Use distinct locations, a UUID and a positive integer quantity.              |
| 404 Unknown SKU or warehouse | Check both catalog endpoints or run `npm run seed` for the sample records.                                                      |
| 409 Insufficient stock       | Check the source warehouse balance. A failed transfer changes neither balance.                                                  |
| 503 Service unavailable      | Check database readiness, the migration status and application logs.                                                            |

## Quality and deployment

NestJS with Express runs native JavaScript modules. Zod validates inputs, Prisma handles PostgreSQL, Helmet sets HTTP headers, and Pino logs structured events. Run `npm run lint`, `npm run format:check`, `npm test`, `npm run coverage` and `npm audit`. Use `npm run format` to apply formatting. Husky runs lint-staged before commits and coverage before pushes.

Tests use node:test, strict assertions, Supertest and a migrated PostgreSQL database. Use an isolated development database. Tests generate temporary catalog records and clean them up. Coverage enforces 90% lines, branches and functions under src excluding the process launcher.

CI uploads the coverage report and checks the image via Compose. Successful main pushes publish the tested runtime image to GHCR with commit and latest tags. Run matching migrations before deploying the runtime image elsewhere. If GHCR denies a push, check the package's Manage Actions access settings and grant the repository Write access. The workflow needs contents read and packages write. Publishing an image does not deploy a running cloud service.
