import React, { useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  Check,
  Clock,
  Coffee,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { Subject, SubjectPriority } from '../types';
import {
  buildSmartBunkPlan,
  calculateAttendanceStats,
  DAYS_OF_WEEK,
  matchSlotToSubject,
} from '../utils/attendanceMath';

const PRIORITY_OPTIONS: Array<{
  value: SubjectPriority;
  label: string;
  hint: string;
}> = [
  { value: 'must_attend', label: 'Must Attend', hint: 'Strict prof / core' },
  { value: 'neutral', label: 'Neutral', hint: 'Manageable' },
  { value: 'skip_first', label: 'Boring / Skip First', hint: 'Low priority' },
];

export function BunkPlannerPage() {
  const { user, profile } = useAuth();
  const { subjects, timetable, reminders } = useData();
  const targetAttendance = profile?.targetAttendance ?? 75;

  // Simulated bunk slot IDs for What-If Simulator
  const [simulatedBunkIds, setSimulatedBunkIds] = useState<Set<string>>(
    new Set()
  );
  const [lossPerBunk, setLossPerBunk] = useState<number>(0.75);
  const [simFeedback, setSimFeedback] = useState<string | null>(null);
  const simulatorSectionRef = useRef<HTMLElement | null>(null);

  const handlePriorityChange = async (
    subject: Subject,
    priority: SubjectPriority
  ) => {
    if (!user || subject.priority === priority) return;
    const path = `users/${user.uid}/subjects/${subject.id}`;
    try {
      await updateDoc(doc(db, path), {
        priority,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const bunkPlan = useMemo(
    () =>
      buildSmartBunkPlan(subjects, timetable, reminders, targetAttendance),
    [subjects, timetable, reminders, targetAttendance]
  );

  const toggleSimulatedSlot = (slotId: string) => {
    setSimFeedback(null);
    setSimulatedBunkIds((prev) => {
      const next = new Set(prev);
      if (next.has(slotId)) {
        next.delete(slotId);
      } else {
        next.add(slotId);
      }
      return next;
    });
  };

  const applyRecommendedPlan = () => {
    if (timetable.length === 0) {
      setSimFeedback(
        'No weekly timetable found yet. Scan or add classes on the AI Timetable page first.'
      );
      return;
    }

    if (bunkPlan.recommendations.length === 0) {
      setSimFeedback(
        `No safe bunks can be recommended right now without dropping below ${targetAttendance}% (or subjects are marked Must Attend / blocked by skip-warnings). You can still click classes manually in the simulator below.`
      );
      simulatorSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
      return;
    }

    const ids = bunkPlan.recommendations.map((r) => r.slot.id);
    setSimulatedBunkIds(new Set(ids));
    setSimFeedback(
      `Applied ${ids.length} recommended ${ids.length === 1 ? 'bunk' : 'bunks'} to the What-If Simulator below.`
    );
    simulatorSectionRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  };

  const resetSimulator = () => {
    setSimulatedBunkIds(new Set());
    setSimFeedback(null);
  };

  // End-of-week projection per subject
  const simulatedProjections = useMemo(() => {
    const counts = new Map<
      string,
      { weeklyTotal: number; weeklyBunked: number }
    >();
    for (const s of subjects) {
      counts.set(s.id, { weeklyTotal: 0, weeklyBunked: 0 });
    }

    for (const slot of timetable) {
      if (slot.type === 'Leisure') continue;
      const matched = matchSlotToSubject(slot, subjects);
      if (!matched) continue;
      const entry = counts.get(matched.id);
      if (!entry) continue;
      entry.weeklyTotal += 1;
      if (simulatedBunkIds.has(slot.id)) {
        entry.weeklyBunked += 1;
      }
    }

    return subjects.map((subject) => {
      const entry = counts.get(subject.id) || {
        weeklyTotal: 0,
        weeklyBunked: 0,
      };
      const currentStats = calculateAttendanceStats(
        subject.attended,
        subject.total,
        targetAttendance
      );

      // Assume non-bunked scheduled classes this week are attended
      const simAttended =
        subject.attended + (entry.weeklyTotal - entry.weeklyBunked);
      const simTotal = subject.total + entry.weeklyTotal;
      const simPct = simTotal > 0 ? (simAttended / simTotal) * 100 : 100;
      const weeklyLossPct = entry.weeklyBunked * lossPerBunk;
      const monthlyBunked = entry.weeklyBunked * 4;
      const monthlyLossPct = monthlyBunked * lossPerBunk;
      const monthlyEstPct = Math.max(0, 100 - monthlyLossPct);

      return {
        subject,
        currentPct: currentStats.percentage,
        simAttended,
        simTotal,
        simPct,
        weeklyBunked: entry.weeklyBunked,
        weeklyLossPct,
        monthlyBunked,
        monthlyLossPct,
        monthlyEstPct,
        dropsBelowTarget: simPct < targetAttendance || monthlyEstPct < targetAttendance,
      };
    });
  }, [subjects, timetable, simulatedBunkIds, targetAttendance, lossPerBunk]);

  const monthlyStats = useMemo(() => {
    const safeLoss = Number.isFinite(lossPerBunk) && lossPerBunk > 0 ? lossPerBunk : 0.75;
    const weeklyRecBunks = bunkPlan.recommendations.length;
    const weeklyRecLoss = weeklyRecBunks * safeLoss;
    const monthlyRecBunks = weeklyRecBunks * 4;
    const monthlyRecLoss = monthlyRecBunks * safeLoss;
    const monthlyRecAttendance = Math.max(0, 100 - monthlyRecLoss);
    const maxMonthlyBunksAllowed = Math.floor(
      Math.max(0, 100 - targetAttendance) / safeLoss
    );

    const simWeeklyBunks = simulatedBunkIds.size;
    const simWeeklyLoss = simWeeklyBunks * safeLoss;
    const simMonthlyBunks = simWeeklyBunks * 4;
    const simMonthlyLoss = simMonthlyBunks * safeLoss;
    const simMonthlyAttendance = Math.max(0, 100 - simMonthlyLoss);

    return {
      safeLoss,
      weeklyRecBunks,
      weeklyRecLoss,
      monthlyRecBunks,
      monthlyRecLoss,
      monthlyRecAttendance,
      maxMonthlyBunksAllowed,
      simWeeklyBunks,
      simWeeklyLoss,
      simMonthlyBunks,
      simMonthlyLoss,
      simMonthlyAttendance,
    };
  }, [lossPerBunk, bunkPlan.recommendations.length, simulatedBunkIds.size, targetAttendance]);

  const slotsByDay = useMemo(() => {
    const map = new Map<string, typeof timetable>();
    for (const day of DAYS_OF_WEEK) map.set(day, []);
    for (const slot of timetable) {
      map.get(slot.day)?.push(slot);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.startMinutes - b.startMinutes);
    }
    return map;
  }, [timetable]);

  return (
    <div className="space-y-8">
      {/* Header */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight font-display">
              Smart Bunk Optimizer & Priority Engine
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Tag subject priorities and let the optimizer maximize continuous
              free blocks without dropping below {targetAttendance}%.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={applyRecommendedPlan}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              Simulate Recommended Plan
            </button>
          </div>
        </div>

        {simFeedback && (
          <div className="px-3.5 py-2.5 text-xs font-medium bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-900 rounded-lg">
            {simFeedback}
          </div>
        )}
      </section>

      {/* Monthly Attendance & 0.75% Per-Bunk Loss Calculator */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold font-display">
              Monthly Attendance & Bunk Loss Tracker
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Calculates exact monthly attendance loss across all suggested or
              simulated bunks (4-week monthly cycle).
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <label
              htmlFor="loss-per-bunk-input"
              className="text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
            >
              Loss per bunk (%)
            </label>
            <input
              id="loss-per-bunk-input"
              type="number"
              min={0.1}
              max={10}
              step={0.05}
              value={lossPerBunk}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                setLossPerBunk(Number.isNaN(val) ? 0.75 : Math.max(0.05, Math.min(25, val)));
              }}
              className="w-20 px-2.5 py-1.5 text-sm font-mono tabular-nums text-right rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-1">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Monthly Safe Bunk Cap
            </p>
            <p className="text-2xl font-bold font-mono tabular-nums">
              {monthlyStats.maxMonthlyBunksAllowed} classes
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Max before dropping below {targetAttendance}%
            </p>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-1">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Suggested Plan Loss (Week)
            </p>
            <p className="text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
              -{monthlyStats.weeklyRecLoss.toFixed(2)}%
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {monthlyStats.weeklyRecBunks} bunks × {monthlyStats.safeLoss.toFixed(2)}%
            </p>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-1">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Monthly Pace (Suggested × 4 wks)
            </p>
            <p
              className={`text-2xl font-bold font-mono tabular-nums ${
                monthlyStats.monthlyRecAttendance >= targetAttendance
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {monthlyStats.monthlyRecAttendance.toFixed(2)}%
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {monthlyStats.monthlyRecBunks} bunks/mo · -{monthlyStats.monthlyRecLoss.toFixed(2)}% lost
            </p>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-1">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Active Simulator Loss
            </p>
            <p
              className={`text-2xl font-bold font-mono tabular-nums ${
                monthlyStats.simMonthlyAttendance >= targetAttendance
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              -{monthlyStats.simWeeklyLoss.toFixed(2)}%
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {monthlyStats.simWeeklyBunks} selected · Monthly est: {monthlyStats.simMonthlyAttendance.toFixed(2)}%
            </p>
          </div>
        </div>
      </section>

      {/* Subject Priority & Mood Selector */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-lg font-semibold font-display">
            Subject Priority & Mood Selector
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Must Attend subjects are never suggested for bunking. Boring / Skip
            First subjects are prioritized next to Leisure periods.
          </p>
        </div>

        {subjects.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
            Add subjects on the Dashboard first to configure bunk priorities.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {subjects.map((subject) => {
              const stats = calculateAttendanceStats(
                subject.attended,
                subject.total,
                targetAttendance
              );
              return (
                <div
                  key={subject.id}
                  className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold truncate">
                        {subject.name}
                      </p>
                      <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {stats.percentage.toFixed(1)}%
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {subject.code || 'Course'} ·{' '}
                      {stats.canBunk > 0
                        ? `${stats.canBunk} safe bunks left`
                        : stats.mustAttend > 0
                        ? `Attend next ${stats.mustAttend}`
                        : '0 bunks margin'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start lg:self-auto">
                    {PRIORITY_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        onClick={() => handlePriorityChange(subject, opt.value)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          subject.priority === opt.value
                            ? opt.value === 'must_attend'
                              ? 'bg-rose-600 text-white shadow-sm'
                              : opt.value === 'skip_first'
                              ? 'bg-emerald-600 text-white shadow-sm'
                              : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Recommended Bunk Plan */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold font-display">
                Recommended Bunk Plan for This Week
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Optimized to protect your {targetAttendance}% target while
                creating continuous breaks and early exits.
              </p>
            </div>
            <div className="flex items-center gap-4 shrink-0">
              {bunkPlan.recommendations.length > 0 && (
                <button
                  type="button"
                  onClick={applyRecommendedPlan}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Apply to Simulator
                </button>
              )}
              <div className="text-right">
                <p className="text-2xl font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                  +{bunkPlan.totalFreeHoursGained} hrs
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  -{monthlyStats.weeklyRecLoss.toFixed(2)}% weekly loss
                </p>
              </div>
            </div>
          </div>

          {bunkPlan.recommendations.length === 0 ? (
            <div className="p-6 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg text-center space-y-1.5">
              <p className="text-sm font-medium">
                No safe bunks recommended right now
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Either subjects are below {targetAttendance}%, marked Must
                Attend, or blocked by active skip-warnings.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {bunkPlan.recommendations.map((rec) => (
                <div
                  key={rec.slot.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <span className="font-mono text-xs text-indigo-600 dark:text-indigo-400">
                        {rec.slot.day} · {rec.slot.timeSlot}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{rec.subject.name}</span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {rec.reason}
                    </p>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right">
                      <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                        {rec.benefitTag}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        -{monthlyStats.safeLoss.toFixed(2)}% loss · After bunk:{' '}
                        {rec.projectedPercentage.toFixed(1)}%
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Skip-Warnings Guardrail Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
            <ShieldAlert className="w-5 h-5" />
            <h2 className="text-base font-semibold font-display">
              Active Skip-Warnings
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Assignments and lab submissions flagged in your Exam Tracker
            automatically lock those subjects from bunk recommendations.
          </p>

          {bunkPlan.blockedSubjects.length === 0 ? (
            <p className="text-xs text-slate-400 dark:text-slate-500 py-4">
              No active skip-warnings. Link an assignment in Exam Tracker to
              guard a subject.
            </p>
          ) : (
            <div className="space-y-2.5">
              {bunkPlan.blockedSubjects.map((item, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 space-y-0.5"
                >
                  <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                    {item.subjectName}
                  </p>
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    {item.reason}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Interactive What-If Simulator */}
      <section
        ref={simulatorSectionRef}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6 scroll-mt-20"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold font-display">
              Interactive What-If Bunk Simulator
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Click any upcoming class on the weekly grid to toggle bunking it
              and preview your end-of-week attendance %.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {simulatedBunkIds.size} selected
            </span>
            <button
              onClick={resetSimulator}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* Clickable Weekly Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
          {DAYS_OF_WEEK.map((day) => {
            const daySlots = slotsByDay.get(day) || [];
            return (
              <div
                key={day}
                className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-2 bg-slate-50/50 dark:bg-slate-950/30"
              >
                <p className="text-xs font-semibold font-display text-slate-700 dark:text-slate-300">
                  {day}
                </p>
                {daySlots.length === 0 ? (
                  <p className="text-[11px] text-slate-400 py-4 text-center">
                    No slots
                  </p>
                ) : (
                  daySlots.map((slot) => {
                    if (slot.type === 'Leisure') {
                      return (
                        <div
                          key={slot.id}
                          className="p-2 rounded border border-dashed border-slate-300 dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5"
                        >
                          <Coffee className="w-3 h-3 shrink-0" />
                          <span className="truncate">{slot.subjectName}</span>
                        </div>
                      );
                    }

                    const isBunked = simulatedBunkIds.has(slot.id);
                    const isRecommended = bunkPlan.recommendations.some(
                      (r) => r.slot.id === slot.id
                    );

                    return (
                      <button
                        key={slot.id}
                        type="button"
                        onClick={() => toggleSimulatedSlot(slot.id)}
                        className={`w-full text-left p-2.5 rounded-lg border text-xs transition-colors space-y-1 ${
                          isBunked
                            ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                            : isRecommended
                            ? 'bg-indigo-50/60 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800 hover:border-indigo-400'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-400'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 font-mono text-[10px] tabular-nums">
                          <span>{slot.timeSlot}</span>
                          <span>{isBunked ? 'BUNK' : 'ATTEND'}</span>
                        </div>
                        <p className="font-semibold leading-tight truncate">
                          {slot.subjectName}
                        </p>
                      </button>
                    );
                  })
                )}
              </div>
            );
          })}
        </div>

        {/* End-of-Week & Monthly Impact Table */}
        {subjects.length > 0 && (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Subject</th>
                  <th className="px-4 py-2.5 font-medium text-right">
                    Current %
                  </th>
                  <th className="px-4 py-2.5 font-medium text-right">
                    Bunks (Week)
                  </th>
                  <th className="px-4 py-2.5 font-medium text-right">
                    Weekly Loss
                  </th>
                  <th className="px-4 py-2.5 font-medium text-right">
                    Monthly Pace (×4)
                  </th>
                  <th className="px-4 py-2.5 font-medium text-right">
                    End-of-Week %
                  </th>
                  <th className="px-4 py-2.5 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {simulatedProjections.map((row) => (
                  <tr key={row.subject.id}>
                    <td className="px-4 py-2.5 font-medium">
                      {row.subject.name}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {row.currentPct.toFixed(1)}%
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {row.weeklyBunked}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                      -{row.weeklyLossPct.toFixed(2)}%
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {row.monthlyBunked} bunks (-{row.monthlyLossPct.toFixed(2)}%)
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono font-semibold tabular-nums ${
                        row.dropsBelowTarget
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {row.simPct.toFixed(1)}%
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {row.dropsBelowTarget ? (
                        <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-medium">
                          <AlertOctagon className="w-3.5 h-3.5" />
                          Below {targetAttendance}%
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                          <Check className="w-3.5 h-3.5" />
                          Safe
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
