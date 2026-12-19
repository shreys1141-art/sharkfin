# SharkFin

A minimal, full-stack personal finance workspace built for fast clarity without clutter or generative AI.

## Key Features

- **Emergency-Level Health Cards** — Soft green and red semantic shading across Overview, Salary Plan, Accounts, Budgets, Subscriptions, Goals, and Investments based on cash runway, savings rate, debt ratio, budget pace, and portfolio returns (paired with explicit text labels).
- **Overview & Spending Capacity** — Monthly, quarterly, and yearly views tracking net worth, cash runway, total liabilities, remaining interest, monthly EMI, debt-free date, and safe discretionary monthly spend.
- **Salary Plan & Income Sources** — Compares Minimum Survival Salary (EMIs + essentials) against Comfortable Living Salary (adding personal spend, savings, and buffer) with editable targets and income stream tracking.
- **Accounts, Loan Payoff & Yield Projections** — Reducing-balance EMI amortization schedule (principal, APR, remaining interest, future payments, time left, payoff date) plus daily and annual yield projections for savings and FDs.
- **Investments & Multi-Broker Proxies** — Grouped into Stocks, Gold, and Mutual Funds/ETFs with server-side proxy endpoints for Zerodha Kite v3, Groww, and Upstox v2, plus universal CSV import.
- **20-Currency Switcher & Demo Profiles** — Instant conversion across 20 currencies (including Indian lakh/crore compact formatting) with lightweight US and India starter profiles.
- **Quick Answers (Zero-AI Retrieval)** — Ask plain-English questions about your money and receive conversational, human-readable answers straight from your live records using a deterministic hybrid retrieval engine (financial synonym expansion, multi-field Okapi BM25, TF-IDF char-trigram cosine vectors, Reciprocal Rank Fusion, and MMR reranking).
- **Minimal Design** — Clean geometric shark-fin mark, tabular monospace numerals, and curated daily financial wisdom quotes.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Lucide React
- **Backend:** Express, Node.js (native TypeScript), cookie-parser, dotenv
- **Auth & Persistence:** Firebase Authentication (Google Sign-In) & Cloud Firestore (plus local preview mode)
- **Retrieval Engine:** Custom deterministic hybrid search (`server/rag.ts`) with zero LLM dependencies

## Getting Started

1. Install dependencies:
   ```bash
   npm install
