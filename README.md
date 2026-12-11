# TypeScript + PostgreSQL (`pgvector` HNSW) Semantic Search Demo

Minimal example showing how to store text embeddings in PostgreSQL using `pgvector` and query nearest neighbors with an **HNSW** cosine-distance index.

## Stack
- TypeScript + `pg`
- PostgreSQL + `pgvector` (`HNSW` index with `vector_cosine_ops`)
- Gemini Embeddings API (`768` dimensions)

## Setup
1. Enable `vector` extension and run `schema.sql`.
2. Set `DATABASE_URL` and `GEMINI_API_KEY`.
3. Run `npx tsx index.ts` (or compile with `tsc`).