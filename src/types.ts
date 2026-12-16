import { Timestamp } from 'firebase/firestore';

export type DayOfWeek = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat';
export type SubjectPriority = 'must_attend' | 'neutral' | 'skip_first';
export type SlotType = 'Lecture' | 'Lab' | 'Leisure';
export type AttendanceMarkStatus = 'attended' | 'bunked' | 'cancelled';
export type ReminderPriority = 'High' | 'Medium' | 'Low';
export type ReminderStatus = 'Pending' | 'Completed';
export type ReminderType = 'Assignment' | 'Exam' | 'Lab Record' | 'Quiz';
export type VaultCategory = 'Syllabus' | 'PYQ' | 'Study Notes' | 'Lab Manual';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  targetAttendance: number;
  collegeName?: string;
  semester?: string;
  demoSeeded?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Subject {
  id: string;
  ownerId: string;
  name: string;
  code: string;
  faculty?: string;
  attended: number;
  total: number;
  priority: SubjectPriority;
  credits?: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AttendanceLog {
  id: string;
  ownerId: string;
  date: string;
  slotId: string;
  subjectId: string;
  subjectName: string;
  timeSlot: string;
  status: AttendanceMarkStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TimetableSlot {
  id: string;
  ownerId: string;
  day: DayOfWeek;
  timeSlot: string;
  startMinutes: number;
  subjectName: string;
  subjectCode?: string;
  subjectId?: string;
  type: SlotType;
  room?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StudyNote {
  id: string;
  ownerId: string;
  subjectId: string;
  subjectName: string;
  title: string;
  content: string;
  tags: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Reminder {
  id: string;
  ownerId: string;
  title: string;
  subjectId: string;
  subjectName: string;
  dueDate: string;
  priority: ReminderPriority;
  status: ReminderStatus;
  type: ReminderType;
  blockBunk: boolean;
  notes?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface VaultFile {
  id: string;
  ownerId: string;
  subjectId: string;
  subjectName: string;
  category: VaultCategory;
  fileName: string;
  fileSize: number;
  storagePath: string;
  downloadUrl: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}
