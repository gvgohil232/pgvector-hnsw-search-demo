import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Pool } from 'pg';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const GEMINI_API_KEY = process.env.GEMINI_API_KEY!;

const SEED_NOTES = [
  { title: 'Queue Durability', content: 'Use idempotent background workers with dead-letter queues to prevent duplicate processing.' },
  { title: 'API Security', content: 'Lock user accounts after 3 failed JWT login attempts and rotate refresh tokens.' },
  { title: 'AI Extraction', content: 'Parse medical PDFs asynchronously via S3 triggers and validate LLM output against strict JSON schemas.' },
  { title: 'Vector Indexing', content: 'HNSW indexes in PostgreSQL pgvector deliver sub-10ms approximate nearest-neighbor cosine search.' },
];

async function embed(text: string): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('Missing GEMINI_API_KEY');

  const model = 'gemini-embedding-001';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:embedContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: `models/${model}`,
      content: { parts: [{ text }] },
      outputDimensionality: 768,
    }),
  });

  const data = await res.json();
  if (!res.ok || !data.embedding?.values) {
    throw new Error(data.error?.message || 'Embedding request failed');
  }

  return `[${data.embedding.values.join(',')}]`;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    // Auto-seed sample engineering notes on first run if table is empty
    const { rows: countRows } = await pool.query('SELECT COUNT(*)::int AS count FROM knowledge_chunks');
    if (countRows[0].count === 0) {
      for (const note of SEED_NOTES) {
        const vec = await embed(note.content);
        await pool.query(
          'INSERT INTO knowledge_chunks (source_title, content, embedding) VALUES ($1, $2, $3::vector)',
          [note.title, note.content, vec]
        );
      }
    }

    const query = String((req.method === 'POST' ? req.body?.query : req.query?.q) || '').trim();
    if (!query) return res.status(400).json({ error: 'Query is required' });

    const start = Date.now();
    const queryVec = await embed(query);
    const { rows } = await pool.query(
      `SELECT id, source_title, content,
              ROUND((1 - (embedding <=> $1::vector))::numeric, 4) AS similarity
       FROM knowledge_chunks
       ORDER BY embedding <=> $1::vector
       LIMIT 3`,
      [queryVec]
    );

    return res.status(200).json({
      latency_ms: Date.now() - start,
      results: rows,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Search error' });
  }
}