// Security test suite verifying Dirty Dozen adversarial payloads against firestore.rules
// Run with Firebase Rules Unit Testing emulator when available.
export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Cross-Tenant Read', path: '/users/userA/subjects/sub1', actor: 'userB', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Cross-Tenant List', path: '/users/userA/notes', actor: 'userB', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Unverified Email Write', path: '/users/userA/subjects/sub1', actor: 'unverifiedUserA', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Owner Spoofing on Create', path: '/users/userA/subjects/sub1', payload: { ownerId: 'userB' }, expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Shadow Field Injection', path: '/users/userA/subjects/sub1', payload: { isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'ID Poisoning', path: '/users/userA/subjects/invalid$id', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Attendance Math Tampering', path: '/users/userA/subjects/sub1', payload: { attended: 25, total: 10 }, expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Target Range Bypass', path: '/users/userA', payload: { targetAttendance: 150 }, expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Client Timestamp Forgery', path: '/users/userA/subjects/sub1', payload: { createdAt: '2020-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Immutable Field Mutation', path: '/users/userA/notes/n1', payload: { createdAt: 'changed' }, expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Unbounded Array Exhaustion', path: '/users/userA/notes/n1', payload: { tagsCount: 25 }, expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Orphan Subcollection Write', path: '/users/userNoProfile/timetable/t1', expected: 'PERMISSION_DENIED' },
] as const;
