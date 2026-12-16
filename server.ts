import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const distIndexPath = path.resolve(__dirname, 'dist', 'index.html');
const useDevVite =
  process.env.NODE_ENV === 'development' ||
  (process.env.NODE_ENV !== 'production' && !fs.existsSync(distIndexPath));

function getAiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

function detectMimeFromBase64(base64: string, providedMime?: unknown): 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' {
  if (base64.startsWith('iVBORw0KGgo')) return 'image/png';
  if (base64.startsWith('/9j/')) return 'image/jpeg';
  if (base64.startsWith('UklGR')) return 'image/webp';
  if (base64.startsWith('R0lGOD')) return 'image/gif';
  if (providedMime === 'image/jpg') return 'image/jpeg';
  if (typeof providedMime === 'string' && ALLOWED_IMAGE_MIME_TYPES.has(providedMime)) {
    return providedMime as 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
  }
  return 'image/jpeg';
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/parse-timetable', async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        console.error('GEMINI_API_KEY is not configured in server environment.');
        return res.status(500).json({
          error: 'Timetable scanning service is temporarily unavailable.',
        });
      }

      const { imageBase64, mimeType } = req.body as {
        imageBase64?: unknown;
        mimeType?: unknown;
      };

      if (typeof imageBase64 !== 'string' || imageBase64.length < 20) {
        return res.status(400).json({ error: 'Valid base64 image data is required.' });
      }

      const cleanBase64 = imageBase64.includes(',')
        ? imageBase64.split(',')[1].trim()
        : imageBase64.trim();

      const resolvedMime = detectMimeFromBase64(cleanBase64, mimeType);

      const ai = getAiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        store: false,
        system_instruction:
          'You are an academic timetable extraction engine specialized in Indian engineering and college timetables (VIT, NIT, IIT, SRM, Anna University, VTU, Mumbai/Pune/Delhi University formats). Extract every class period from Monday through Saturday accurately. Convert days to 3-letter format ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat"). Normalize timeSlot like "09:00 - 10:00" (24h or clear range) and provide startMinutes as minutes from midnight (e.g., 540 for 09:00, 810 for 13:30). Classify each slot as "Lecture", "Lab", or "Leisure" (use "Leisure" for Free, Library, Sports, Mentoring, Club, Break/Lunch if listed as free period, or Blank slots). If a lab spans 2 hours, output either one combined slot or clear consecutive slots.',
        input: [
          {
            type: 'image',
            mime_type: resolvedMime,
            data: cleanBase64,
          },
          {
            type: 'text',
            text: 'Extract all weekly timetable slots from this image into structured JSON.',
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              slots: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    day: {
                      type: 'string',
                      enum: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
                    },
                    timeSlot: { type: 'string' },
                    startMinutes: { type: 'integer' },
                    subjectName: { type: 'string' },
                    subjectCode: { type: 'string' },
                    type: {
                      type: 'string',
                      enum: ['Lecture', 'Lab', 'Leisure'],
                    },
                    room: { type: 'string' },
                  },
                  required: ['day', 'timeSlot', 'startMinutes', 'subjectName', 'type'],
                },
              },
            },
            required: ['slots'],
          },
        },
      });

      const rawOutput = interaction.output_text?.trim();
      if (!rawOutput) {
        return res.status(502).json({
          error: 'Could not extract slots from this image. Please try a clearer screenshot.',
        });
      }

      const cleanedJson = rawOutput
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      let parsed: { slots?: unknown[] };
      try {
        parsed = JSON.parse(cleanedJson) as { slots?: unknown[] };
      } catch {
        return res.status(502).json({
          error: 'Could not read the timetable format cleanly. Please try a cropped screenshot.',
        });
      }

      if (!Array.isArray(parsed.slots)) {
        return res.status(502).json({
          error: 'No structured timetable slots were returned. Please try another screenshot.',
        });
      }

      return res.json({ slots: parsed.slots });
    } catch (error) {
      console.error('Timetable parse error:', error);
      return res.status(500).json({
        error: 'Failed to analyze the timetable image. Please try a clearer screenshot.',
      });
    }
  });

  app.use((err: unknown, _req: Request, res: Response, next: express.NextFunction) => {
    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
      return res.status(413).json({ error: 'Image is too large. Please upload a smaller or cropped screenshot.' });
    }
    if (err instanceof Error) {
      console.error('Request middleware error:', err);
      return res.status(400).json({ error: 'Invalid request payload.' });
    }
    return next(err);
  });

  if (useDevVite) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AttendEase AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
