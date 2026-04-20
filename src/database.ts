import sqlite3 from "sqlite3";
import { open, Database as SQLiteDatabase } from "sqlite";
import pkg from "pg";
const { Pool } = pkg;
import path from "path";
import { fileURLToPath } from "url";
import { dirname } from "path";
import dotenv from "dotenv";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ── Lead type ──
export interface Lead {
  id: number;
  uid: string;
  name: string;
  phone: string;
  answers: any; 
  created_at: string;
}

// ── Database instances ──
let sqliteDb: SQLiteDatabase | null = null;
let pgPool: any = null;

const isPostgres = !!process.env.DATABASE_URL;

// ── Initialize Database ──
export async function initDatabase(): Promise<void> {
  if (isPostgres) {
    // ── PostgreSQL Setup (Production/Render) ──
    pgPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : false,
    });

    await pgPool.query(`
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
    console.log("✅ Conectado ao PostgreSQL (Produção)");
  } else {
    // ── SQLite Setup (Local) ──
    const dbPath = path.join(__dirname, "..", "database.sqlite");
    sqliteDb = await open({
      filename: dbPath,
      driver: sqlite3.Database
    });

    await sqliteDb.exec(`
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
    console.log("✅ Conectado ao SQLite (Local)");
  }
}

// ── Insert a new lead ──
export async function insertLead(name: string, phone: string, answers: number[]): Promise<Lead> {
  const uid = Date.now().toString(36) + Math.random().toString(36).substring(2, 7);

  if (isPostgres) {
    const res = await pgPool.query(
      `INSERT INTO leads (uid, name, phone, answers) VALUES ($1, $2, $3, $4) RETURNING *`,
      [uid, name.trim(), phone.trim(), JSON.stringify(answers)]
    );
    return res.rows[0];
  } else {
    const result = await sqliteDb!.run(
      `INSERT INTO leads (uid, name, phone, answers) VALUES (?, ?, ?, ?)`,
      [uid, name.trim(), phone.trim(), JSON.stringify(answers)]
    );
    const row = await sqliteDb!.get(`SELECT * FROM leads WHERE id = ?`, [result.lastID]);
    return { ...row, answers: JSON.parse(row.answers) };
  }
}

// ── Get all leads ──
export async function getAllLeads(): Promise<Lead[]> {
  if (isPostgres) {
    const res = await pgPool.query(`SELECT * FROM leads ORDER BY created_at DESC`);
    return res.rows;
  } else {
    const rows = await sqliteDb!.all(`SELECT * FROM leads ORDER BY created_at DESC`);
    return rows.map(r => ({ ...r, answers: JSON.parse(r.answers) }));
  }
}

// ── Get stats ──
export async function getLeadStats(): Promise<{ total: number; today: number; week: number }> {
  if (isPostgres) {
    const res = await pgPool.query(`
      SELECT 
        COUNT(*) as total,
        COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '1 day') as today,
        COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days') as week
      FROM leads
    `);
    return {
      total: parseInt(res.rows[0].total),
      today: parseInt(res.rows[0].today),
      week: parseInt(res.rows[0].week)
    };
  } else {
    const total = await sqliteDb!.get(`SELECT COUNT(*) as count FROM leads`);
    const today = await sqliteDb!.get(`SELECT COUNT(*) as count FROM leads WHERE created_at >= date('now')`);
    const week = await sqliteDb!.get(`SELECT COUNT(*) as count FROM leads WHERE created_at >= date('now', '-7 days')`);
    return {
      total: total?.count || 0,
      today: today?.count || 0,
      week: week?.count || 0
    };
  }
}

// ── Delete lead ──
export async function deleteLeadByUid(uid: string): Promise<boolean> {
  if (isPostgres) {
    const res = await pgPool.query(`DELETE FROM leads WHERE uid = $1`, [uid]);
    return res.rowCount > 0;
  } else {
    const result = await sqliteDb!.run(`DELETE FROM leads WHERE uid = ?`, [uid]);
    return (result.changes ?? 0) > 0;
  }
}

export async function getLeadsForExport(): Promise<Lead[]> {
  return getAllLeads();
}

export async function closePool(): Promise<void> {
  if (pgPool) await pgPool.end();
  if (sqliteDb) await sqliteDb.close();
}
