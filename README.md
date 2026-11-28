# CompanyOS AI

CompanyOS is an AI-assisted company operations platform. The current codebase includes organization management, role-based access control, a CEO assistant, CRM and sales operations, marketing capabilities, finance data models, approval workflows, executive reporting, and selected integrations.

**Current product maturity:** this is not yet a complete autonomous company operating system. The CEO assistant is the primary operational AI interface. Agent records for Sales, Marketing and Finance do not, by themselves, represent independent workers. Company-wide task orchestration, durable workflow execution and independently running specialized agents remain planned work.

## Current engineering status

- Security and assistant-tool authorization hardening is in progress on the isolated branch `security/ceo-action-hardening`.
- The current product gaps and audit scope are documented in [Current Product Status Audit](docs/CURRENT_PRODUCT_STATUS_AUDIT.md).
- The proposed company-wide task and workflow architecture is documented in [Task and Workflow Engine Design](docs/COMPANY_TASK_WORKFLOW_ENGINE_DESIGN.md).
- The historical foundation-phase report is retained in [Progress Report](PROGRESS_REPORT.md).

No claim of production readiness or complete multi-agent orchestration should be inferred from the presence of agent records or assistant tools.

## Stack

- Next.js 15 (App Router), React 19, TypeScript
- Tailwind CSS and shadcn/ui
- PostgreSQL and Prisma ORM
- Supabase Auth
- React Query, Zod

## Local development

1. Install the dependencies:
   ```bash
   npm install
   ```
2. Configure local environment variables using `.env.example`.
3. Generate the Prisma client:
   ```bash
   npx prisma generate
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```

The app runs at `http://localhost:3000`.

### Database migration warning

Do not run `npx prisma migrate dev`, `npx prisma migrate deploy`, `npx prisma db push`, or Supabase DDL commands against the connected CompanyOS Supabase project until the migration history has been reconciled and a reviewed migration plan has been approved.

The connected Supabase project records 22 migrations, while this repository currently contains one Prisma migration directory. The existing initial Prisma migration is documented as a historical baseline intended to be marked applied, not blindly replayed against a live database. See the migration constraints in [Current Product Status Audit](docs/CURRENT_PRODUCT_STATUS_AUDIT.md) and [Task and Workflow Engine Design](docs/COMPANY_TASK_WORKFLOW_ENGINE_DESIGN.md).

For isolated local development, use a disposable local PostgreSQL database and a separately reviewed migration workflow. Never point a local reset or migration command at production credentials.

## Docker

The Docker Compose configuration starts a local PostgreSQL container and the application. Before applying migrations, confirm that the configured database is the disposable local database and that the migration chain has been reviewed.

## Project structure

- `src/app/`: application pages and API routes
- `src/lib/assistant/`: CEO assistant tools, execution and authorization
- `src/lib/integrations/`: integration registry and permission checks
- `prisma/schema.prisma`: application data model
- `docs/`: product audits and architecture designs

## Useful scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Build the application |
| `npm run lint` | Run ESLint |
| `npm run format` | Run Prettier |
| `npm run type-check` | Run TypeScript checks |
| `npm run prisma:migrate` | Prisma migration script — use only with a reviewed, isolated database |
| `npm run prisma:studio` | Open Prisma Studio |
| `npm run db:seed` | Seed the RBAC permission catalog |
