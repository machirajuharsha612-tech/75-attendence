import React, { useMemo, useState } from 'react';
import {
  ExternalLink,
  FileText,
  Folder,
  Link2,
  Loader2,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
} from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { VaultCategory, VaultFile } from '../types';

const CATEGORIES: VaultCategory[] = [
  'Syllabus',
  'PYQ',
  'Study Notes',
  'Lab Manual',
];

function formatBytes(bytes: number): string {
  if (bytes <= 0) return 'External link';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function VaultPage() {
  const { user } = useAuth();
  const { vaultFiles, subjects } = useData();

  const [selectedFolder, setSelectedFolder] = useState<string>('ALL');
  const [uploadSubjectId, setUploadSubjectId] = useState<string>('');
  const [uploadCategory, setUploadCategory] = useState<VaultCategory>('PYQ');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // External PDF URL fallback form (helpful if Firebase Storage bucket rules aren't configured yet)
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [savingLink, setSavingLink] = useState(false);

  const activeSubjectId =
    uploadSubjectId ||
    (selectedFolder !== 'ALL' ? selectedFolder : subjects[0]?.id || 'general');

  const filteredFiles = useMemo(() => {
    if (selectedFolder === 'ALL') return vaultFiles;
    return vaultFiles.filter((f) => f.subjectId === selectedFolder);
  }, [vaultFiles, selectedFolder]);

  const folderCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const f of vaultFiles) {
      map.set(f.subjectId, (map.get(f.subjectId) || 0) + 1);
    }
    return map;
  }, [vaultFiles]);

  const handleFileUpload = async (file: File | undefined) => {
    if (!file || !user) return;
    setUploadError(null);

    if (file.size > 50 * 1024 * 1024) {
      setUploadError('File exceeds 50 MB limit.');
      return;
    }

    const matchedSub = subjects.find((s) => s.id === activeSubjectId);
    const subjectId = matchedSub?.id || 'general';
    const subjectName = matchedSub?.name || 'General Resources';

    const fileId = `pdf_${Date.now()}`;
    const safeName = file.name.replace(/[^a-zA-Z0-9._\- ]/g, '_').slice(0, 180);
    const storagePath = `users/${user.uid}/vault/${subjectId}/${fileId}_${safeName}`;
    const storageRef = ref(storage, storagePath);

    setUploadProgress(0);

    try {
      const uploadTask = uploadBytesResumable(storageRef, file);

      await new Promise<void>((resolve, reject) => {
        uploadTask.on(
          'state_changed',
          (snapshot) => {
            const pct = Math.round(
              (snapshot.bytesTransferred / snapshot.totalBytes) * 100
            );
            setUploadProgress(pct);
          },
          (err) => reject(err),
          () => resolve()
        );
      });

      const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
      const docPath = `users/${user.uid}/vaultFiles/${fileId}`;

      await setDoc(doc(db, docPath), {
        ownerId: user.uid,
        subjectId,
        subjectName,
        category: uploadCategory,
        fileName: safeName,
        fileSize: file.size,
        storagePath,
        downloadUrl,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Firebase Storage upload failed.';
      setUploadError(
        `${msg} — Make sure Firebase Storage is enabled in your Firebase Console, or add a PDF/Drive link directly below.`
      );
      setShowLinkForm(true);
    } finally {
      setUploadProgress(null);
    }
  };

  const handleSaveExternalLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !linkTitle.trim() || !linkUrl.trim()) return;
    setSavingLink(true);
    setUploadError(null);

    const matchedSub = subjects.find((s) => s.id === activeSubjectId);
    const subjectId = matchedSub?.id || 'general';
    const subjectName = matchedSub?.name || 'General Resources';

    const fileId = `link_${Date.now()}`;
    const docPath = `users/${user.uid}/vaultFiles/${fileId}`;

    try {
      await setDoc(doc(db, docPath), {
        ownerId: user.uid,
        subjectId,
        subjectName,
        category: uploadCategory,
        fileName: linkTitle.trim().slice(0, 200),
        fileSize: 0,
        storagePath: `external/${fileId}`,
        downloadUrl: linkUrl.trim().slice(0, 2000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setLinkTitle('');
      setLinkUrl('');
      setShowLinkForm(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, docPath);
    } finally {
      setSavingLink(false);
    }
  };

  const handleDeleteFile = async (file: VaultFile) => {
    if (!user) return;
    if (!file.storagePath.startsWith('external/')) {
      try {
        await deleteObject(ref(storage, file.storagePath));
      } catch {
        // Proceed to delete metadata even if object was already removed
      }
    }

    const docPath = `users/${user.uid}/vaultFiles/${file.id}`;
    try {
      await deleteDoc(doc(db, docPath));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, docPath);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Upload Panel */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight font-display">
              Exam PDF Vault
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Subject-wise folders for syllabus copies, previous year question
              papers (PYQs), and lab manuals.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowLinkForm((v) => !v)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Link2 className="w-3.5 h-3.5" />
            {showLinkForm ? 'Hide Link Form' : 'Add PDF / Drive Link'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1">
              Target Subject Folder
            </label>
            <select
              value={activeSubjectId}
              onChange={(e) => setUploadSubjectId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {subjects.length === 0 && (
                <option value="general">General Resources</option>
              )}
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Category</label>
            <select
              value={uploadCategory}
              onChange={(e) =>
                setUploadCategory(e.target.value as VaultCategory)
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="block border-2 border-dashed border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500 rounded-xl p-6 text-center cursor-pointer transition-colors bg-slate-50/70 dark:bg-slate-950/40">
          <input
            type="file"
            accept="application/pdf,.pdf,image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              void handleFileUpload(file);
            }}
          />
          <div className="flex flex-col items-center gap-2">
            {uploadProgress !== null ? (
              <Loader2 className="w-7 h-7 text-blue-600 dark:text-blue-400 animate-spin" />
            ) : (
              <UploadCloud className="w-7 h-7 text-blue-600 dark:text-blue-400" />
            )}
            <p className="text-sm font-semibold">
              {uploadProgress !== null
                ? `Uploading file to Firebase Storage (${uploadProgress}%)...`
                : 'Upload Syllabus, PYQ, Study PDF, or Image (Max 50 MB)'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Files are stored privately per user and organized by subject
              folder
            </p>
          </div>
        </label>

        {uploadError && (
          <div className="p-3.5 text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-lg">
            {uploadError}
          </div>
        )}

        {showLinkForm && (
          <form
            onSubmit={handleSaveExternalLink}
            className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-medium mb-1">
                Document Name *
              </label>
              <input
                type="text"
                required
                value={linkTitle}
                onChange={(e) => setLinkTitle(e.target.value)}
                placeholder="e.g., CS301 2024 End-Sem PYQ.pdf"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                PDF / Drive URL *
              </label>
              <input
                type="url"
                required
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://drive.google.com/..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <button
              type="submit"
              disabled={savingLink}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg"
            >
              {savingLink ? 'Saving...' : 'Save to Vault'}
            </button>
          </form>
        )}
      </section>

      {/* Subject Folders + File List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          <button
            onClick={() => setSelectedFolder('ALL')}
            className={`w-full flex items-center justify-between px-4 py-3 text-sm transition-colors ${
              selectedFolder === 'ALL'
                ? 'bg-blue-50/70 dark:bg-blue-950/40 font-semibold text-blue-700 dark:text-blue-300'
                : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Folder className="w-4 h-4" />
              All Subject Folders
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {vaultFiles.length}
            </span>
          </button>

          {subjects.map((sub) => (
            <button
              key={sub.id}
              onClick={() => setSelectedFolder(sub.id)}
              className={`w-full flex items-center justify-between px-4 py-3 text-sm transition-colors ${
                selectedFolder === sub.id
                  ? 'bg-blue-50/70 dark:bg-blue-950/40 font-semibold text-blue-700 dark:text-blue-300'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Folder className="w-4 h-4 shrink-0" />
                <span className="truncate">{sub.name}</span>
              </span>
              <span className="font-mono text-xs tabular-nums text-slate-500 shrink-0 ml-2">
                {folderCounts.get(sub.id) || 0}
              </span>
            </button>
          ))}
        </div>

        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
          {filteredFiles.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <FileText className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-sm font-medium">No PDFs in this folder yet</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Upload a syllabus copy or previous year paper above to keep it
                ready for exam week.
              </p>
            </div>
          ) : (
            filteredFiles.map((file) => {
              const uploadedAt = file.createdAt?.toDate
                ? file.createdAt.toDate().toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })
                : 'Just now';

              return (
                <div
                  key={file.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-semibold truncate">
                        {file.fileName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {file.subjectName} · {file.category} ·{' '}
                        <span className="font-mono tabular-nums">
                          {formatBytes(file.fileSize)}
                        </span>{' '}
                        · {uploadedAt}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 pl-8 sm:pl-0">
                    <a
                      href={file.downloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open PDF
                    </a>
                    <button
                      onClick={() => handleDeleteFile(file)}
                      aria-label={`Delete ${file.fileName}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
