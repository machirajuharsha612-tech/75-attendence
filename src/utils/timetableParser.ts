import { DayOfWeek, SlotType } from '../types';
import { parseTimeToMinutes } from './attendanceMath';

export interface ParsedTimetableSlot {
  day: DayOfWeek;
  timeSlot: string;
  startMinutes: number;
  subjectName: string;
  subjectCode: string;
  type: SlotType;
  room: string;
}

const VALID_DAYS: Set<string> = new Set(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
const VALID_TYPES: Set<string> = new Set(['Lecture', 'Lab', 'Leisure']);

export async function parseTimetableWithGemini(
  file: File
): Promise<ParsedTimetableSlot[]> {
  const { dataUrl, mimeType } = await normalizeImageForUpload(file);

  const response = await fetch('/api/parse-timetable', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageBase64: dataUrl,
      mimeType,
    }),
  });

  const rawText = await response.text();
  let payload: {
    slots?: Array<{
      day?: string;
      timeSlot?: string;
      startMinutes?: number;
      subjectName?: string;
      subjectCode?: string;
      type?: string;
      room?: string;
    }>;
    error?: string;
  } = {};

  try {
    payload = JSON.parse(rawText);
  } catch {
    throw new Error(
      response.ok
        ? 'Received an invalid response from the timetable parser.'
        : `Upload failed (HTTP ${response.status}). Please try a smaller or clearer image.`
    );
  }

  if (!response.ok) {
    throw new Error(payload.error || 'Failed to parse timetable image.');
  }

  if (!Array.isArray(payload.slots)) {
    throw new Error('Timetable parser returned invalid data.');
  }

  return payload.slots
    .filter((item) => item && item.subjectName && item.timeSlot)
    .map((item) => {
      const day = VALID_DAYS.has(String(item.day))
        ? (item.day as DayOfWeek)
        : 'Mon';
      const type = VALID_TYPES.has(String(item.type))
        ? (item.type as SlotType)
        : 'Lecture';
      const timeSlot = String(item.timeSlot).trim().slice(0, 40);
      const startMinutes =
        typeof item.startMinutes === 'number' &&
        item.startMinutes >= 0 &&
        item.startMinutes <= 1440
          ? Math.round(item.startMinutes)
          : parseTimeToMinutes(timeSlot);

      return {
        day,
        timeSlot,
        startMinutes,
        subjectName: String(item.subjectName).trim().slice(0, 120),
        subjectCode: String(item.subjectCode || '').trim().slice(0, 30),
        type,
        room: String(item.room || '').trim().slice(0, 40),
      };
    });
}

async function normalizeImageForUpload(
  file: File
): Promise<{ dataUrl: string; mimeType: string }> {
  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await loadImage(objectUrl);
      const maxDim = 1800;
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;

      if (width > maxDim || height > maxDim) {
        const scale = Math.min(maxDim / width, maxDim / height);
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const outMime = 'image/jpeg';
        const dataUrl = canvas.toDataURL(outMime, 0.9);
        return { dataUrl, mimeType: outMime };
      }
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    // Fallback to raw FileReader below if canvas decoding fails
  }

  const dataUrl = await fileToBase64(file);
  const rawType = file.type === 'image/jpg' ? 'image/jpeg' : file.type;
  return {
    dataUrl,
    mimeType: rawType || 'image/png',
  };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image failed to decode.'));
    img.src = src;
  });
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}
