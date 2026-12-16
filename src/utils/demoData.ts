import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { DayOfWeek, SlotType, SubjectPriority } from '../types';

export async function loadDemoSemesterData(uid: string): Promise<void> {
  const batch = writeBatch(db);

  // Ensure parent user doc exists and mark demoSeeded
  const userRef = doc(db, 'users', uid);
  batch.update(userRef, {
    demoSeeded: true,
    updatedAt: serverTimestamp(),
  });

  const subjects: Array<{
    id: string;
    name: string;
    code: string;
    faculty: string;
    attended: number;
    total: number;
    priority: SubjectPriority;
    credits: number;
  }> = [
    {
      id: 'demo_sub_cs301',
      name: 'Data Structures & Algorithms',
      code: 'CS301',
      faculty: 'Prof. R. Venkatesh',
      attended: 29,
      total: 34,
      priority: 'neutral',
      credits: 4,
    },
    {
      id: 'demo_sub_cs302',
      name: 'Operating Systems',
      code: 'CS302',
      faculty: 'Dr. Ananya Iyer',
      attended: 24,
      total: 32,
      priority: 'must_attend',
      credits: 4,
    },
    {
      id: 'demo_sub_cs303',
      name: 'Database Management Systems',
      code: 'CS303',
      faculty: 'Prof. K. Deshmukh',
      attended: 20,
      total: 29,
      priority: 'must_attend',
      credits: 4,
    },
    {
      id: 'demo_sub_cs304',
      name: 'Computer Networks',
      code: 'CS304',
      faculty: 'Prof. S. Kulkarni',
      attended: 28,
      total: 31,
      priority: 'skip_first',
      credits: 3,
    },
    {
      id: 'demo_sub_cs305',
      name: 'Software Engineering',
      code: 'CS305',
      faculty: 'Dr. Meera Nair',
      attended: 22,
      total: 25,
      priority: 'skip_first',
      credits: 3,
    },
    {
      id: 'demo_sub_cs306l',
      name: 'Algorithms & OS Lab',
      code: 'CS306L',
      faculty: 'Prof. R. Venkatesh',
      attended: 14,
      total: 16,
      priority: 'must_attend',
      credits: 2,
    },
  ];

  for (const sub of subjects) {
    const ref = doc(db, 'users', uid, 'subjects', sub.id);
    batch.set(ref, {
      ownerId: uid,
      name: sub.name,
      code: sub.code,
      faculty: sub.faculty,
      attended: sub.attended,
      total: sub.total,
      priority: sub.priority,
      credits: sub.credits,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const timetable: Array<{
    id: string;
    day: DayOfWeek;
    timeSlot: string;
    startMinutes: number;
    subjectName: string;
    subjectCode: string;
    subjectId: string;
    type: SlotType;
    room: string;
  }> = [
    // Monday
    { id: 'demo_slot_mon_1', day: 'Mon', timeSlot: '09:00 - 10:00', startMinutes: 540, subjectName: 'Operating Systems', subjectCode: 'CS302', subjectId: 'demo_sub_cs302', type: 'Lecture', room: 'LH-204' },
    { id: 'demo_slot_mon_2', day: 'Mon', timeSlot: '10:00 - 11:00', startMinutes: 600, subjectName: 'Data Structures & Algorithms', subjectCode: 'CS301', subjectId: 'demo_sub_cs301', type: 'Lecture', room: 'LH-204' },
    { id: 'demo_slot_mon_3', day: 'Mon', timeSlot: '11:15 - 12:15', startMinutes: 675, subjectName: 'Leisure / Library Hour', subjectCode: 'FREE', subjectId: '', type: 'Leisure', room: 'Central Library' },
    { id: 'demo_slot_mon_4', day: 'Mon', timeSlot: '12:15 - 13:15', startMinutes: 735, subjectName: 'Computer Networks', subjectCode: 'CS304', subjectId: 'demo_sub_cs304', type: 'Lecture', room: 'LH-108' },
    { id: 'demo_slot_mon_5', day: 'Mon', timeSlot: '14:15 - 16:15', startMinutes: 855, subjectName: 'Algorithms & OS Lab', subjectCode: 'CS306L', subjectId: 'demo_sub_cs306l', type: 'Lab', room: 'CSE Lab 2' },

    // Tuesday
    { id: 'demo_slot_tue_1', day: 'Tue', timeSlot: '09:00 - 10:00', startMinutes: 540, subjectName: 'Software Engineering', subjectCode: 'CS305', subjectId: 'demo_sub_cs305', type: 'Lecture', room: 'LH-301' },
    { id: 'demo_slot_tue_2', day: 'Tue', timeSlot: '10:00 - 11:00', startMinutes: 600, subjectName: 'Database Management Systems', subjectCode: 'CS303', subjectId: 'demo_sub_cs303', type: 'Lecture', room: 'LH-204' },
    { id: 'demo_slot_tue_3', day: 'Tue', timeSlot: '11:15 - 12:15', startMinutes: 675, subjectName: 'Computer Networks', subjectCode: 'CS304', subjectId: 'demo_sub_cs304', type: 'Lecture', room: 'LH-204' },
    { id: 'demo_slot_tue_4', day: 'Tue', timeSlot: '12:15 - 13:15', startMinutes: 735, subjectName: 'Leisure / Free Period', subjectCode: 'FREE', subjectId: '', type: 'Leisure', room: 'Student Lounge' },

    // Wednesday
    { id: 'demo_slot_wed_1', day: 'Wed', timeSlot: '09:00 - 10:00', startMinutes: 540, subjectName: 'Data Structures & Algorithms', subjectCode: 'CS301', subjectId: 'demo_sub_cs301', type: 'Lecture', room: 'LH-204' },
    { id: 'demo_slot_wed_2', day: 'Wed', timeSlot: '10:00 - 11:00', startMinutes: 600, subjectName: 'Operating Systems', subjectCode: 'CS302', subjectId: 'demo_sub_cs302', type: 'Lecture', room: 'LH-204' },
    { id: 'demo_slot_wed_3', day: 'Wed', timeSlot: '11:15 - 12:15', startMinutes: 675, subjectName: 'Database Management Systems', subjectCode: 'CS303', subjectId: 'demo_sub_cs303', type: 'Lecture', room: 'LH-105' },
    { id: 'demo_slot_wed_4', day: 'Wed', timeSlot: '14:15 - 15:15', startMinutes: 855, subjectName: 'Software Engineering', subjectCode: 'CS305', subjectId: 'demo_sub_cs305', type: 'Lecture', room: 'LH-301' },

    // Thursday
    { id: 'demo_slot_thu_1', day: 'Thu', timeSlot: '09:00 - 10:00', startMinutes: 540, subjectName: 'Computer Networks', subjectCode: 'CS304', subjectId: 'demo_sub_cs304', type: 'Lecture', room: 'LH-108' },
    { id: 'demo_slot_thu_2', day: 'Thu', timeSlot: '10:00 - 11:00', startMinutes: 600, subjectName: 'Leisure / Mentoring Hour', subjectCode: 'FREE', subjectId: '', type: 'Leisure', room: 'Block B' },
    { id: 'demo_slot_thu_3', day: 'Thu', timeSlot: '11:15 - 12:15', startMinutes: 675, subjectName: 'Operating Systems', subjectCode: 'CS302', subjectId: 'demo_sub_cs302', type: 'Lecture', room: 'LH-204' },
    { id: 'demo_slot_thu_4', day: 'Thu', timeSlot: '12:15 - 13:15', startMinutes: 735, subjectName: 'Data Structures & Algorithms', subjectCode: 'CS301', subjectId: 'demo_sub_cs301', type: 'Lecture', room: 'LH-204' },

    // Friday
    { id: 'demo_slot_fri_1', day: 'Fri', timeSlot: '09:00 - 10:00', startMinutes: 540, subjectName: 'Database Management Systems', subjectCode: 'CS303', subjectId: 'demo_sub_cs303', type: 'Lecture', room: 'LH-105' },
    { id: 'demo_slot_fri_2', day: 'Fri', timeSlot: '10:00 - 11:00', startMinutes: 600, subjectName: 'Software Engineering', subjectCode: 'CS305', subjectId: 'demo_sub_cs305', type: 'Lecture', room: 'LH-301' },
    { id: 'demo_slot_fri_3', day: 'Fri', timeSlot: '11:15 - 12:15', startMinutes: 675, subjectName: 'Leisure / Sports & Club', subjectCode: 'FREE', subjectId: '', type: 'Leisure', room: 'Gymkhana' },
    { id: 'demo_slot_fri_4', day: 'Fri', timeSlot: '14:15 - 16:15', startMinutes: 855, subjectName: 'Algorithms & OS Lab', subjectCode: 'CS306L', subjectId: 'demo_sub_cs306l', type: 'Lab', room: 'CSE Lab 2' },

    // Saturday
    { id: 'demo_slot_sat_1', day: 'Sat', timeSlot: '09:30 - 10:30', startMinutes: 570, subjectName: 'Data Structures & Algorithms', subjectCode: 'CS301', subjectId: 'demo_sub_cs301', type: 'Lecture', room: 'LH-204' },
    { id: 'demo_slot_sat_2', day: 'Sat', timeSlot: '10:30 - 11:30', startMinutes: 630, subjectName: 'Computer Networks', subjectCode: 'CS304', subjectId: 'demo_sub_cs304', type: 'Lecture', room: 'LH-108' },
  ];

  for (const slot of timetable) {
    const ref = doc(db, 'users', uid, 'timetable', slot.id);
    batch.set(ref, {
      ownerId: uid,
      day: slot.day,
      timeSlot: slot.timeSlot,
      startMinutes: slot.startMinutes,
      subjectName: slot.subjectName,
      subjectCode: slot.subjectCode,
      subjectId: slot.subjectId,
      type: slot.type,
      room: slot.room,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const notes = [
    {
      id: 'demo_note_1',
      subjectId: 'demo_sub_cs301',
      subjectName: 'Data Structures & Algorithms',
      title: 'Dynamic Programming — 0/1 Knapsack & LCS Patterns',
      content:
        '# Key DP Transitions\n\n- **0/1 Knapsack**: `dp[i][w] = max(dp[i-1][w], val[i-1] + dp[i-1][w - wt[i-1]])`\n- **Space Optimization**: Iterate capacity `w` backwards from `W` down to `wt[i-1]`.\n- **LCS**: Match -> `1 + dp[i-1][j-1]`, mismatch -> `max(dp[i-1][j], dp[i][j-1])`.\n\nRemember to revise Matrix Chain Multiplication before Mid-Sem.',
      tags: ['Unit 3', 'Important for Mid-Sem', 'GATE'],
    },
    {
      id: 'demo_note_2',
      subjectId: 'demo_sub_cs302',
      subjectName: 'Operating Systems',
      title: 'Banker’s Algorithm & Deadlock Prevention',
      content:
        '## Coffman Conditions\n1. Mutual Exclusion\n2. Hold and Wait\n3. No Preemption\n4. Circular Wait\n\n**Safety Algorithm Complexity**: O(m * n^2) where m = resource types, n = processes. Dr. Iyer emphasized numerical problems on Request_i <= Need_i.',
      tags: ['Unit 2', 'Mid-Sem Numerical'],
    },
    {
      id: 'demo_note_3',
      subjectId: 'demo_sub_cs303',
      subjectName: 'Database Management Systems',
      title: 'BCNF vs 3NF Decomposition Checklist',
      content:
        '- **3NF**: Every non-trivial FD `X -> A` has either `X` as superkey OR `A` is a prime attribute. Always dependency-preserving and lossless.\n- **BCNF**: Every non-trivial FD `X -> A` requires `X` to be a superkey. Always lossless, NOT always dependency-preserving.',
      tags: ['Normalization', 'End-Sem'],
    },
    {
      id: 'demo_note_4',
      subjectId: 'demo_sub_cs304',
      subjectName: 'Computer Networks',
      title: 'TCP Congestion Control (AIMD & Slow Start)',
      content:
        '1. **Slow Start**: `cwnd` doubles every RTT until `ssthresh`.\n2. **Congestion Avoidance**: `cwnd += 1` MSS per RTT.\n3. **Fast Retransmit**: Triggered on 3 duplicate ACKs (`ssthresh = cwnd / 2`).',
      tags: ['Unit 4', 'Transport Layer'],
    },
  ];

  for (const note of notes) {
    const ref = doc(db, 'users', uid, 'notes', note.id);
    batch.set(ref, {
      ownerId: uid,
      subjectId: note.subjectId,
      subjectName: note.subjectName,
      title: note.title,
      content: note.content,
      tags: note.tags,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const now = Date.now();
  const isoInDays = (days: number, hour = 17) => {
    const d = new Date(now + days * 24 * 60 * 60 * 1000);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString().slice(0, 16);
  };

  const reminders = [
    {
      id: 'demo_rem_1',
      title: 'OS Lab Record Submission (Scheduling & Semaphores)',
      subjectId: 'demo_sub_cs306l',
      subjectName: 'Algorithms & OS Lab',
      dueDate: isoInDays(2, 16),
      priority: 'High',
      status: 'Pending',
      type: 'Lab Record',
      blockBunk: true,
      notes: 'Requires physical signature from Prof. Venkatesh in CSE Lab 2.',
    },
    {
      id: 'demo_rem_2',
      title: 'DBMS ER-to-Relational Schema Assignment #3',
      subjectId: 'demo_sub_cs303',
      subjectName: 'Database Management Systems',
      dueDate: isoInDays(1, 23),
      priority: 'High',
      status: 'Pending',
      type: 'Assignment',
      blockBunk: true,
      notes: 'Attendance is below 75% too—must attend all DBMS lectures this week.',
    },
    {
      id: 'demo_rem_3',
      title: 'Mid-Sem Surprise Quiz (Graph Algorithms)',
      subjectId: 'demo_sub_cs301',
      subjectName: 'Data Structures & Algorithms',
      dueDate: isoInDays(4, 10),
      priority: 'Medium',
      status: 'Pending',
      type: 'Quiz',
      blockBunk: false,
      notes: 'Covers Dijkstra, Bellman-Ford, and Floyd-Warshall.',
    },
    {
      id: 'demo_rem_4',
      title: 'Software Engineering SRS Document Review',
      subjectId: 'demo_sub_cs305',
      subjectName: 'Software Engineering',
      dueDate: isoInDays(-1, 17),
      priority: 'Low',
      status: 'Completed',
      type: 'Assignment',
      blockBunk: false,
      notes: 'Submitted on Moodle portal.',
    },
  ];

  for (const rem of reminders) {
    const ref = doc(db, 'users', uid, 'reminders', rem.id);
    batch.set(ref, {
      ownerId: uid,
      title: rem.title,
      subjectId: rem.subjectId,
      subjectName: rem.subjectName,
      dueDate: rem.dueDate,
      priority: rem.priority,
      status: rem.status,
      type: rem.type,
      blockBunk: rem.blockBunk,
      notes: rem.notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}
