import express, { type Request, type Response, type NextFunction } from "express";
import path from "path";
import { fileURLToPath } from "url";
import { dirname } from "path";
import {
  initDatabase,
  insertLead,
  getAllLeads,
  getLeadStats,
  deleteLeadByUid,
  getLeadsForExport,
  closePool,
} from "./database.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = parseInt(process.env.PORT || "3000", 10);

// ── Admin Credentials ──
const ADMIN_USER = process.env.ADMIN_USER || "admin";
const ADMIN_PASS = process.env.ADMIN_PASS || "@Mudar123";

// ── Middleware ──
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// CORS
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  if (_req.method === "OPTIONS") {
    res.sendStatus(200);
    return;
  }
  next();
});

// ── Auth middleware ──
function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith("Bearer ")) {
    res.status(401).json({ error: "Não autorizado." });
    return;
  }

  try {
    const tokenPart = auth.split(" ")[1];
    if (!tokenPart) {
      res.status(401).json({ error: "Token inválido." });
      return;
    }
    const decoded = Buffer.from(tokenPart, "base64").toString("utf8");
    if (!decoded.startsWith(ADMIN_USER + ":")) {
      res.status(401).json({ error: "Token inválido." });
      return;
    }
    next();
  } catch {
    res.status(401).json({ error: "Token inválido." });
  }
}

// ── Serve static files from project root ──
const PUBLIC_DIR = path.join(__dirname, "..");
app.use(express.static(PUBLIC_DIR));

// ══════════════════════════════════════════════
//  API ROUTES
// ══════════════════════════════════════════════

// ── POST /api/leads — Save a new lead ──
app.post("/api/leads", async (req: Request, res: Response) => {
  try {
    const { name, phone, answers } = req.body;

    if (!name || !phone) {
      res.status(400).json({ error: "Nome e telefone são obrigatórios." });
      return;
    }

    const lead = await insertLead(name, phone, answers || []);
    console.log(`✅ Novo lead: ${lead.name} (${lead.phone})`);
    res.status(201).json({ success: true, lead });
  } catch (err) {
    console.error("Erro ao salvar lead:", err);
    res.status(500).json({ error: "Erro interno do servidor." });
  }
});

// ── POST /api/admin/login — Admin login ──
app.post("/api/admin/login", (req: Request, res: Response) => {
  const { username, password } = req.body;

  if (username === ADMIN_USER && password === ADMIN_PASS) {
    const token = Buffer.from(`${ADMIN_USER}:${Date.now()}`).toString(
      "base64"
    );
    res.json({ success: true, token });
    return;
  }

  res.status(401).json({ error: "Credenciais inválidas." });
});

// ── GET /api/leads — List all leads (requires auth) ──
app.get("/api/leads", requireAuth, async (_req: Request, res: Response) => {
  try {
    const [leads, stats] = await Promise.all([getAllLeads(), getLeadStats()]);
    res.json({ leads, ...stats });
  } catch (err) {
    console.error("Erro ao buscar leads:", err);
    res.status(500).json({ error: "Erro interno do servidor." });
  }
});

// ── DELETE /api/leads/:uid — Delete a lead (requires auth) ──
app.delete(
  "/api/leads/:uid",
  requireAuth,
  async (req: Request, res: Response) => {
    try {
      const uid = req.params.uid as string;
      if (!uid) {
        res.status(400).json({ error: "UID é obrigatório." });
        return;
      }
      const deleted = await deleteLeadByUid(uid);
      if (!deleted) {
        res.status(404).json({ error: "Lead não encontrado." });
        return;
      }
      res.json({ success: true });
    } catch (err) {
      console.error("Erro ao remover lead:", err);
      res.status(500).json({ error: "Erro interno do servidor." });
    }
  }
);

// ── GET /api/leads/export — Export CSV (requires auth) ──
app.get(
  "/api/leads/export",
  requireAuth,
  async (_req: Request, res: Response) => {
    try {
      const leads = await getLeadsForExport();

      const questions = [
        "Nível de conhecimento",
        "Tempo disponível por dia",
        "Perfil de investimento",
        "Conhece Surebet?",
        "Valor para começar",
      ];

      const optionsMap = [
        ["Iniciante", "Intermediário", "Avançado"],
        ["Menos de 1 hora", "Entre 1 e 3 horas", "Mais de 3 horas"],
        [
          "Evito ao máximo",
          "Aceito riscos moderados",
          "Busco maiores retornos mesmo com risco",
        ],
        ["Nunca ouvi falar", "Já ouvi, mas não entendo", "Já conheço o conceito"],
        [
          "Até R$ 3.000,00",
          "Entre R$ 3.000,00 e R$ 5.000,00",
          "Acima de R$ 5.000,00",
        ],
      ];

      let csv = "Nome,Telefone," + questions.join(",") + ",Data\n";

      for (const lead of leads) {
        const answersArr: number[] = Array.isArray(lead.answers)
          ? lead.answers
          : [];
        const answersText = answersArr.map((a: number, i: number) => {
          if (optionsMap[i] && optionsMap[i][a] !== undefined)
            return '"' + optionsMap[i][a] + '"';
          return '""';
        });
        while (answersText.length < questions.length) answersText.push('""');

        const date = new Date(lead.created_at).toLocaleString("pt-BR");
        csv += `"${lead.name}","${lead.phone}",${answersText.join(",")},${date}\n`;
      }

      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", "attachment; filename=leads.csv");
      res.send("\uFEFF" + csv);
    } catch (err) {
      console.error("Erro ao exportar:", err);
      res.status(500).json({ error: "Erro ao exportar." });
    }
  }
);

// ── Serve admin page ──
app.get("/admin", (_req: Request, res: Response) => {
  res.sendFile(path.join(PUBLIC_DIR, "admin.html"));
});

// ══════════════════════════════════════════════
//  START SERVER
// ══════════════════════════════════════════════

async function start(): Promise<void> {
  try {
    await initDatabase();

    app.listen(PORT, () => {
      console.log(`\n🚀 Servidor rodando em http://localhost:${PORT}`);
      console.log(`📊 Painel admin em http://localhost:${PORT}/admin`);
      console.log(`🗄️  Conectado ao PostgreSQL\n`);
    });
  } catch (err) {
    console.error("❌ Falha ao iniciar servidor:", err);
    process.exit(1);
  }
}

// Graceful shutdown
process.on("SIGINT", async () => {
  console.log("\n🛑 Encerrando servidor...");
  await closePool();
  process.exit(0);
});

process.on("SIGTERM", async () => {
  await closePool();
  process.exit(0);
});

start();
