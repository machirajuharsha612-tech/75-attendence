import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useAuth } from './AuthContext';
import {
  AttendanceLog,
  Reminder,
  StudyNote,
  Subject,
  TimetableSlot,
  VaultFile,
} from '../types';
import { getLocalDateKey } from '../utils/attendanceMath';

interface DataContextValue {
  subjects: Subject[];
  timetable: TimetableSlot[];
  todayLogs: AttendanceLog[];
  notes: StudyNote[];
  reminders: Reminder[];
  vaultFiles: VaultFile[];
  loadingData: boolean;
}

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const { user, authReady } = useAuth();
  const uid = user?.uid;

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [timetable, setTimetable] = useState<TimetableSlot[]>([]);
  const [todayLogs, setTodayLogs] = useState<AttendanceLog[]>([]);
  const [notes, setNotes] = useState<StudyNote[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [vaultFiles, setVaultFiles] = useState<VaultFile[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  useEffect(() => {
    if (!authReady) return;
    if (!uid) {
      setSubjects([]);
      setTimetable([]);
      setTodayLogs([]);
      setNotes([]);
      setReminders([]);
      setVaultFiles([]);
      setLoadingData(false);
      return;
    }

    setLoadingData(true);
    let initialLoadedCount = 0;
    const markLoaded = () => {
      initialLoadedCount += 1;
      if (initialLoadedCount >= 6) {
        setLoadingData(false);
      }
    };

    const subPath = `users/${uid}/subjects`;
    const unsubSubjects = onSnapshot(
      query(
        collection(db, subPath),
        where('ownerId', '==', uid),
        limit(50)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as Subject[];
        list.sort((a, b) => a.name.localeCompare(b.name));
        setSubjects(list);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, subPath)
    );

    const ttPath = `users/${uid}/timetable`;
    const unsubTimetable = onSnapshot(
      query(
        collection(db, ttPath),
        where('ownerId', '==', uid),
        limit(120)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as TimetableSlot[];
        list.sort((a, b) => a.startMinutes - b.startMinutes);
        setTimetable(list);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, ttPath)
    );

    const logsPath = `users/${uid}/attendanceLogs`;
    const unsubLogs = onSnapshot(
      query(
        collection(db, logsPath),
        where('ownerId', '==', uid),
        limit(100)
      ),
      (snap) => {
        const today = getLocalDateKey();
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as AttendanceLog)
          .filter((log) => log.date === today);
        setTodayLogs(list);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, logsPath)
    );

    const notesPath = `users/${uid}/notes`;
    const unsubNotes = onSnapshot(
      query(
        collection(db, notesPath),
        where('ownerId', '==', uid),
        limit(100)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as StudyNote[];
        list.sort((a, b) => {
          const tA = a.updatedAt?.toMillis?.() ?? 0;
          const tB = b.updatedAt?.toMillis?.() ?? 0;
          return tB - tA;
        });
        setNotes(list);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, notesPath)
    );

    const remPath = `users/${uid}/reminders`;
    const unsubReminders = onSnapshot(
      query(
        collection(db, remPath),
        where('ownerId', '==', uid),
        limit(100)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as Reminder[];
        list.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
        setReminders(list);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, remPath)
    );

    const vaultPath = `users/${uid}/vaultFiles`;
    const unsubVault = onSnapshot(
      query(
        collection(db, vaultPath),
        where('ownerId', '==', uid),
        limit(100)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as VaultFile[];
        list.sort((a, b) => {
          const tA = a.createdAt?.toMillis?.() ?? 0;
          const tB = b.createdAt?.toMillis?.() ?? 0;
          return tB - tA;
        });
        setVaultFiles(list);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, vaultPath)
    );

    return () => {
      unsubSubjects();
      unsubTimetable();
      unsubLogs();
      unsubNotes();
      unsubReminders();
      unsubVault();
    };
  }, [authReady, uid]);

  return (
    <DataContext.Provider
      value={{
        subjects,
        timetable,
        todayLogs,
        notes,
        reminders,
        vaultFiles,
        loadingData,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) {
    throw new Error('useData must be used inside DataProvider');
  }
  return ctx;
}
