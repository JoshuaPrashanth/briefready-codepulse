import { z } from 'zod';
import { analyzeProjectRequest } from '../src/engine/analyzer';

const RequestBodySchema = z.object({
  requestText: z.string().min(3, 'Please paste a project request (at least 3 characters).').max(6000),
  maskPii: z.boolean().optional().default(false),
});

export default async function handler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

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
    res.status(200).json(result);
  } catch (err) {
    res.status(500).json({
      error: 'Analysis failed unexpectedly. Please try again.',
    });
  }
}
