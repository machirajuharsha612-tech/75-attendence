import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Circle,
  Plus,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import {
  Reminder,
  ReminderPriority,
  ReminderStatus,
  ReminderType,
} from '../types';

function getCountdownInfo(dueDateStr: string, status: ReminderStatus) {
  if (status === 'Completed') {
    return {
      label: 'Completed',
      tone: 'text-emerald-600 dark:text-emerald-400',
    };
  }
  const dueMs = new Date(dueDateStr).getTime();
  if (Number.isNaN(dueMs)) {
    return { label: 'Scheduled', tone: 'text-slate-500 dark:text-slate-400' };
  }

  const diffMs = dueMs - Date.now();
  if (diffMs < 0) {
    const overdueDays = Math.max(
      1,
      Math.floor(Math.abs(diffMs) / (1000 * 60 * 60 * 24))
    );
    return {
      label: `Overdue (${overdueDays}d)`,
      tone: 'text-rose-600 dark:text-rose-400',
    };
  }

  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  if (diffHours < 24) {
    return {
      label: diffHours <= 1 ? 'Due in <1 hr' : `Due in ${diffHours} hrs`,
      tone: 'text-amber-600 dark:text-amber-400',
    };
  }

  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  return {
    label: `Due in ${diffDays} ${diffDays === 1 ? 'day' : 'days'}`,
    tone:
      diffDays <= 2
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-indigo-600 dark:text-indigo-400',
  };
}

export function RemindersPage() {
  const { user } = useAuth();
  const { reminders, subjects } = useData();

  const [statusFilter, setStatusFilter] = useState<'ALL' | ReminderStatus>(
    'ALL'
  );
  const [showModal, setShowModal] = useState(false);

  const [title, setTitle] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    d.setHours(17, 0, 0, 0);
    return d.toISOString().slice(0, 16);
  });
  const [priority, setPriority] = useState<ReminderPriority>('High');
  const [type, setType] = useState<ReminderType>('Assignment');
  const [blockBunk, setBlockBunk] = useState(true);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const filteredReminders = useMemo(() => {
    const list = reminders.filter((r) => {
      if (statusFilter === 'ALL') return true;
      return r.status === statusFilter;
    });
    // Sort chronologically, pending first
    return [...list].sort((a, b) => {
      if (a.status !== b.status) return a.status === 'Pending' ? -1 : 1;
      return a.dueDate.localeCompare(b.dueDate);
    });
  }, [reminders, statusFilter]);

  const handleCreateReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !title.trim()) return;
    setSaving(true);

    const matchedSub =
      subjects.find((s) => s.id === subjectId) || subjects[0];
    const resolvedSubId = matchedSub?.id || 'general';
    const resolvedSubName = matchedSub?.name || 'General';

    const id = `rem_${Date.now()}`;
    const path = `users/${user.uid}/reminders/${id}`;

    try {
      await setDoc(doc(db, path), {
        ownerId: user.uid,
        title: title.trim().slice(0, 160),
        subjectId: resolvedSubId,
        subjectName: resolvedSubName,
        dueDate: dueDate.slice(0, 40),
        priority,
        status: 'Pending',
        type,
        blockBunk,
        notes: notes.trim().slice(0, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setShowModal(false);
      setTitle('');
      setNotes('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (rem: Reminder) => {
    if (!user) return;
    const nextStatus: ReminderStatus =
      rem.status === 'Pending' ? 'Completed' : 'Pending';
    const path = `users/${user.uid}/reminders/${rem.id}`;
    try {
      await updateDoc(doc(db, path), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleToggleBlockBunk = async (rem: Reminder) => {
    if (!user) return;
    const path = `users/${user.uid}/reminders/${rem.id}`;
    try {
      await updateDoc(doc(db, path), {
        title: rem.title,
        subjectId: rem.subjectId,
        subjectName: rem.subjectName,
        dueDate: rem.dueDate,
        priority: rem.priority,
        status: rem.status,
        type: rem.type,
        blockBunk: !rem.blockBunk,
        notes: rem.notes || '',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleDelete = async (remId: string) => {
    if (!user) return;
    const path = `users/${user.uid}/reminders/${remId}`;
    try {
      await deleteDoc(doc(db, path));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight font-display">
            Assignment & Exam Reminder Tracker
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Track submissions, lab records, and exams chronologically—with
            automatic bunk skip-warnings.
          </p>
        </div>

        <button
          onClick={() => {
            setSubjectId(subjects[0]?.id || 'general');
            setShowModal(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Reminder
        </button>
      </section>

      {/* Filter Bar */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {(['ALL', 'Pending', 'Completed'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === tab
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab === 'ALL' ? `All (${reminders.length})` : tab}
            </button>
          ))}
        </div>
      </div>

      {/* Chronological List */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
        {filteredReminders.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <CalendarClock className="w-7 h-7 text-slate-400 mx-auto" />
            <p className="text-sm font-medium">No reminders here</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Add an upcoming lab record, assignment, or mid-sem exam.
            </p>
          </div>
        ) : (
          filteredReminders.map((rem) => {
            const countdown = getCountdownInfo(rem.dueDate, rem.status);
            const isCompleted = rem.status === 'Completed';
            const formattedDue = new Date(rem.dueDate).toLocaleString(
              undefined,
              {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              }
            );

            return (
              <div
                key={rem.id}
                className={`p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                  isCompleted ? 'opacity-65' : ''
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <button
                    onClick={() => handleToggleStatus(rem)}
                    aria-label={
                      isCompleted ? 'Mark as pending' : 'Mark as completed'
                    }
                    className="mt-0.5 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 shrink-0"
                  >
                    {isCompleted ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Circle className="w-5 h-5" />
                    )}
                  </button>

                  <div className="space-y-1 min-w-0">
                    <p
                      className={`text-sm font-semibold ${
                        isCompleted ? 'line-through' : ''
                      }`}
                    >
                      {rem.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{rem.subjectName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{rem.type}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formattedDue}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{rem.priority} Priority</span>
                    </div>
                    {rem.notes && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 pt-0.5">
                        {rem.notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0 pl-8 md:pl-0">
                  <span
                    className={`text-xs font-semibold font-mono tabular-nums ${countdown.tone}`}
                  >
                    {countdown.label}
                  </span>

                  <button
                    onClick={() => handleToggleBlockBunk(rem)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors ${
                      rem.blockBunk
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                    title="Toggle skip-warning on Bunk Optimizer"
                  >
                    {rem.blockBunk ? (
                      <>
                        <ShieldAlert className="w-3.5 h-3.5" />
                        Do Not Bunk
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Link Skip-Warning
                      </>
                    )}
                  </button>

                  <button
                    onClick={() => handleDelete(rem.id)}
                    aria-label={`Delete ${rem.title}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* Add Reminder Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold font-display">
                Add Assignment or Exam
              </h3>
              <button
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateReminder} className="space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1">Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Lab Record Submission — Unit 3"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Subject
                  </label>
                  <select
                    value={subjectId}
                    onChange={(e) => setSubjectId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {subjects.length === 0 && (
                      <option value="general">General</option>
                    )}
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Type</label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as ReminderType)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="Assignment">Assignment</option>
                    <option value="Lab Record">Lab Record</option>
                    <option value="Exam">Exam</option>
                    <option value="Quiz">Quiz</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Due Date & Time
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(e) =>
                      setPriority(e.target.value as ReminderPriority)
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 cursor-pointer">
                <input
                  type="checkbox"
                  checked={blockBunk}
                  onChange={(e) => setBlockBunk(e.target.checked)}
                  className="mt-0.5 rounded border-amber-400"
                />
                <span className="text-xs text-amber-900 dark:text-amber-200">
                  Link skip-warning (prevent Smart Bunk Optimizer from
                  recommending bunks for this subject until completed)
                </span>
              </label>

              <div>
                <label className="block text-xs font-medium mb-1">
                  Notes (optional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Submission portal link, lab room, or syllabus chapters..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 disabled:opacity-60 rounded-lg"
                >
                  {saving ? 'Saving...' : 'Create Reminder'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
