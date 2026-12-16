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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/parse-timetable', async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          error: 'GEMINI_API_KEY is not configured in server environment.',
        });
      }

      const { imageBase64, mimeType } = req.body as {
        imageBase64?: unknown;
        mimeType?: unknown;
      };

      if (typeof imageBase64 !== 'string' || imageBase64.length < 20) {
        return res.status(400).json({ error: 'Valid base64 image data is required.' });
      }

      const resolvedMime = typeof mimeType === 'string' && ALLOWED_IMAGE_MIME_TYPES.has(mimeType)
        ? mimeType
        : 'image/png';

      const cleanBase64 = imageBase64.includes(',')
        ? imageBase64.split(',')[1]
        : imageBase64;

      const ai = getAiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        store: false,
        system_instruction:
          'You are an academic timetable extraction engine specialized in Indian engineering and college timetables (VIT, NIT, IIT, SRM, Anna University, VTU, Mumbai/Pune/Delhi University formats). Extract every class period from Monday through Saturday accurately. Convert days to 3-letter format ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat"). Normalize timeSlot like "09:00 - 10:00" (24h or clear range) and provide startMinutes as minutes from midnight (e.g., 540 for 09:00, 810 for 13:30). Classify each slot as "Lecture", "Lab", or "Leisure" (use "Leisure" for Free, Library, Sports, Mentoring, Club, Break/Lunch if listed as free period, or Blank slots). If a lab spans 2 hours, output either one combined slot or clear consecutive slots.',
        input: [
          {
            type: 'image',
            mime_type: resolvedMime as 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif',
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
          error: 'AI returned an empty timetable response. Please try a clearer image.',
        });
      }

      const parsed = JSON.parse(rawOutput) as { slots?: unknown[] };
      if (!Array.isArray(parsed.slots)) {
        return res.status(502).json({
          error: 'Unexpected JSON format returned by timetable parser.',
        });
      }

      return res.json({ slots: parsed.slots });
    } catch (error) {
      console.error('Timetable parse error:', error);
      const message = error instanceof Error ? error.message : 'Failed to parse timetable image.';
      return res.status(500).json({ error: message });
    }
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
