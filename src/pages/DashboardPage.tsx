import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Database,
  Minus,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import {
  AttendanceMarkStatus,
  DayOfWeek,
  Subject,
  SubjectPriority,
} from '../types';
import {
  calculateAttendanceStats,
  DAYS_OF_WEEK,
  getLocalDateKey,
  getTodayDayOfWeek,
  matchSlotToSubject,
} from '../utils/attendanceMath';
import { loadDemoSemesterData } from '../utils/demoData';

export function DashboardPage() {
  const { user, profile, updateTargetAttendance } = useAuth();
  const { subjects, timetable, todayLogs, reminders, loadingData } = useData();

  const savedTarget = profile?.targetAttendance ?? 75;
  const [sliderTarget, setSliderTarget] = useState<number | null>(null);
  const effectiveTarget = sliderTarget ?? savedTarget;

  const [seedingDemo, setSeedingDemo] = useState(false);
  const [demoNotice, setDemoNotice] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(getTodayDayOfWeek());
  const [busySlotId, setBusySlotId] = useState<string | null>(null);

  // Add Subject Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newFaculty, setNewFaculty] = useState('');
  const [newAttended, setNewAttended] = useState('0');
  const [newTotal, setNewTotal] = useState('0');
  const [newPriority, setNewPriority] = useState<SubjectPriority>('neutral');
  const [formError, setFormError] = useState<string | null>(null);
  const [savingSubject, setSavingSubject] = useState(false);

  const handleSliderChange = (val: number) => {
    setSliderTarget(val);
  };

  const handleSliderCommit = async () => {
    if (sliderTarget !== null && sliderTarget !== savedTarget) {
      await updateTargetAttendance(sliderTarget);
    }
    setSliderTarget(null);
  };

  const handleLoadDemo = async () => {
    if (!user) return;
    setSeedingDemo(true);
    setDemoNotice(null);
    try {
      await loadDemoSemesterData(user.uid);
      setDemoNotice('Demo B.Tech CSE Semester 5 data loaded.');
    } catch (err) {
      setDemoNotice(
        err instanceof Error ? err.message : 'Failed to load demo data.'
      );
    } finally {
      setSeedingDemo(false);
    }
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setFormError(null);

    const attended = Math.max(0, parseInt(newAttended, 10) || 0);
    const total = Math.max(0, parseInt(newTotal, 10) || 0);

    if (!newName.trim()) {
      setFormError('Subject name is required.');
      return;
    }
    if (attended > total) {
      setFormError('Attended classes cannot exceed total classes held.');
      return;
    }

    setSavingSubject(true);
    const id = `sub_${Date.now()}`;
    const path = `users/${user.uid}/subjects/${id}`;
    try {
      await setDoc(doc(db, path), {
        ownerId: user.uid,
        name: newName.trim().slice(0, 120),
        code: newCode.trim().toUpperCase().slice(0, 30),
        faculty: newFaculty.trim().slice(0, 80),
        attended,
        total,
        priority: newPriority,
        credits: 3,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setShowAddModal(false);
      setNewName('');
      setNewCode('');
      setNewFaculty('');
      setNewAttended('0');
      setNewTotal('0');
      setNewPriority('neutral');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    } finally {
      setSavingSubject(false);
    }
  };

  const handleAdjustAttendance = async (
    subject: Subject,
    deltaAttended: number,
    deltaTotal: number
  ) => {
    if (!user) return;
    const nextTotal = Math.max(0, Math.min(500, subject.total + deltaTotal));
    const nextAttended = Math.max(
      0,
      Math.min(nextTotal, subject.attended + deltaAttended)
    );
    if (nextAttended === subject.attended && nextTotal === subject.total) return;

    const path = `users/${user.uid}/subjects/${subject.id}`;
    try {
      await updateDoc(doc(db, path), {
        attended: nextAttended,
        total: nextTotal,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleDeleteSubject = async (subjectId: string) => {
    if (!user) return;
    const path = `users/${user.uid}/subjects/${subjectId}`;
    try {
      await deleteDoc(doc(db, path));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const todayKey = getLocalDateKey();

  const logBySlotId = useMemo(() => {
    const map = new Map<string, AttendanceMarkStatus>();
    for (const log of todayLogs) {
      map.set(log.slotId, log.status);
    }
    return map;
  }, [todayLogs]);

  const todaysClasses = useMemo(() => {
    return timetable.filter(
      (slot) => slot.day === selectedDay && slot.type !== 'Leisure'
    );
  }, [timetable, selectedDay]);

  const handleQuickMark = async (
    slotId: string,
    timeSlot: string,
    subjectName: string,
    subject: Subject | undefined,
    newStatus: AttendanceMarkStatus
  ) => {
    if (!user || !subject) return;
    const prevStatus = logBySlotId.get(slotId);
    if (prevStatus === newStatus) return;

    setBusySlotId(slotId);

    // Compute exact delta from previous status to newStatus
    let dAttended = 0;
    let dTotal = 0;

    if (prevStatus === 'attended') {
      dAttended -= 1;
      dTotal -= 1;
    } else if (prevStatus === 'bunked') {
      dTotal -= 1;
    }

    if (newStatus === 'attended') {
      dAttended += 1;
      dTotal += 1;
    } else if (newStatus === 'bunked') {
      dTotal += 1;
    }

    const nextTotal = Math.max(0, Math.min(500, subject.total + dTotal));
    const nextAttended = Math.max(
      0,
      Math.min(nextTotal, subject.attended + dAttended)
    );

    const logId = `${todayKey}_${slotId}`;
    const logPath = `users/${user.uid}/attendanceLogs/${logId}`;
    const subPath = `users/${user.uid}/subjects/${subject.id}`;

    try {
      const batch = writeBatch(db);
      const logRef = doc(db, logPath);
      if (prevStatus) {
        batch.update(logRef, {
          status: newStatus,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(logRef, {
          ownerId: user.uid,
          date: todayKey,
          slotId,
          subjectId: subject.id,
          subjectName: subject.name || subjectName,
          timeSlot,
          status: newStatus,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      batch.update(doc(db, subPath), {
        attended: nextAttended,
        total: nextTotal,
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, logPath);
    } finally {
      setBusySlotId(null);
    }
  };

  // Summary KPIs
  const summary = useMemo(() => {
    let totalAttended = 0;
    let totalHeld = 0;
    let safeCount = 0;
    let dangerCount = 0;
    let totalBunkBuffer = 0;

    for (const sub of subjects) {
      totalAttended += sub.attended;
      totalHeld += sub.total;
      const stats = calculateAttendanceStats(
        sub.attended,
        sub.total,
        effectiveTarget
      );
      if (stats.status === 'Safe') safeCount += 1;
      if (stats.status === 'Danger') dangerCount += 1;
      totalBunkBuffer += stats.canBunk;
    }

    const overallPct =
      totalHeld > 0 ? ((totalAttended / totalHeld) * 100).toFixed(1) : '100.0';
    const pendingReminders = reminders.filter(
      (r) => r.status === 'Pending'
    ).length;

    return {
      overallPct,
      totalAttended,
      totalHeld,
      safeCount,
      dangerCount,
      totalBunkBuffer,
      pendingReminders,
    };
  }, [subjects, effectiveTarget, reminders]);

  const activeBunkBlockers = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of reminders) {
      if (r.status === 'Pending' && r.blockBunk) {
        map.set(r.subjectId, r.title);
      }
    }
    return map;
  }, [reminders]);

  return (
    <div className="space-y-8">
      {/* Top Toolbar & Target Slider */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight font-display">
              Attendance Dashboard & Bunk Calculator
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {profile?.semester || 'Semester Overview'} · Real-time bunk margin
              and recovery calculator
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              onClick={handleLoadDemo}
              disabled={seedingDemo}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Database className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              {seedingDemo ? 'Loading Demo...' : 'Load Demo Semester Data'}
            </button>
            <button
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Subject
            </button>
          </div>
        </div>

        {demoNotice && (
          <div className="mt-4 px-3.5 py-2.5 text-xs font-medium bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900 rounded-lg">
            {demoNotice}
          </div>
        )}

        {/* Target Attendance Slider */}
        <div className="mt-6 pt-6 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <label
              htmlFor="target-slider"
              className="text-sm font-semibold block"
            >
              Target Semester Attendance
            </label>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Adjust your university threshold (65% to 95%) to recalculate bunk
              limits instantly.
            </p>
          </div>

          <div className="flex items-center gap-4 min-w-[260px] sm:w-80">
            <input
              id="target-slider"
              type="range"
              min={65}
              max={95}
              step={1}
              value={effectiveTarget}
              onChange={(e) => handleSliderChange(Number(e.target.value))}
              onMouseUp={handleSliderCommit}
              onTouchEnd={handleSliderCommit}
              onKeyUp={handleSliderCommit}
              className="flex-1 accent-blue-600 cursor-pointer"
            />
            <span className="w-16 text-right font-mono text-lg font-bold tabular-nums text-blue-600 dark:text-blue-400">
              {effectiveTarget}%
            </span>
          </div>
        </div>
      </section>

      {/* Summary KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Overall Attendance
          </p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums">
            {summary.overallPct}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {summary.totalAttended} / {summary.totalHeld} classes
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Subjects On Track
          </p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {summary.safeCount} / {subjects.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {summary.dangerCount} need recovery
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Safe Bunks Available
          </p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
            {summary.totalBunkBuffer}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Across safe subjects
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Pending Deadlines
          </p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums">
            {summary.pendingReminders}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {activeBunkBlockers.size} skip-warnings active
          </p>
        </div>
      </section>

      {/* Quick-Mark Today's Classes */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold font-display">
              Quick-Mark Today’s Classes
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Tap Attended, Bunked, or Cancelled to update Firestore counts
              instantly.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
            {DAYS_OF_WEEK.map((day) => (
              <button
                key={day}
                onClick={() => setSelectedDay(day)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  selectedDay === day
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {day}
              </button>
            ))}
          </div>
        </div>

        {todaysClasses.length === 0 ? (
          <div className="py-8 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No scheduled classes found for {selectedDay}.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Scan or add your timetable on the AI Timetable page, or click Load
              Demo Semester Data above.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {todaysClasses.map((slot) => {
              const matchedSubject = matchSlotToSubject(slot, subjects);
              const currentStatus = logBySlotId.get(slot.id);
              const isBusy = busySlotId === slot.id;

              return (
                <div
                  key={slot.id}
                  className="py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <span className="truncate">{slot.subjectName}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      <span>{slot.timeSlot}</span>
                      <span aria-hidden="true">·</span>
                      <span>{slot.type}</span>
                      {slot.room && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{slot.room}</span>
                        </>
                      )}
                      {matchedSubject && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {(
                              (matchedSubject.attended /
                                Math.max(1, matchedSubject.total)) *
                              100
                            ).toFixed(1)}
                            %
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {matchedSubject ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        disabled={isBusy}
                        onClick={() =>
                          handleQuickMark(
                            slot.id,
                            slot.timeSlot,
                            slot.subjectName,
                            matchedSubject,
                            'attended'
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                          currentStatus === 'attended'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Attended
                      </button>

                      <button
                        disabled={isBusy}
                        onClick={() =>
                          handleQuickMark(
                            slot.id,
                            slot.timeSlot,
                            slot.subjectName,
                            matchedSubject,
                            'bunked'
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                          currentStatus === 'bunked'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                        }`}
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Bunked
                      </button>

                      <button
                        disabled={isBusy}
                        onClick={() =>
                          handleQuickMark(
                            slot.id,
                            slot.timeSlot,
                            slot.subjectName,
                            matchedSubject,
                            'cancelled'
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                          currentStatus === 'cancelled'
                            ? 'bg-slate-700 dark:bg-slate-600 text-white border-slate-700'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        Cancelled / Free
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs text-amber-600 dark:text-amber-400">
                      Link subject name to track counts
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Subject-Wise Attendance Cards */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold font-display">
            Subject-Wise Attendance & Bunk Margins
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {subjects.length} subjects
          </span>
        </div>

        {loadingData ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-52 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse"
              />
            ))}
          </div>
        ) : subjects.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
            <h3 className="text-base font-semibold">No subjects added yet</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Add your semester subjects manually or click Load Demo Semester
              Data to preview the Smart Bunk Calculator, Weekly Timetable, and
              Optimizer immediately.
            </p>
            <div className="pt-2 flex items-center justify-center gap-3">
              <button
                onClick={handleLoadDemo}
                disabled={seedingDemo}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
              >
                Load Demo Semester Data
              </button>
              <button
                onClick={() => setShowAddModal(true)}
                className="px-4 py-2 text-sm font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                Add Subject
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {subjects.map((subject) => {
              const stats = calculateAttendanceStats(
                subject.attended,
                subject.total,
                effectiveTarget
              );
              const blockerTitle = activeBunkBlockers.get(subject.id);

              const statusColor =
                stats.status === 'Safe'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : stats.status === 'Borderline'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-rose-600 dark:text-rose-400';

              const barColor =
                stats.status === 'Safe'
                  ? 'bg-emerald-500'
                  : stats.status === 'Borderline'
                  ? 'bg-amber-500'
                  : 'bg-rose-500';

              return (
                <article
                  key={subject.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold font-display truncate">
                          {subject.name}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {subject.code || 'Course'}
                          {subject.faculty ? ` · ${subject.faculty}` : ''}
                        </p>
                      </div>

                      <div
                        className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${statusColor}`}
                      >
                        {stats.status === 'Safe' && (
                          <ShieldCheck className="w-3.5 h-3.5" />
                        )}
                        {stats.status === 'Borderline' && (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                        {stats.status === 'Danger' && (
                          <AlertCircle className="w-3.5 h-3.5" />
                        )}
                        <span>{stats.status}</span>
                      </div>
                    </div>

                    {/* Percentage & Counts */}
                    <div className="pt-2 flex items-baseline justify-between">
                      <span className="text-3xl font-bold font-mono tabular-nums">
                        {stats.percentage.toFixed(1)}%
                      </span>
                      <span className="text-sm text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                        {subject.attended} / {subject.total} held
                      </span>
                    </div>

                    {/* Progress Bar */}
                    <div className="relative h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-200 ${barColor}`}
                        style={{
                          width: `${Math.min(100, Math.max(0, stats.percentage))}%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* Bunk / Recovery Advice */}
                  <div className="space-y-2.5">
                    {stats.mustAttend > 0 ? (
                      <p className="text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200/80 dark:border-rose-900/60 rounded-lg px-3 py-2">
                        Attend the next{' '}
                        <strong className="font-mono tabular-nums">
                          {stats.mustAttend}
                        </strong>{' '}
                        {stats.mustAttend === 1 ? 'class' : 'classes'} in a row
                        to reach {effectiveTarget}%.
                      </p>
                    ) : stats.canBunk > 0 ? (
                      <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-900/60 rounded-lg px-3 py-2">
                        You can safely bunk{' '}
                        <strong className="font-mono tabular-nums">
                          {stats.canBunk}
                        </strong>{' '}
                        {stats.canBunk === 1 ? 'class' : 'classes'} and stay
                        above {effectiveTarget}%.
                      </p>
                    ) : (
                      <p className="text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/60 rounded-lg px-3 py-2">
                        Right on the edge—cannot bunk the next class without
                        dropping below {effectiveTarget}%.
                      </p>
                    )}

                    {blockerTitle && (
                      <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                        Skip-Warning: {blockerTitle}
                      </p>
                    )}

                    {/* Manual +/- controls */}
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => handleAdjustAttendance(subject, 1, 1)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                          title="Mark +1 attended"
                        >
                          <Plus className="w-3 h-3 text-emerald-600" />
                          Present
                        </button>
                        <button
                          onClick={() => handleAdjustAttendance(subject, 0, 1)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                          title="Mark +1 bunked"
                        >
                          <Minus className="w-3 h-3 text-rose-600" />
                          Absent
                        </button>
                      </div>

                      <button
                        onClick={() => handleDeleteSubject(subject.id)}
                        aria-label={`Delete ${subject.name}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Add Subject Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold font-display">
                Add Semester Subject
              </h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddSubject} className="space-y-4">
              {formError && (
                <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg px-3 py-2">
                  {formError}
                </p>
              )}

              <div>
                <label className="block text-xs font-medium mb-1.5">
                  Subject Name *
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Operating Systems"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1.5">
                    Subject Code
                  </label>
                  <input
                    type="text"
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value)}
                    placeholder="e.g., CS302"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5">
                    Faculty
                  </label>
                  <input
                    type="text"
                    value={newFaculty}
                    onChange={(e) => setNewFaculty(e.target.value)}
                    placeholder="e.g., Dr. Iyer"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1.5">
                    Classes Attended
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={newAttended}
                    onChange={(e) => setNewAttended(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5">
                    Total Classes Held
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={newTotal}
                    onChange={(e) => setNewTotal(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1.5">
                  Bunk Priority
                </label>
                <select
                  value={newPriority}
                  onChange={(e) =>
                    setNewPriority(e.target.value as SubjectPriority)
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="must_attend">
                    Must Attend (Strict professor / critical)
                  </option>
                  <option value="neutral">Neutral (Manageable)</option>
                  <option value="skip_first">
                    Boring / Skip First (Low priority)
                  </option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSubject}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg"
                >
                  {savingSubject ? 'Saving...' : 'Save Subject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
