import { Pool } from 'pg';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const GEMINI_API_KEY = process.env.GEMINI_API_KEY!;

async function embedText(text: string): Promise<number[]> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${GEMINI_API_KEY}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'models/text-embedding-004',
      content: { parts: [{ text }] },
    }),
  });
  const data = await res.json();
  return data.embedding.values as number[];
}

export async function ingestDocument(sourceTitle: string, content: string) {
  const vector = await embedText(content);
  const pgVector = `[${vector.join(',')}]`;
  await pool.query(
    'INSERT INTO knowledge_chunks (source_title, content, embedding) VALUES ($1, $2, $3::vector)',
    [sourceTitle, content, pgVector]
  );
}

export async function semanticSearch(query: string, limit = 3) {
  const vector = await embedText(query);
  const pgVector = `[${vector.join(',')}]`;
  const { rows } = await pool.query(
    `SELECT id, source_title, content,
            1 - (embedding <=> $1::vector) AS similarity
     FROM knowledge_chunks
     ORDER BY embedding <=> $1::vector
     LIMIT $2`,
    [pgVector, limit]
  );
  return rows;
}

// Quick demo runner
async function main() {
  await ingestDocument('Architecture Note', 'Use idempotent queue workers with dead-letter queues for durable execution.');
  await ingestDocument('Security Note', 'Lock accounts after 3 failed JWT login attempts and rotate refresh tokens.');

  const matches = await semanticSearch('How do we prevent duplicate background job processing?');
  console.log('Top HNSW Matches:', matches);
  await pool.end();
}

main().catch(console.error);