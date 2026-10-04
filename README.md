# LactoLedger (frontend)

React PWA with three client surfaces: the Staff/Admin app (Milk Intake Records, Farmers, Collection Centers, Disbursements, Inquiries), the Farmer Portal, and the Aggregator dashboard (Aggregator Management). This is the Client Tier skeleton; screens are placeholders.

Final-year academic project, ESOFT Metro Campus / London Metropolitan University

## Prerequisites

- Node.js LTS (developed with v24.21.0)

## Run locally

```
npm install
copy .env.example .env      # Windows
cp .env.example .env        # macOS/Linux
npm run dev
npm run build
```

## Backend and docs

The backend lives in the separate `lactoledger-backend` repo. The SRS and `knowledge_base.md` live in that repo's `docs/` folder.

## Routes (SRS §4.1)

| Route | Surface |
|---|---|
| `/login` | Staff/Admin |
| `/portal/login` | Farmer Portal |
| `/intake/new` | Staff/Admin |
| `/farmers` | Staff/Admin |
| `/collection-centers` | Staff/Admin |
| `/disbursements` | Staff/Admin |
| `/inquiries` | Staff/Admin |
| `/portal/dashboard` | Farmer Portal |
| `/portal/receipts` | Farmer Portal |
| `/portal/inquiries` | Farmer Portal |
| `/aggregator/dashboard` | Aggregator Management |
| `/403` | all |
| `/404` | all |
