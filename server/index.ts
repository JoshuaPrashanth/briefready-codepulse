import express from 'express';
import { z } from 'zod';
import { analyzeProjectRequest } from '../src/engine/analyzer';

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }
  next();
});
app.use(express.json({ limit: '100kb' }));

const RequestBodySchema = z.object({
  requestText: z.string().min(3, 'Please paste a project request (at least 3 characters).').max(6000),
  maskPii: z.boolean().optional().default(false),
});

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    groqConfigured: Boolean(process.env.GROQ_API_KEY),
  });
});

app.post('/api/analyze', async (req, res) => {
  const parsed = RequestBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid request payload.',
    });
    return;
  }

  try {
    const result = await analyzeProjectRequest({
      rawRequest: parsed.data.requestText,
      maskPiiEnabled: parsed.data.maskPii,
      groqApiKey: process.env.GROQ_API_KEY,
    });
    res.json(result);
  } catch {
    res.status(500).json({ error: 'Analysis failed unexpectedly.' });
  }
});

app.listen(PORT, () => {
  console.log(`BriefReady API running on http://localhost:${PORT}`);
});
