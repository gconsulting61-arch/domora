import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const MODEL_NAME = 'gemini-helium';

const app = express();
app.use(express.json({ limit: '1mb' }));

function requireApiKey(res: Response): boolean {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error:
        'A chave GEMINI_API_KEY não está configurada no servidor. Verifique as definições em Settings > Secrets.',
    });
    return false;
  }
  return true;
}

function readFirebaseApiKey(): string | null {
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { apiKey?: string };
    return typeof raw.apiKey === 'string' && raw.apiKey.length > 0 ? raw.apiKey : null;
  } catch {
    return null;
  }
}

const FIREBASE_WEB_API_KEY = readFirebaseApiKey();
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

async function requireFirebaseAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sessão inválida ou ausente. Inicie sessão novamente.' });
    return;
  }
  const idToken = header.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 4096) {
    res.status(401).json({ error: 'Token de autenticação inválido.' });
    return;
  }
  if (!FIREBASE_WEB_API_KEY) {
    res.status(503).json({ error: 'Verificação de autenticação indisponível no servidor.' });
    return;
  }

  try {
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_WEB_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    );
    if (!verifyRes.ok) {
      res.status(401).json({ error: 'Sessão expirada ou não autorizada.' });
      return;
    }
    const payload = (await verifyRes.json()) as { users?: Array<{ localId?: string }> };
    const uid = payload.users?.[0]?.localId;
    if (!uid) {
      res.status(401).json({ error: 'Utilizador não autorizado.' });
      return;
    }

    const now = Date.now();
    const bucket = rateLimitBuckets.get(uid);
    if (!bucket || now > bucket.resetAt) {
      rateLimitBuckets.set(uid, { count: 1, resetAt: now + 60_000 });
    } else if (bucket.count >= 30) {
      res.status(429).json({ error: 'Limite de pedidos de IA atingido. Aguarde um minuto.' });
      return;
    } else {
      bucket.count += 1;
    }

    next();
  } catch {
    res.status(502).json({ error: 'Não foi possível validar a sessão neste momento.' });
  }
}

function extractGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|403/i.test(raw)) {
    return {
      status: 403,
      message: 'A chave de API Gemini é inválida ou sem permissões. Verifique em Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(raw)) {
    return {
      status: 429,
      message: 'Limite de utilização da API Gemini atingido. Tente novamente dentro de instantes.',
    };
  }
  console.error('Gemini API error:', raw);
  return {
    status: 500,
    message: 'Erro inesperado ao comunicar com o motor de IA. Tente novamente.',
  };
}

const SnapshotSchema = z.object({
  scopeLabel: z.string().max(160),
  currency: z.string().max(10).default('AOA'),
  condominiumsCount: z.number().nonnegative(),
  totalUnits: z.number().nonnegative(),
  occupiedUnits: z.number().nonnegative(),
  vacantUnits: z.number().nonnegative(),
  rentedUnits: z.number().nonnegative(),
  occupancyRate: z.number(),
  totalCharged: z.number(),
  totalCollected: z.number(),
  collectionRate: z.number(),
  overdueAmount: z.number(),
  overdueCount: z.number().nonnegative(),
  totalExpenses: z.number(),
  netOperatingResult: z.number(),
  bankBalance: z.number(),
  openMaintenanceOrders: z.number().nonnegative(),
  urgentMaintenanceOrders: z.number().nonnegative(),
  openSecurityIncidents: z.number().nonnegative(),
  openResidentRequests: z.number().nonnegative(),
  expiringLeasesCount: z.number().nonnegative(),
  topExpenseCategories: z
    .array(z.object({ category: z.string(), amount: z.number() }))
    .max(10)
    .optional(),
  topOverdueUnits: z
    .array(z.object({ unitLabel: z.string(), amount: z.number(), count: z.number() }))
    .max(8)
    .optional(),
});

const AskSchema = z.object({
  snapshot: SnapshotSchema,
  question: z.string().min(2).max(1200),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().max(3000),
      }),
    )
    .max(12)
    .optional(),
});

const DraftSchema = z.object({
  kind: z.enum(['assembly', 'maintenance', 'overdue_reminder', 'request_reply', 'general_notice']),
  condominiumName: z.string().min(1).max(160),
  tone: z.enum(['formal', 'cordial', 'urgente']).default('formal'),
  details: z.string().min(5).max(1500),
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, aiConfigured: Boolean(process.env.GEMINI_API_KEY) });
});

app.post('/api/ai/executive-briefing', requireFirebaseAuth, async (req: Request, res: Response) => {
  if (!requireApiKey(res)) return;
  const parsed = SnapshotSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados de análise inválidos.' });
    return;
  }

  try {
    const data = parsed.data;
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      store: false,
      system_instruction:
        'És um diretor executivo sénior e analista financeiro de gestão condominial em Angola (moeda habitual: Kwanza/AOA). ' +
        'Responde sempre em português de Portugal com terminologia de Angola. ' +
        'Analisa apenas os dados reais fornecidos. Nunca inventes números nem pressuponhas valores ausentes. ' +
        'Se os valores forem zero por ausência de registos, indica claramente que a base ainda está em fase inicial de carregamento.',
      input:
        `Analisa o seguinte retrato real do portfólio e produz um diagnóstico executivo objetivo:\n` +
        JSON.stringify(data, null, 2),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            healthScoreLabel: {
              type: 'string',
              enum: ['Excelente', 'Estável', 'Atenção', 'Crítico'],
            },
            executiveSummary: { type: 'string' },
            risks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  severity: { type: 'string', enum: ['alta', 'média', 'baixa'] },
                  detail: { type: 'string' },
                  action: { type: 'string' },
                },
                required: ['title', 'severity', 'detail', 'action'],
              },
            },
            opportunities: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  detail: { type: 'string' },
                  expectedImpact: { type: 'string' },
                },
                required: ['title', 'detail', 'expectedImpact'],
              },
            },
            actionPlan: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['healthScoreLabel', 'executiveSummary', 'risks', 'opportunities', 'actionPlan'],
        },
      },
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      res.status(502).json({ error: 'Resposta vazia do motor de IA.' });
      return;
    }
    res.json(JSON.parse(text));
  } catch (err) {
    const info = extractGeminiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

app.post('/api/ai/ask', requireFirebaseAuth, async (req: Request, res: Response) => {
  if (!requireApiKey(res)) return;
  const parsed = AskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Pergunta ou contexto inválidos.' });
    return;
  }

  try {
    const { snapshot, question, history } = parsed.data;
    const historyBlock = (history || [])
      .map((m) => `${m.role === 'user' ? 'Gestor' : 'Analista'}: ${m.text}`)
      .join('\n');

    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      store: false,
      system_instruction:
        'És o analista executivo da plataforma DOMORA de gestão imobiliária e condominial em Angola. ' +
        'Responde de forma direta, objetiva, em português de Portugal (terminologia Angola, Kz/AOA), usando apenas os indicadores fornecidos. ' +
        'Se um dado não constar no resumo, informa claramente que não está disponível. Evita jargão técnico e nunca uses tabelas markdown gigantes; usa parágrafos curtos ou tópicos simples.',
      input:
        `Indicadores reais atuais (${snapshot.scopeLabel}):\n${JSON.stringify(snapshot)}\n\n` +
        (historyBlock ? `Histórico recente:\n${historyBlock}\n\n` : '') +
        `Pergunta do gestor: ${question}`,
    });

    const answer = interaction.output_text?.trim();
    if (!answer) {
      res.status(502).json({ error: 'Não foi possível gerar resposta.' });
      return;
    }
    res.json({ answer });
  } catch (err) {
    const info = extractGeminiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

app.post('/api/ai/draft', requireFirebaseAuth, async (req: Request, res: Response) => {
  if (!requireApiKey(res)) return;
  const parsed = DraftSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Parâmetros do comunicado inválidos.' });
    return;
  }

  const kindLabels: Record<z.infer<typeof DraftSchema>['kind'], string> = {
    assembly: 'Convocatória de Assembleia de Condóminos',
    maintenance: 'Aviso de Manutenção Programada',
    overdue_reminder: 'Lembrete Cordial de Quota em Atraso',
    request_reply: 'Resposta Formal a Ocorrência / Pedido de Morador',
    general_notice: 'Comunicado Oficial aos Moradores',
  };

  try {
    const { kind, condominiumName, tone, details } = parsed.data;
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      store: false,
      system_instruction:
        'És um redactor institucional especializado em administração de condomínios em Angola. ' +
        'Escreve em português de Portugal claro, respeitoso e pronto a publicar/enviar aos moradores. ' +
        'Não inventes datas, IBANs ou valores que não estejam nos detalhes fornecidos; deixa campos entre [ ] se algum detalhe estiver em falta.',
      input:
        `Tipo de documento: ${kindLabels[kind]}\n` +
        `Condomínio: ${condominiumName}\n` +
        `Tom desejado: ${tone}\n` +
        `Detalhes e contexto:\n${details}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            body: { type: 'string' },
          },
          required: ['title', 'body'],
        },
      },
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      res.status(502).json({ error: 'Não foi possível redigir o comunicado.' });
      return;
    }
    res.json(JSON.parse(text));
  } catch (err) {
    const info = extractGeminiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

async function start() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DOMORA server running on http://localhost:${PORT}`);
  });
}

void start();
