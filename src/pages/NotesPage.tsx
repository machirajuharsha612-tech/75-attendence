import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Eye,
  FileEdit,
  Plus,
  Save,
  Search,
  Trash2,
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
import { StudyNote } from '../types';

export function NotesPage() {
  const { user } = useAuth();
  const { notes, subjects } = useData();

  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);

  // Editor state
  const [draftTitle, setDraftTitle] = useState('');
  const [draftSubjectId, setDraftSubjectId] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [draftTagsInput, setDraftTagsInput] = useState('');
  const [previewMode, setPreviewMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes.filter((n) => {
      if (subjectFilter !== 'ALL' && n.subjectId !== subjectFilter) {
        return false;
      }
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.subjectName.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [notes, subjectFilter, searchQuery]);

  const activeNote: StudyNote | undefined = useMemo(
    () => notes.find((n) => n.id === selectedNoteId),
    [notes, selectedNoteId]
  );

  // Select first filtered note on load if none selected
  useEffect(() => {
    if (!selectedNoteId && filteredNotes.length > 0) {
      loadNoteIntoEditor(filteredNotes[0]);
    }
  }, [filteredNotes, selectedNoteId]);

  const loadNoteIntoEditor = (note: StudyNote) => {
    setSelectedNoteId(note.id);
    setDraftTitle(note.title);
    setDraftSubjectId(note.subjectId);
    setDraftContent(note.content);
    setDraftTagsInput(note.tags.join(', '));
    setSaveNotice(null);
  };

  const handleNewNote = () => {
    setSelectedNoteId('NEW');
    setDraftTitle('');
    const defaultSub =
      subjectFilter !== 'ALL'
        ? subjectFilter
        : subjects[0]?.id || 'general';
    setDraftSubjectId(defaultSub);
    setDraftContent('');
    setDraftTagsInput('');
    setPreviewMode(false);
    setSaveNotice(null);
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !draftTitle.trim()) return;
    setSaving(true);
    setSaveNotice(null);

    const matchedSub = subjects.find((s) => s.id === draftSubjectId);
    const subjectName = matchedSub?.name || 'General Notes';
    const subjectId = matchedSub?.id || 'general';

    const tags = draftTagsInput
      .split(',')
      .map((t) => t.trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 10);

    try {
      if (selectedNoteId && selectedNoteId !== 'NEW' && activeNote) {
        const path = `users/${user.uid}/notes/${activeNote.id}`;
        await updateDoc(doc(db, path), {
          subjectId,
          subjectName,
          title: draftTitle.trim().slice(0, 160),
          content: draftContent.slice(0, 25000),
          tags,
          updatedAt: serverTimestamp(),
        });
        setSaveNotice('Saved changes');
      } else {
        const id = `note_${Date.now()}`;
        const path = `users/${user.uid}/notes/${id}`;
        await setDoc(doc(db, path), {
          ownerId: user.uid,
          subjectId,
          subjectName,
          title: draftTitle.trim().slice(0, 160),
          content: draftContent.slice(0, 25000),
          tags,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setSelectedNoteId(id);
        setSaveNotice('Note created');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/notes`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    if (!user) return;
    const path = `users/${user.uid}/notes/${noteId}`;
    try {
      await deleteDoc(doc(db, path));
      if (selectedNoteId === noteId) {
        setSelectedNoteId(null);
        setDraftTitle('');
        setDraftContent('');
        setDraftTagsInput('');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const formatTimestamp = (note: StudyNote) => {
    if (!note.updatedAt?.toDate) return 'Just now';
    return note.updatedAt.toDate().toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="space-y-6">
      {/* Header + Filter Controls */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight font-display">
              Subject-Wise Notes Workspace
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Organize unit summaries, exam formulas, and lecture takeaways per
              subject.
            </p>
          </div>
          <button
            onClick={handleNewNote}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            New Note
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search notes by title, content, or tag (e.g., Unit 1, Mid-Sem)..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 sm:w-64"
          >
            <option value="ALL">All Subjects ({notes.length})</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Sidebar: Notes List */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {filteredNotes.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <BookOpen className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-sm font-medium">No matching notes</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Create a note or clear your search filter.
              </p>
            </div>
          ) : (
            filteredNotes.map((note) => {
              const isSelected = selectedNoteId === note.id;
              return (
                <button
                  key={note.id}
                  onClick={() => loadNoteIntoEditor(note)}
                  className={`w-full text-left p-4 transition-colors space-y-1.5 ${
                    isSelected
                      ? 'bg-indigo-50/70 dark:bg-indigo-950/40'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <p className="text-sm font-semibold truncate">{note.title}</p>
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                    <span className="truncate">{note.subjectName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[11px] shrink-0">
                      {formatTimestamp(note)}
                    </span>
                  </div>
                  {note.tags.length > 0 && (
                    <p className="text-[11px] text-indigo-600 dark:text-indigo-400 truncate">
                      {note.tags.join(' · ')}
                    </p>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Right Pane: Rich Markdown/Text Editor */}
        <form
          onSubmit={handleSaveNote}
          className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewMode(false)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                  !previewMode
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <FileEdit className="w-3.5 h-3.5" />
                Write
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode(true)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                  previewMode
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                Preview
              </button>
              {saveNotice && (
                <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium ml-2">
                  {saveNotice}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {activeNote && (
                <button
                  type="button"
                  onClick={() => handleDeleteNote(activeNote.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              )}
              <button
                type="submit"
                disabled={saving || !draftTitle.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 disabled:opacity-50 rounded-lg transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Note'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">
                Note Title *
              </label>
              <input
                type="text"
                required
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="e.g., Unit 2 — CPU Scheduling Algorithms"
                className="w-full px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Subject</label>
              <select
                value={draftSubjectId}
                onChange={(e) => setDraftSubjectId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="general">General Notes</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">
              Tags (comma separated)
            </label>
            <input
              type="text"
              value={draftTagsInput}
              onChange={(e) => setDraftTagsInput(e.target.value)}
              placeholder="Unit 1, Important for Mid-Sem, Formula Sheet"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          {previewMode ? (
            <div className="min-h-[300px] p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-2 text-sm leading-relaxed whitespace-pre-wrap">
              {draftContent || (
                <span className="text-slate-400">Nothing to preview yet.</span>
              )}
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium mb-1">
                Markdown / Study Notes
              </label>
              <textarea
                rows={13}
                value={draftContent}
                onChange={(e) => setDraftContent(e.target.value)}
                placeholder="Write lecture notes, key derivations, or Markdown snippets..."
                className="w-full p-3 text-sm font-mono leading-relaxed rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
