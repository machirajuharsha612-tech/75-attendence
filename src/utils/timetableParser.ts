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
  const base64 = await fileToBase64(file);

  const response = await fetch('/api/parse-timetable', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageBase64: base64,
      mimeType: file.type || 'image/png',
    }),
  });

  const payload = (await response.json()) as {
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
  };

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
