# Inventory backend flow

## Architecture

```mermaid
flowchart LR
  Client -->|HTTP| Middleware[Express middleware]
  Middleware --> Controller[Nest controller]
  Controller --> Policy[Role policy]
  Controller --> Zod[Schema validation]
  Controller -->|Stock commands| Service[Inventory service]
  Controller -->|Catalog and reports| Repository[Inventory repository]
  Service --> Repository
  Repository --> Prisma --> DB[(PostgreSQL)]
  Middleware --> Log[Pino]
  Service --> Log
```

The application factory wires a single Prisma client to the repository and injects it into the service. A controller factory binds Nest routes, permissions, validation and Swagger metadata using JavaScript decorators called as functions. The shared authorization policy maps opaque account keys to read, move and manage capabilities. The global filter maps exceptions to HTTP responses.

## Data model

```mermaid
erDiagram
  Product ||--o{ Balance : stocked
  Warehouse ||--o{ Balance : holds
  Product ||--o{ Movement : identifies
  Warehouse o|--o{ Movement : source
  Warehouse o|--o{ Movement : destination
  Product {
    varchar sku PK
    varchar name
    int reorderPoint
  }
  Warehouse {
    varchar code PK
    varchar name
  }
  Balance {
    varchar sku PK,FK
    varchar warehouse PK,FK
    int quantity
  }
  Movement {
    int id PK
    uuid requestId UK
    string actor
    varchar sku FK
    varchar source FK
    varchar destination FK
    int quantity
    datetime createdAt
  }
```

Account configuration lives outside the database. The ledger stores the actor identifier at the time of the operation. Foreign keys protect catalog references. PostgreSQL checks enforce nonnegative balances, nonnegative thresholds, positive movements and distinct endpoints. The API exposes no edit or delete operations on the ledger.

## Request lifecycle

```mermaid
sequenceDiagram
  participant C as Client
  participant A as API
  participant S as Service
  participant D as Database
  C->>A: POST /movements with key and requestId
  A->>A: Generate HTTP trace ID, check role and validate body
  A->>S: Move stock for actor
  S->>D: Begin and insert ledger entry
  alt Duplicate UUID
    D-->>S: Unique conflict and rollback
    S->>D: Read committed movement
    S-->>A: Original entry if identical, otherwise conflict
  else New UUID
    S->>D: Lock product and update balances
    alt Invalid reference, insufficient units or overflow
      D-->>S: Roll back ledger and balances
      S-->>A: Error
    else Valid movement
      S->>D: Commit
      S-->>A: Persisted entry
    end
  end
  A-->>C: HTTP response with X-Request-ID
```

Use a fresh body requestId per business operation. A retry by the same actor with the same SKU, endpoints and quantity returns the original result. Each HTTP attempt has its own independent trace ID. A failed transaction leaves the business UUID available for retry.

## Stock workflows

```mermaid
flowchart TD
  M[Validated movement] --> S{Source supplied?}
  S -->|Yes| Debit[Debit only if quantity is sufficient]
  S -->|No| Credit[Credit destination]
  Debit --> D{Destination supplied?}
  D -->|No| Issue[Issue]
  D -->|Yes| Credit
  Credit --> R[Receipt or transfer]
  Issue --> Commit[Commit ledger and balances]
  R --> Commit
```

A product row lock serializes movements for one SKU, including transfers in opposite directions. Independent SKUs can proceed concurrently. This can limit throughput for very popular SKUs. The guarded debit prevents overselling and the credit checks integer capacity before addition. A failure reverses every step of the transaction.

Balances support direct reads without summing the ledger. A composite primary key supports per-SKU lookups. A warehouse-first index covers location filtering. A join compares each recorded balance with its product threshold before pagination. The API reads PostgreSQL directly to keep availability current. History uses descending ledger ID and offset pagination. Concurrent inserts can shift pages.

## Build and deployment

```mermaid
flowchart LR
  Push[Push or pull request] --> DB[Start isolated database]
  DB --> Migrate[Generate, migrate and seed]
  Migrate --> Checks[Lint, format, audit and coverage]
  Checks --> Artifact[Coverage report]
  Checks --> Docker[Compose build]
  Docker --> Ready[Migration exit and health checks]
  Ready --> Main{Main push?}
  Main -->|Yes| GHCR[Publish SHA and latest]
  Main -->|No| Cleanup[CI cleanup]
  GHCR --> Cleanup
```

The migration stage includes Prisma CLI. The runtime stage copies production dependencies and generated client files and starts as the node user. Shutdown hooks disconnect the database. Keep the deployment environment and database credentials out of the image.
