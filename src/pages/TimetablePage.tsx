import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarPlus,
  Coffee,
  Edit3,
  ImageUp,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { DayOfWeek, SlotType, TimetableSlot } from '../types';
import { DAYS_OF_WEEK, parseTimeToMinutes } from '../utils/attendanceMath';
import {
  ParsedTimetableSlot,
  parseTimetableWithGemini,
} from '../utils/timetableParser';

export function TimetablePage() {
  const { user } = useAuth();
  const { timetable, subjects, loadingData } = useData();

  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [parsedSlots, setParsedSlots] = useState<ParsedTimetableSlot[] | null>(
    null
  );
  const [importing, setImporting] = useState(false);
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Add / Edit Slot Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<TimetableSlot | null>(null);
  const [formDay, setFormDay] = useState<DayOfWeek>('Mon');
  const [formTimeSlot, setFormTimeSlot] = useState('09:00 - 10:00');
  const [formSubjectName, setFormSubjectName] = useState('');
  const [formSubjectCode, setFormSubjectCode] = useState('');
  const [formType, setFormType] = useState<SlotType>('Lecture');
  const [formRoom, setFormRoom] = useState('');
  const [savingSlot, setSavingSlot] = useState(false);

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    if (file.type && !file.type.startsWith('image/')) {
      setScanError('Please select an image file (PNG, JPG, WebP, etc.).');
      return;
    }

    setScanError(null);
    setParsedSlots(null);

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    setScanning(true);

    try {
      const slots = await parseTimetableWithGemini(file);
      if (slots.length === 0) {
        setScanError(
          'No class periods were detected in this image. Try cropping closer to the timetable grid.'
        );
      } else {
        setParsedSlots(slots);
      }
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Failed to analyze timetable.'
      );
    } finally {
      setScanning(false);
    }
  };

  const latestFileHandlerRef = useRef(handleFileSelected);
  latestFileHandlerRef.current = handleFileSelected;

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i += 1) {
        if (items[i].type.startsWith('image/')) {
          const pastedFile = items[i].getAsFile();
          if (pastedFile) {
            event.preventDefault();
            void latestFileHandlerRef.current(pastedFile);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const handleImportParsedSlots = async () => {
    if (!user || !parsedSlots || parsedSlots.length === 0) return;
    setImporting(true);
    setScanError(null);

    try {
      const batch = writeBatch(db);

      if (replaceExisting) {
        for (const existingSlot of timetable) {
          batch.delete(doc(db, 'users', user.uid, 'timetable', existingSlot.id));
        }
      }

      // Auto-create subjects that don't exist yet (excluding Leisure slots)
      const subjectMap = new Map<string, string>();
      for (const s of subjects) {
        subjectMap.set(s.name.trim().toLowerCase(), s.id);
        if (s.code) subjectMap.set(s.code.trim().toLowerCase(), s.id);
      }

      let idx = 0;
      for (const slot of parsedSlots) {
        idx += 1;
        let linkedSubjectId = '';
        if (slot.type !== 'Leisure') {
          const nameKey = slot.subjectName.trim().toLowerCase();
          const codeKey = slot.subjectCode.trim().toLowerCase();
          linkedSubjectId =
            subjectMap.get(nameKey) ||
            (codeKey ? subjectMap.get(codeKey) : '') ||
            '';

          if (!linkedSubjectId) {
            linkedSubjectId = `sub_ai_${Date.now()}_${idx}`;
            subjectMap.set(nameKey, linkedSubjectId);
            if (codeKey) subjectMap.set(codeKey, linkedSubjectId);

            batch.set(doc(db, 'users', user.uid, 'subjects', linkedSubjectId), {
              ownerId: user.uid,
              name: slot.subjectName,
              code: slot.subjectCode || '',
              faculty: '',
              attended: 0,
              total: 0,
              priority: 'neutral',
              credits: 3,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }

        const slotId = `slot_ai_${Date.now()}_${idx}`;
        batch.set(doc(db, 'users', user.uid, 'timetable', slotId), {
          ownerId: user.uid,
          day: slot.day,
          timeSlot: slot.timeSlot,
          startMinutes: slot.startMinutes,
          subjectName: slot.subjectName,
          subjectCode: slot.subjectCode,
          subjectId: linkedSubjectId,
          type: slot.type,
          room: slot.room,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      setParsedSlots(null);
      setPreviewUrl(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/timetable`);
    } finally {
      setImporting(false);
    }
  };

  const openAddModal = (day: DayOfWeek = 'Mon') => {
    setEditingSlot(null);
    setFormDay(day);
    setFormTimeSlot('09:00 - 10:00');
    setFormSubjectName('');
    setFormSubjectCode('');
    setFormType('Lecture');
    setFormRoom('');
    setModalOpen(true);
  };

  const openEditModal = (slot: TimetableSlot) => {
    setEditingSlot(slot);
    setFormDay(slot.day);
    setFormTimeSlot(slot.timeSlot);
    setFormSubjectName(slot.subjectName);
    setFormSubjectCode(slot.subjectCode || '');
    setFormType(slot.type);
    setFormRoom(slot.room || '');
    setModalOpen(true);
  };

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !formSubjectName.trim()) return;
    setSavingSlot(true);

    const matched = subjects.find(
      (s) =>
        s.name.trim().toLowerCase() === formSubjectName.trim().toLowerCase() ||
        (formSubjectCode &&
          s.code.trim().toLowerCase() === formSubjectCode.trim().toLowerCase())
    );

    const startMinutes = parseTimeToMinutes(formTimeSlot);

    try {
      if (editingSlot) {
        const path = `users/${user.uid}/timetable/${editingSlot.id}`;
        await updateDoc(doc(db, path), {
          day: formDay,
          timeSlot: formTimeSlot.trim().slice(0, 40),
          startMinutes,
          subjectName: formSubjectName.trim().slice(0, 120),
          subjectCode: formSubjectCode.trim().slice(0, 30),
          subjectId: formType === 'Leisure' ? '' : matched?.id || '',
          type: formType,
          room: formRoom.trim().slice(0, 40),
          updatedAt: serverTimestamp(),
        });
      } else {
        const id = `slot_${Date.now()}`;
        const path = `users/${user.uid}/timetable/${id}`;
        await setDoc(doc(db, path), {
          ownerId: user.uid,
          day: formDay,
          timeSlot: formTimeSlot.trim().slice(0, 40),
          startMinutes,
          subjectName: formSubjectName.trim().slice(0, 120),
          subjectCode: formSubjectCode.trim().slice(0, 30),
          subjectId: formType === 'Leisure' ? '' : matched?.id || '',
          type: formType,
          room: formRoom.trim().slice(0, 40),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setModalOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/timetable`);
    } finally {
      setSavingSlot(false);
    }
  };

  const handleToggleLeisure = async (slot: TimetableSlot) => {
    if (!user) return;
    const nextType: SlotType = slot.type === 'Leisure' ? 'Lecture' : 'Leisure';
    const path = `users/${user.uid}/timetable/${slot.id}`;
    try {
      await updateDoc(doc(db, path), {
        type: nextType,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleDeleteSlot = async (slotId: string) => {
    if (!user) return;
    const path = `users/${user.uid}/timetable/${slotId}`;
    try {
      await deleteDoc(doc(db, path));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const slotsByDay = useMemo(() => {
    const map = new Map<DayOfWeek, TimetableSlot[]>();
    for (const day of DAYS_OF_WEEK) {
      map.set(day, []);
    }
    for (const slot of timetable) {
      const list = map.get(slot.day);
      if (list) list.push(slot);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.startMinutes - b.startMinutes);
    }
    return map;
  }, [timetable]);

  return (
    <div className="space-y-8">
      {/* AI Timetable Scanner Panel */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight font-display">
              AI Timetable Scanner & Weekly Grid
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Upload a screenshot or photo of your college timetable to extract
              Mon–Sat slots, labs, and free periods automatically.
            </p>
          </div>
          <button
            onClick={() => openAddModal('Mon')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <CalendarPlus className="w-4 h-4" />
            Add Slot Manually
          </button>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setDragActive(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const droppedFile = e.dataTransfer.files?.[0];
            if (droppedFile) {
              void handleFileSelected(droppedFile);
            }
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`block border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
            dragActive
              ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
              : 'border-slate-200 dark:border-slate-700 hover:border-indigo-400 dark:hover:border-indigo-500 bg-slate-50/70 dark:bg-slate-950/40'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              void handleFileSelected(file);
            }}
          />
          <div className="flex flex-col items-center gap-2.5">
            {scanning ? (
              <Loader2 className="w-8 h-8 text-indigo-600 dark:text-indigo-400 animate-spin" />
            ) : (
              <ImageUp className="w-8 h-8 text-indigo-600 dark:text-indigo-400" />
            )}
            <div className="space-y-1">
              <p className="text-sm font-semibold">
                {scanning
                  ? 'Analyzing timetable layout...'
                  : 'Click to upload, drag & drop, or paste (Ctrl+V) a timetable picture'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Supports PNG, JPG, WebP, HEIC screenshots from ERP portals (VTOP, SLcM, Academia)
              </p>
            </div>
            {!scanning && (
              <span className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 rounded-lg">
                <Upload className="w-3.5 h-3.5" />
                Choose Image File
              </span>
            )}
          </div>
        </div>

        {scanError && (
          <div className="p-3.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg">
            {scanError}
          </div>
        )}

        {/* Review Extracted Slots */}
        {parsedSlots && (
          <div className="border border-indigo-200 dark:border-indigo-900 bg-indigo-50/40 dark:bg-indigo-950/20 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                <div>
                  <h2 className="text-sm font-semibold">
                    Extracted {parsedSlots.length} Timetable Slots
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Review before importing into your weekly grid. Missing
                    subjects will be created automatically.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={replaceExisting}
                    onChange={(e) => setReplaceExisting(e.target.checked)}
                    className="rounded border-slate-300 accent-indigo-600"
                  />
                  Replace existing grid
                </label>
                <button
                  onClick={handleImportParsedSlots}
                  disabled={importing}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 disabled:opacity-60 rounded-lg whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {importing ? 'Importing...' : 'Import to Weekly Grid'}
                </button>
                <button
                  onClick={() => {
                    setParsedSlots(null);
                    setPreviewUrl(null);
                  }}
                  className="p-2 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  aria-label="Discard scan"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {previewUrl && (
              <div className="max-h-48 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
                <img
                  src={previewUrl}
                  alt="Uploaded timetable preview"
                  referrerPolicy="no-referrer"
                  className="max-h-48 mx-auto object-contain"
                />
              </div>
            )}

            <div className="max-h-64 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2 font-medium">Day</th>
                    <th className="px-3 py-2 font-medium">Time</th>
                    <th className="px-3 py-2 font-medium">Subject</th>
                    <th className="px-3 py-2 font-medium">Code</th>
                    <th className="px-3 py-2 font-medium">Type</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {parsedSlots.map((s, idx) => (
                    <tr key={`${s.day}-${idx}`}>
                      <td className="px-3 py-2 font-medium">{s.day}</td>
                      <td className="px-3 py-2 font-mono tabular-nums">
                        {s.timeSlot}
                      </td>
                      <td className="px-3 py-2">{s.subjectName}</td>
                      <td className="px-3 py-2 font-mono">{s.subjectCode || '—'}</td>
                      <td className="px-3 py-2">{s.type}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Mon–Sat Editable Weekly Matrix */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold font-display">
            Mon – Sat Weekly Matrix
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {timetable.length} total slots
          </p>
        </div>

        {loadingData ? (
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {DAYS_OF_WEEK.map((d) => (
              <div
                key={d}
                className="h-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            {DAYS_OF_WEEK.map((day) => {
              const daySlots = slotsByDay.get(day) || [];
              return (
                <div
                  key={day}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col min-h-[260px]"
                >
                  <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-sm font-semibold font-display">
                      {day}
                    </span>
                    <button
                      onClick={() => openAddModal(day)}
                      className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      + Add
                    </button>
                  </div>

                  <div className="p-3 flex-1 space-y-2.5">
                    {daySlots.length === 0 ? (
                      <p className="text-xs text-slate-400 dark:text-slate-500 py-8 text-center">
                        No classes
                      </p>
                    ) : (
                      daySlots.map((slot) => {
                        const isLeisure = slot.type === 'Leisure';
                        const isLab = slot.type === 'Lab';

                        return (
                          <div
                            key={slot.id}
                            className={`p-3 rounded-lg border text-xs space-y-1.5 transition-colors ${
                              isLeisure
                                ? 'bg-slate-50 dark:bg-slate-800/40 border-dashed border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                                : isLab
                                ? 'bg-indigo-50/50 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-900/60'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                {slot.timeSlot}
                              </span>
                              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                {slot.type}
                              </span>
                            </div>

                            <p className="font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                              {slot.subjectName}
                            </p>

                            {(slot.subjectCode || slot.room) && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {[slot.subjectCode, slot.room]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            )}

                            <div className="pt-1.5 flex items-center justify-between border-t border-slate-100 dark:border-slate-800/80">
                              <button
                                onClick={() => handleToggleLeisure(slot)}
                                title={
                                  isLeisure
                                    ? 'Convert to Lecture'
                                    : 'Mark as Leisure / Free Period'
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400"
                              >
                                <Coffee className="w-3 h-3" />
                                {isLeisure ? 'Make Class' : 'Set Leisure'}
                              </button>

                              <div className="flex items-center gap-1">
                                <button
                                  onClick={() => openEditModal(slot)}
                                  aria-label={`Edit ${slot.subjectName}`}
                                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                                >
                                  <Edit3 className="w-3 h-3" />
                                </button>
                                <button
                                  onClick={() => handleDeleteSlot(slot.id)}
                                  aria-label={`Delete ${slot.subjectName}`}
                                  className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Add / Edit Slot Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold font-display">
                {editingSlot ? 'Edit Timetable Slot' : 'Add Timetable Slot'}
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSlot} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1.5">Day</label>
                  <select
                    value={formDay}
                    onChange={(e) => setFormDay(e.target.value as DayOfWeek)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {DAYS_OF_WEEK.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5">
                    Slot Type
                  </label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value as SlotType)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="Lecture">Lecture</option>
                    <option value="Lab">Lab</option>
                    <option value="Leisure">Leisure / Free Period</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1.5">
                  Time Slot *
                </label>
                <input
                  type="text"
                  required
                  value={formTimeSlot}
                  onChange={(e) => setFormTimeSlot(e.target.value)}
                  placeholder="09:00 - 10:00"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1.5">
                  Subject Name *
                </label>
                <input
                  type="text"
                  required
                  list="existing-subjects-list"
                  value={formSubjectName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFormSubjectName(val);
                    const match = subjects.find((s) => s.name === val);
                    if (match && !formSubjectCode) setFormSubjectCode(match.code);
                  }}
                  placeholder={
                    formType === 'Leisure'
                      ? 'Leisure / Library Hour'
                      : 'e.g., Operating Systems'
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <datalist id="existing-subjects-list">
                  {subjects.map((s) => (
                    <option key={s.id} value={s.name} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1.5">
                    Subject Code
                  </label>
                  <input
                    type="text"
                    value={formSubjectCode}
                    onChange={(e) => setFormSubjectCode(e.target.value)}
                    placeholder="CS302"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5">
                    Room / Lab
                  </label>
                  <input
                    type="text"
                    value={formRoom}
                    onChange={(e) => setFormRoom(e.target.value)}
                    placeholder="LH-204"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSlot}
                  className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 disabled:opacity-60 rounded-lg"
                >
                  {savingSlot ? 'Saving...' : 'Save Slot'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
