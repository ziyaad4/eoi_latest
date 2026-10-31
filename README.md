# EOI Capture App

A Next.js app for real-estate sales workflows: staff authentication and roles, projects and inventory, enquiries, Expressions of Interest (EOIs), and payment tracking.

## Requirements

- Node.js compatible with Next.js 16
- npm
- MySQL/MariaDB database

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a local `.env` file and set `DATABASE_URL` to your MySQL/MariaDB connection string. Configure any OTP or Razorpay environment variables required for the flows you intend to test. Never commit `.env` or real credentials.

3. Apply migrations to the database you intend to update and generate Prisma Client:

   ```bash
   npx prisma migrate deploy
   npx prisma generate
   ```

4. Start the development server:

   ```bash
   npm run dev
   ```

5. Open [http://localhost:3000](http://localhost:3000).

## Useful commands

```bash
npm run dev       # Development server
npm run lint      # ESLint
npm test          # Focused unit tests
npm run build     # Production build
npx prisma validate
npx prisma migrate status
```

The app uses Next.js App Router, React, TypeScript, Prisma 7 with the MariaDB adapter, Better Auth, and Razorpay integration. OTP delivery is currently logged locally by the configured development handlers; configure a real provider before production use.

## Project notes

- Staff workflows: `src/app/(staff)/`
- Customer EOI and payment journeys: `src/app/eoi/` and `src/app/pay/`
- Prisma schema and migrations: `prisma/`
- Focused tests: `tests/`
- Workflow verification notes: `docs/`

Review environment configuration, payment-provider settings, OTP delivery, and database migrations before deploying to production.
