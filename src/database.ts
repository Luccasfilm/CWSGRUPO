import sqlite3 from "sqlite3";
import { open, Database } from "sqlite";
import path from "path";
import { fileURLToPath } from "url";
import { dirname } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ── Lead type ──
export interface Lead {
  id: number;
  uid: string;
  name: string;
  phone: string;
  answers: number[];
  created_at: string;
}

let db: Database | null = null;

// ── Initialize SQLite ──
export async function initDatabase(): Promise<void> {
  const dbPath = path.join(__dirname, "..", "database.sqlite");
  
  db = await open({
    filename: dbPath,
    driver: sqlite3.Database
  });

  await db.exec(`
    CREATE TABLE IF NOT EXISTS leads (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      uid           TEXT UNIQUE NOT NULL,
      name          TEXT NOT NULL,
      phone         TEXT NOT NULL,
      answers       TEXT DEFAULT '[]',
      created_at    DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_leads_created_at ON leads(created_at DESC);
  `);

  console.log("✅ Banco de dados SQLite inicializado:", dbPath);
}

// ── Insert a new lead ──
export async function insertLead(
  name: string,
  phone: string,
  answers: number[]
): Promise<Lead> {
  if (!db) throw new Error("Banco de dados não inicializado");

  const uid =
    Date.now().toString(36) + Math.random().toString(36).substring(2, 7);

  const result = await db.run(
    `INSERT INTO leads (uid, name, phone, answers) 
     VALUES (?, ?, ?, ?)`,
    [uid, name.trim(), phone.trim(), JSON.stringify(answers)]
  );

  const row = await db.get(`SELECT * FROM leads WHERE id = ?`, [result.lastID]);
  
  return {
    ...row,
    answers: JSON.parse(row.answers)
  };
}

// ── Get all leads (newest first) ──
export async function getAllLeads(): Promise<Lead[]> {
  if (!db) throw new Error("Banco de dados não inicializado");

  const rows = await db.all(
    `SELECT id, uid, name, phone, answers, created_at 
     FROM leads 
     ORDER BY created_at DESC`
  );

  return rows.map(r => ({
    ...r,
    answers: JSON.parse(r.answers)
  }));
}

// ── Get lead counts for stats ──
export async function getLeadStats(): Promise<{
  total: number;
  today: number;
  week: number;
}> {
  if (!db) throw new Error("Banco de dados não inicializado");

  const total = await db.get(`SELECT COUNT(*) as count FROM leads`);
  const today = await db.get(`SELECT COUNT(*) as count FROM leads WHERE created_at >= date('now')`);
  const week = await db.get(`SELECT COUNT(*) as count FROM leads WHERE created_at >= date('now', '-7 days')`);

  return {
    total: total?.count || 0,
    today: today?.count || 0,
    week: week?.count || 0
  };
}

// ── Delete a lead by uid ──
export async function deleteLeadByUid(uid: string): Promise<boolean> {
  if (!db) throw new Error("Banco de dados não inicializado");

  const result = await db.run(`DELETE FROM leads WHERE uid = ?`, [uid]);
  return (result.changes ?? 0) > 0;
}

// ── Export leads for CSV ──
export async function getLeadsForExport(): Promise<Lead[]> {
  return getAllLeads();
}

// ── Graceful shutdown ──
export async function closePool(): Promise<void> {
  if (db) {
    await db.close();
  }
}

export default db;
