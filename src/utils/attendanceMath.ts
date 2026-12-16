import { DayOfWeek, Reminder, Subject, TimetableSlot } from '../types';

export interface AttendanceStats {
  percentage: number;
  status: 'Safe' | 'Borderline' | 'Danger';
  canBunk: number;
  mustAttend: number;
}

export function calculateAttendanceStats(
  attended: number,
  total: number,
  targetPercent: number
): AttendanceStats {
  if (total <= 0) {
    return {
      percentage: 100,
      status: 'Safe',
      canBunk: 0,
      mustAttend: 0,
    };
  }

  const percentage = (attended / total) * 100;
  const clampedTarget = Math.min(95, Math.max(65, targetPercent));

  if (percentage >= clampedTarget) {
    // Max X such that attended / (total + X) >= target / 100
    const rawBunk = Math.floor((100 * attended - clampedTarget * total) / clampedTarget);
    const canBunk = Math.max(0, rawBunk);
    return {
      percentage,
      status: canBunk >= 1 ? 'Safe' : 'Borderline',
      canBunk,
      mustAttend: 0,
    };
  }

  // Min X such that (attended + X) / (total + X) >= target / 100
  const rawAttend = Math.ceil(
    (clampedTarget * total - 100 * attended) / (100 - clampedTarget)
  );
  const mustAttend = Math.max(1, rawAttend);
  const status = percentage >= clampedTarget - 3 ? 'Borderline' : 'Danger';

  return {
    percentage,
    status,
    canBunk: 0,
    mustAttend,
  };
}

export function parseTimeToMinutes(timeSlot: string): number {
  const match = timeSlot.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!match) return 540;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const meridiem = match[3]?.toUpperCase();

  if (meridiem === 'PM' && hours < 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;

  // Heuristic for Indian college timetables without AM/PM (1:00 to 6:00 is usually PM)
  if (!meridiem && hours >= 1 && hours <= 6) {
    hours += 12;
  }

  return Math.max(0, Math.min(1440, hours * 60 + minutes));
}

export const DAYS_OF_WEEK: DayOfWeek[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function getTodayDayOfWeek(): DayOfWeek {
  const idx = new Date().getDay(); // 0=Sun, 1=Mon...6=Sat
  const map: Record<number, DayOfWeek> = {
    1: 'Mon',
    2: 'Tue',
    3: 'Wed',
    4: 'Thu',
    5: 'Fri',
    6: 'Sat',
  };
  return map[idx] ?? 'Mon';
}

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface BunkRecommendation {
  slot: TimetableSlot;
  subject: Subject;
  score: number;
  reason: string;
  projectedPercentage: number;
  benefitTag: string;
}

export interface BunkPlanSummary {
  recommendations: BunkRecommendation[];
  blockedSubjects: { subjectName: string; reason: string }[];
  totalFreeHoursGained: number;
}

export function matchSlotToSubject(
  slot: TimetableSlot,
  subjects: Subject[]
): Subject | undefined {
  if (slot.subjectId) {
    const byId = subjects.find((s) => s.id === slot.subjectId);
    if (byId) return byId;
  }
  const slotName = slot.subjectName.trim().toLowerCase();
  const slotCode = (slot.subjectCode || '').trim().toLowerCase();
  return subjects.find(
    (s) =>
      (slotCode && s.code.trim().toLowerCase() === slotCode) ||
      s.name.trim().toLowerCase() === slotName ||
      s.name.trim().toLowerCase().includes(slotName) ||
      slotName.includes(s.name.trim().toLowerCase())
  );
}

export function buildSmartBunkPlan(
  subjects: Subject[],
  timetable: TimetableSlot[],
  reminders: Reminder[],
  targetPercent: number
): BunkPlanSummary {
  const blockedMap = new Map<string, string>();

  for (const rem of reminders) {
    if (rem.status === 'Pending' && rem.blockBunk) {
      blockedMap.set(
        rem.subjectId,
        `${rem.type}: "${rem.title}" due soon — do not bunk!`
      );
    }
  }

  // Group slots by day sorted chronologically
  const slotsByDay = new Map<DayOfWeek, TimetableSlot[]>();
  for (const day of DAYS_OF_WEEK) {
    slotsByDay.set(day, []);
  }
  for (const slot of timetable) {
    const list = slotsByDay.get(slot.day);
    if (list) list.push(slot);
  }
  for (const list of slotsByDay.values()) {
    list.sort((a, b) => a.startMinutes - b.startMinutes);
  }

  // Count weekly scheduled slots per subject (needed for freshly imported 0/0 subjects)
  const weeklySlotCountBySubject = new Map<string, number>();
  for (const slot of timetable) {
    if (slot.type === 'Leisure') continue;
    const sub = matchSlotToSubject(slot, subjects);
    if (sub) {
      weeklySlotCountBySubject.set(
        sub.id,
        (weeklySlotCountBySubject.get(sub.id) || 0) + 1
      );
    }
  }

  const candidates: BunkRecommendation[] = [];

  for (const day of DAYS_OF_WEEK) {
    const daySlots = slotsByDay.get(day) || [];
    for (let i = 0; i < daySlots.length; i++) {
      const slot = daySlots[i];
      if (slot.type === 'Leisure') continue;

      const subject = matchSlotToSubject(slot, subjects);
      if (!subject) continue;

      if (blockedMap.has(subject.id)) continue;
      if (subject.priority === 'must_attend') continue;

      const weeklyCount = weeklySlotCountBySubject.get(subject.id) || 0;
      const stats = calculateAttendanceStats(
        subject.attended,
        subject.total,
        targetPercent
      );

      let availableBunkMargin = stats.canBunk;
      if (subject.total === 0 && weeklyCount > 0) {
        // Fresh semester: max bunks k such that (weeklyCount - k) / weeklyCount >= targetPercent / 100
        availableBunkMargin = Math.max(
          0,
          Math.floor(weeklyCount * (1 - targetPercent / 100))
        );
      }

      if (availableBunkMargin <= 0) continue;

      const prevSlot = i > 0 ? daySlots[i - 1] : null;
      const nextSlot = i < daySlots.length - 1 ? daySlots[i + 1] : null;

      let score = 0;
      const reasons: string[] = [];
      let benefitTag = 'Safe buffer';

      if (subject.priority === 'skip_first') {
        score += 35;
        reasons.push('Marked Boring / Skip First');
      } else {
        score += 15;
        reasons.push('Neutral priority with buffer');
      }

      if (slot.type === 'Lecture') {
        score += 10;
      } else {
        // Labs usually carry heavier weight / harder to make up
        score -= 10;
      }

      const adjacentToLeisure =
        prevSlot?.type === 'Leisure' || nextSlot?.type === 'Leisure';
      if (adjacentToLeisure) {
        score += 30;
        reasons.push('Adjacent to Leisure period (creates 2-hr break)');
        benefitTag = '2-hour continuous break';
      } else if (i === 0) {
        score += 22;
        reasons.push('First period of the day (sleep in / late arrival)');
        benefitTag = 'Late campus arrival';
      } else if (i === daySlots.length - 1) {
        score += 24;
        reasons.push('Last period of the day (early campus exit)');
        benefitTag = 'Early campus exit';
      }

      score += Math.min(20, availableBunkMargin * 4);

      candidates.push({
        slot,
        subject,
        score,
        reason: reasons.join(' · '),
        projectedPercentage: stats.percentage,
        benefitTag,
      });
    }
  }

  // Sort candidates highest score first, then greedily allocate respecting each subject's safe bunk limit
  candidates.sort((a, b) => b.score - a.score);

  const simulatedTotals = new Map<
    string,
    { attended: number; total: number; bunksAllocated: number }
  >();
  for (const s of subjects) {
    simulatedTotals.set(s.id, {
      attended: s.attended,
      total: s.total,
      bunksAllocated: 0,
    });
  }

  const recommendations: BunkRecommendation[] = [];

  for (const candidate of candidates) {
    const sim = simulatedTotals.get(candidate.subject.id);
    if (!sim) continue;

    if (candidate.subject.total === 0) {
      const weeklyCount =
        weeklySlotCountBySubject.get(candidate.subject.id) || 0;
      const nextBunks = sim.bunksAllocated + 1;
      const attendedThisWeek = weeklyCount - nextBunks;
      if (weeklyCount > 0 && attendedThisWeek >= 1) {
        const weekPct = (attendedThisWeek / weeklyCount) * 100;
        if (weekPct >= targetPercent) {
          sim.bunksAllocated = nextBunks;
          recommendations.push({
            ...candidate,
            projectedPercentage: weekPct,
          });
        }
      }
    } else {
      const nextTotal = sim.total + 1;
      const nextPct = (sim.attended / nextTotal) * 100;
      if (nextPct >= targetPercent) {
        sim.total = nextTotal;
        sim.bunksAllocated += 1;
        recommendations.push({
          ...candidate,
          projectedPercentage: nextPct,
        });
      }
    }
  }

  const blockedSubjects = Array.from(blockedMap.entries()).map(
    ([subjectId, reason]) => {
      const sub = subjects.find((s) => s.id === subjectId);
      return {
        subjectName: sub?.name || 'Subject',
        reason,
      };
    }
  );

  return {
    recommendations,
    blockedSubjects,
    totalFreeHoursGained: recommendations.length,
  };
}
