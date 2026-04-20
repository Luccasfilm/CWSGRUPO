import pkg from "pg";
const { Pool } = pkg;
import dotenv from "dotenv";

dotenv.config();

// ── Lead type ──
export interface Lead {
  id: number;
  uid: string;
  name: string;
  phone: string;
  answers: any; 
  created_at: string;
}

// ── Database Setup ──
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : false,
});

// ── Initialize Database ──
export async function initDatabase(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    console.warn("⚠️  DATABASE_URL não configurada! O sistema pode falhar.");
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS leads (
      id            SERIAL PRIMARY KEY,
      uid           TEXT UNIQUE NOT NULL,
      name          TEXT NOT NULL,
      phone         TEXT NOT NULL,
      answers       JSONB DEFAULT '[]',
      created_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_leads_created_at ON leads(created_at DESC);
  `);
  console.log("✅ Banco de dados PostgreSQL inicializado");
}

// ── Insert a new lead ──
export async function insertLead(
  name: string,
  phone: string,
  answers: number[]
): Promise<Lead> {
  const uid = Date.now().toString(36) + Math.random().toString(36).substring(2, 7);

  const res = await pool.query(
    `INSERT INTO leads (uid, name, phone, answers) 
     VALUES ($1, $2, $3, $4) 
     RETURNING *`,
    [uid, name.trim(), phone.trim(), JSON.stringify(answers)]
  );
  
  return res.rows[0];
}

// ── Get all leads (newest first) ──
export async function getAllLeads(): Promise<Lead[]> {
  const res = await pool.query(
    `SELECT id, uid, name, phone, answers, created_at 
     FROM leads 
     ORDER BY created_at DESC`
  );
  return res.rows;
}

// ── Get stats ──
export async function getLeadStats(): Promise<{
  total: number;
  today: number;
  week: number;
}> {
  const res = await pool.query(`
    SELECT 
      COUNT(*) as total,
      COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '1 day') as today,
      COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days') as week
    FROM leads
  `);

  return {
    total: parseInt(res.rows[0].total) || 0,
    today: parseInt(res.rows[0].today) || 0,
    week: parseInt(res.rows[0].week) || 0
  };
}

// ── Delete a lead by uid ──
export async function deleteLeadByUid(uid: string): Promise<boolean> {
  const res = await pool.query(`DELETE FROM leads WHERE uid = $1`, [uid]);
  return (res.rowCount ?? 0) > 0;
}

// ── Export leads ──
export async function getLeadsForExport(): Promise<Lead[]> {
  return getAllLeads();
}

// ── Close Pool ──
export async function closePool(): Promise<void> {
  await pool.end();
}

export default pool;
