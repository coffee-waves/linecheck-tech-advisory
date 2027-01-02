import { useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  LogIn,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ChecklistCategory,
  ChecklistItem,
  SavedChecklist,
} from '../types/linecheck';
import { CHECKLIST_TEMPLATES } from '../data/seedData';
import { useAuth } from '../context/AuthContext';

interface ChecklistsDashboardProps {
  checklists: SavedChecklist[];
  loading: boolean;
  syncError: string | null;
  onCreateChecklist: (checklist: Omit<SavedChecklist, 'id' | 'updatedAt'>) => Promise<string>;
  onUpdateChecklist: (checklist: SavedChecklist) => Promise<void>;
  onDeleteChecklist: (id: string) => Promise<void>;
}

type StatusFilter = 'All' | 'In Progress' | 'Completed' | 'Not Started';

const CATEGORIES: ChecklistCategory[] = [
  'Sunday Readiness',
  'Security & Governance',
  'Client Onboarding',
  'Capital / UAT',
  'Custom',
];

function getCompletionMetrics(items: ChecklistItem[]) {
  const total = items.length;
  const completed = items.filter((item) => item.completed).length;
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
  const status: Exclude<StatusFilter, 'All'> =
    total > 0 && completed === total
      ? 'Completed'
      : completed > 0
        ? 'In Progress'
        : 'Not Started';
  return { total, completed, percent, status };
}

export function ChecklistsDashboard({
  checklists,
  loading,
  syncError,
  onCreateChecklist,
  onUpdateChecklist,
  onDeleteChecklist,
}: ChecklistsDashboardProps) {
  const { user, authReady, signingIn, authError, signInWithGoogle } = useAuth();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [categoryFilter, setCategoryFilter] = useState<'All' | ChecklistCategory>('All');
  const [showTemplates, setShowTemplates] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [savingAction, setSavingAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Add item inline state
  const [newItemLabel, setNewItemLabel] = useState('');
  const [newItemOwner, setNewItemOwner] = useState('');

  // Create checklist modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftCategory, setDraftCategory] = useState<ChecklistCategory>('Sunday Readiness');
  const [draftCadence, setDraftCadence] = useState('Weekly · Fridays 3:45 PM');
  const [draftCampus, setDraftCampus] = useState('Main Campus');
  const [draftNotes, setDraftNotes] = useState('');
  const [draftItemsText, setDraftItemsText] = useState('');

  const summary = useMemo(() => {
    let completedLists = 0;
    let totalItems = 0;
    let checkedItems = 0;

    for (const list of checklists) {
      const m = getCompletionMetrics(list.items);
      if (m.status === 'Completed') completedLists += 1;
      totalItems += m.total;
      checkedItems += m.completed;
    }

    const overallPercent = totalItems === 0 ? 0 : Math.round((checkedItems / totalItems) * 100);
    return {
      totalLists: checklists.length,
      completedLists,
      totalItems,
      checkedItems,
      overallPercent,
    };
  }, [checklists]);

  const filteredChecklists = useMemo(() => {
    return checklists.filter((list) => {
      const metrics = getCompletionMetrics(list.items);
      if (statusFilter !== 'All' && metrics.status !== statusFilter) return false;
      if (categoryFilter !== 'All' && list.category !== categoryFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matchesTitle = list.title.toLowerCase().includes(q);
        const matchesCampus = list.campusTag.toLowerCase().includes(q);
        const matchesItem = list.items.some((i) => i.label.toLowerCase().includes(q));
        if (!matchesTitle && !matchesCampus && !matchesItem) return false;
      }
      return true;
    });
  }, [checklists, statusFilter, categoryFilter, searchQuery]);

  const activeChecklist = useMemo(() => {
    if (selectedId) {
      const found = checklists.find((c) => c.id === selectedId);
      if (found) return found;
    }
    return filteredChecklists[0] ?? checklists[0] ?? null;
  }, [checklists, filteredChecklists, selectedId]);

  const runMutation = async (fn: () => Promise<void>) => {
    setActionError(null);
    setSavingAction(true);
    try {
      await fn();
    } catch {
      setActionError('Could not save your checklist update to Firestore. Please try again.');
    } finally {
      setSavingAction(false);
    }
  };

  const handleToggleItem = (list: SavedChecklist, itemId: string) => {
    const updatedItems = list.items.map((item) =>
      item.id === itemId ? { ...item, completed: !item.completed } : item
    );
    void runMutation(() =>
      onUpdateChecklist({
        ...list,
        items: updatedItems,
        updatedAt: new Date().toISOString().slice(0, 10),
      })
    );
  };

  const handleAddItem = (e: FormEvent) => {
    e.preventDefault();
    if (!activeChecklist || !newItemLabel.trim()) return;
    if (activeChecklist.items.length >= 20) {
      setActionError('Each checklist can hold up to 20 verification steps.');
      return;
    }
    const nextItem: ChecklistItem = {
      id: `item-${Date.now()}`,
      label: newItemLabel.trim(),
      completed: false,
      owner: newItemOwner.trim() || undefined,
    };
    const labelCopy = newItemLabel;
    setNewItemLabel('');
    setNewItemOwner('');
    void runMutation(async () => {
      try {
        await onUpdateChecklist({
          ...activeChecklist,
          items: [...activeChecklist.items, nextItem],
          updatedAt: new Date().toISOString().slice(0, 10),
        });
      } catch (err) {
        setNewItemLabel(labelCopy);
        throw err;
      }
    });
  };

  const handleDeleteItem = (list: SavedChecklist, itemId: string) => {
    void runMutation(() =>
      onUpdateChecklist({
        ...list,
        items: list.items.filter((i) => i.id !== itemId),
        updatedAt: new Date().toISOString().slice(0, 10),
      })
    );
  };

  const handleResetChecks = (list: SavedChecklist) => {
    void runMutation(() =>
      onUpdateChecklist({
        ...list,
        items: list.items.map((i) => ({ ...i, completed: false })),
        updatedAt: new Date().toISOString().slice(0, 10),
      })
    );
  };

  const handleCompleteAll = (list: SavedChecklist) => {
    void runMutation(() =>
      onUpdateChecklist({
        ...list,
        items: list.items.map((i) => ({ ...i, completed: true })),
        updatedAt: new Date().toISOString().slice(0, 10),
      })
    );
  };

  const handleDuplicate = (list: SavedChecklist) => {
    void runMutation(async () => {
      const newId = await onCreateChecklist({
        title: `${list.title} (Copy)`,
        category: list.category,
        cadence: list.cadence,
        campusTag: list.campusTag,
        notes: list.notes,
        items: list.items.map((item, idx) => ({
          ...item,
          id: `dup-${Date.now()}-${idx}`,
          completed: false,
        })),
      });
      setSelectedId(newId);
    });
  };

  const handleCloneTemplate = (template: Omit<SavedChecklist, 'id' | 'updatedAt'>) => {
    void runMutation(async () => {
      const newId = await onCreateChecklist({
        ...template,
        items: template.items.map((item, idx) => ({
          ...item,
          id: `tpl-${Date.now()}-${idx}`,
          completed: false,
        })),
      });
      setSelectedId(newId);
      setShowTemplates(false);
    });
  };

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!draftTitle.trim()) return;
    const parsedItems: ChecklistItem[] = draftItemsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 20)
      .map((label, idx) => ({
        id: `new-${Date.now()}-${idx}`,
        label,
        completed: false,
      }));

    void runMutation(async () => {
      const newId = await onCreateChecklist({
        title: draftTitle.trim(),
        category: draftCategory,
        cadence: draftCadence.trim() || 'One-Time',
        campusTag: draftCampus.trim() || 'Main Campus',
        notes: draftNotes.trim(),
        items: parsedItems,
      });
      setSelectedId(newId);
      setDraftTitle('');
      setDraftNotes('');
      setDraftItemsText('');
      setIsCreateOpen(false);
    });
  };

  const handleConfirmDelete = (id: string) => {
    void runMutation(async () => {
      await onDeleteChecklist(id);
      if (selectedId === id) {
        const remaining = checklists.filter((c) => c.id !== id);
        setSelectedId(remaining[0]?.id ?? null);
      }
      setConfirmDeleteId(null);
    });
  };

  // Auth loading state
  if (!authReady) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
        <div className="h-8 w-72 rounded bg-[#E2DFD7] dark:bg-[#222228] animate-pulse" />
        <div className="h-44 rounded-xl bg-[#E2DFD7]/70 dark:bg-[#222228]/60 animate-pulse" />
      </div>
    );
  }

  // Signed-out prompt: private per-user synced checklists
  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl p-8 sm:p-10 space-y-6">
          <div className="space-y-2">
            <p className="text-sm font-medium text-[#93560D] dark:text-[#E5AE52]">
              Private Synced Checklists
            </p>
            <h1 className="font-display text-3xl font-bold tracking-tight text-[#141416] dark:text-[#F5F3EE]">
              Sign in to manage your LineCheck checklists
            </h1>
            <p className="text-sm text-stone-600 dark:text-[#D4D0C8] leading-relaxed">
              Every signed-in user gets a private Firestore workspace for Sunday readiness
              pre-flights, kids check-in routines, and security stabilization lists—synced across
              laptop, booth, and tablet.
            </p>
          </div>

          {authError && (
            <div className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-sm text-red-800 dark:text-red-300">
              {authError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void signInWithGoogle()}
              className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg cursor-pointer disabled:opacity-50"
            >
              <LogIn className="w-4 h-4" aria-hidden="true" />
              {signingIn ? 'Opening Google Sign-In...' : 'Sign in with Google'}
            </button>
            <span className="inline-flex items-center gap-1.5 text-xs text-stone-500 dark:text-[#A6A29A]">
              <ShieldCheck className="w-4 h-4 text-[#93560D] dark:text-[#E5AE52]" />
              Your checklists are private to your account only
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header & Primary Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-[#E2DFD7] dark:border-[#2B2B33]">
        <div className="space-y-2 max-w-2xl">
          <p className="text-sm font-medium text-[#93560D] dark:text-[#E5AE52]">
            User Checklists Dashboard · {user.email}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#141416] dark:text-[#F5F3EE]">
            Saved LineCheck checklists &amp; readiness status
          </h1>
          <p className="text-sm text-stone-600 dark:text-[#A6A29A] leading-relaxed">
            Run weekly Friday pre-flight verifications, track Phase 2 security stabilization, or
            build custom campus checklists. Your lists sync privately to Cloud Firestore.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setShowTemplates((prev) => !prev)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#232329] dark:text-[#F5F3EE] bg-white dark:bg-[#17171B] border border-[#D1CCC1] dark:border-[#35353F] hover:bg-[#EFECE6] dark:hover:bg-[#222228] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Copy className="w-4 h-4" aria-hidden="true" />
            {showTemplates ? 'Hide Templates' : 'LineCheck Templates'}
          </button>

          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#B46E15] dark:focus-visible:ring-offset-[#0F0F11]"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            New Checklist
          </button>
        </div>
      </div>

      {(syncError || actionError) && (
        <div
          role="alert"
          className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 flex items-center justify-between text-sm text-red-800 dark:text-red-300"
        >
          <span>{actionError || syncError}</span>
          {actionError && (
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="p-1 hover:underline cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* KPI Summary Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#E2DFD7] dark:divide-[#2B2B33]">
        <div className="p-5">
          <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Saved Checklists</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#141416] dark:text-white">
            {summary.totalLists}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Completed Lists</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#93560D] dark:text-[#E5AE52]">
            {summary.completedLists} / {summary.totalLists}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Verification Items Checked</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#141416] dark:text-white">
            {summary.checkedItems} / {summary.totalItems}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Overall Completion</p>
          <div className="mt-1 flex items-center gap-3">
            <span className="font-mono-tabular text-2xl font-semibold text-[#141416] dark:text-white">
              {summary.overallPercent}%
            </span>
            <div className="flex-1 h-2 bg-[#E2DFD7] dark:bg-[#222228] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#B46E15] dark:bg-[#D99B38] rounded-full transition-[width] duration-200"
                style={{ width: `${summary.overallPercent}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Quick-Clone Templates Drawer */}
      {showTemplates && (
        <div className="p-6 bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-[#141416] dark:text-[#F5F3EE]">
                Clone a LineCheck Standard Template
              </h2>
              <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                Creates a fresh editable checklist in your private Firestore workspace.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowTemplates(false)}
              className="p-1.5 text-stone-500 hover:text-[#141416] dark:hover:text-white cursor-pointer"
              aria-label="Close templates"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {CHECKLIST_TEMPLATES.map((tpl) => (
              <div
                key={tpl.title}
                className="p-4 rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#17171B]/60 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-1.5">
                  <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                    {tpl.category} · {tpl.items.length} items
                  </p>
                  <h3 className="text-sm font-semibold text-[#141416] dark:text-[#F5F3EE]">
                    {tpl.title}
                  </h3>
                  <p className="text-xs text-stone-600 dark:text-[#A6A29A] leading-relaxed">
                    {tpl.notes}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingAction}
                  onClick={() => handleCloneTemplate(tpl)}
                  className="w-full py-2 px-3 text-xs font-semibold text-[#93560D] dark:text-[#E5AE52] bg-white dark:bg-[#17171B] border border-[#D1CCC1] dark:border-[#35353F] hover:border-[#B46E15] dark:hover:border-[#D99B38] rounded-lg cursor-pointer disabled:opacity-50"
                >
                  Use Template
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E2DFD7]/70 dark:bg-[#222228]/80 rounded-lg self-start">
          {(['All', 'In Progress', 'Completed', 'Not Started'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                statusFilter === status
                  ? 'bg-white dark:bg-[#0F0F11] text-[#141416] dark:text-white shadow-sm'
                  : 'text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE]'
              }`}
            >
              {status}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative">
            <Search
              className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search checklists or tasks..."
              aria-label="Search checklists"
              className="w-full sm:w-64 pl-9 pr-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE] placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
            />
          </div>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'All' | ChecklistCategory)}
            className="px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE] focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
          >
            <option value="All">All Categories</option>
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Loading Skeleton State */}
      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-36 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#17171B] animate-pulse"
              />
            ))}
          </div>
          <div className="lg:col-span-7 h-96 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#17171B] animate-pulse" />
        </div>
      ) : checklists.length === 0 ? (
        <div className="p-8 sm:p-10 bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E2DFD7] dark:border-[#2B2B33]">
            <div className="space-y-1.5 max-w-xl">
              <h2 className="font-display text-xl font-bold text-[#141416] dark:text-[#F5F3EE]">
                Get started with your first Sunday checklist
              </h2>
              <p className="text-sm text-stone-600 dark:text-[#A6A29A]">
                Pick a ready-made church template below to add it in one click, or build a custom
                list from scratch.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" />
              Create Custom List
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {CHECKLIST_TEMPLATES.map((tpl) => (
              <div
                key={tpl.title}
                className="p-5 rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1]/70 dark:bg-[#17171B]/50 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-1.5">
                  <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                    {tpl.category} · {tpl.items.length} steps
                  </p>
                  <h3 className="text-sm font-semibold text-[#141416] dark:text-[#F5F3EE]">
                    {tpl.title}
                  </h3>
                  <p className="text-xs text-stone-600 dark:text-[#A6A29A] leading-relaxed">
                    {tpl.notes}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingAction}
                  onClick={() => handleCloneTemplate(tpl)}
                  className="w-full py-2 px-3 text-xs font-semibold text-[#93560D] dark:text-[#E5AE52] bg-white dark:bg-[#17171B] border border-[#D1CCC1] dark:border-[#35353F] hover:border-[#B46E15] dark:hover:border-[#D99B38] rounded-lg cursor-pointer disabled:opacity-50"
                >
                  Start With This List
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Saved Checklists List */}
          <div className="lg:col-span-5 space-y-3">
            {filteredChecklists.length === 0 ? (
              <div className="p-8 text-center bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl space-y-2">
                <p className="text-sm font-semibold text-[#141416] dark:text-[#F5F3EE]">
                  No checklists match your current filter
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('All');
                    setCategoryFilter('All');
                    setSearchQuery('');
                  }}
                  className="text-xs font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline cursor-pointer"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              filteredChecklists.map((list) => {
                const metrics = getCompletionMetrics(list.items);
                const isSelected = activeChecklist?.id === list.id;

                return (
                  <article
                    key={list.id}
                    className={`rounded-xl border transition-colors ${
                      isSelected
                        ? 'bg-white dark:bg-[#1F1F24] border-[#B46E15] dark:border-[#D99B38] ring-1 ring-[#B46E15]/20 dark:ring-[#D99B38]/25'
                        : 'bg-white dark:bg-[#17171B] border-[#E2DFD7] dark:border-[#2B2B33] hover:border-[#D1CCC1] dark:hover:border-[#3E3E48]'
                    }`}
                  >
                    <div className="p-5 space-y-3">
                      <button
                        type="button"
                        onClick={() => setSelectedId(list.id)}
                        className="w-full text-left space-y-2 cursor-pointer focus-visible:outline-none"
                      >
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-500 dark:text-[#A6A29A]">
                          <span>{list.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{list.campusTag}</span>
                        </div>

                        <h2 className="font-display text-base font-bold text-[#141416] dark:text-[#F5F3EE] leading-snug">
                          {list.title}
                        </h2>

                        <div className="pt-1 space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span
                              className={`inline-flex items-center gap-1.5 font-medium ${
                                metrics.status === 'Completed'
                                  ? 'text-[#93560D] dark:text-[#E5AE52]'
                                  : metrics.status === 'In Progress'
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-stone-500 dark:text-[#A6A29A]'
                              }`}
                            >
                              {metrics.status === 'Completed' ? (
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : metrics.status === 'In Progress' ? (
                                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <Circle className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              {metrics.status}
                            </span>
                            <span className="font-mono-tabular text-stone-600 dark:text-[#D4D0C8]">
                              {metrics.completed}/{metrics.total} · {metrics.percent}%
                            </span>
                          </div>

                          <div className="h-1.5 w-full bg-[#E2DFD7] dark:bg-[#222228] rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-[width] duration-200 ${
                                metrics.status === 'Completed'
                                  ? 'bg-[#B46E15] dark:bg-[#D99B38]'
                                  : 'bg-[#7A766F] dark:bg-[#A6A29A]'
                              }`}
                              style={{ width: `${metrics.percent}%` }}
                            />
                          </div>
                        </div>
                      </button>

                      <div className="pt-3 border-t border-[#EFECE6] dark:border-[#2B2B33]/80 flex items-center justify-between gap-2 text-xs">
                        <span className="text-stone-500 dark:text-[#A6A29A] truncate">
                          {list.cadence}
                        </span>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={savingAction}
                            onClick={() => handleDuplicate(list)}
                            title="Duplicate checklist"
                            className="px-2 py-1 text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-white cursor-pointer disabled:opacity-50"
                          >
                            Duplicate
                          </button>

                          {confirmDeleteId === list.id ? (
                            <span className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={savingAction}
                                onClick={() => handleConfirmDelete(list.id)}
                                className="px-2 py-1 rounded bg-red-600 text-white font-semibold hover:bg-red-700 cursor-pointer disabled:opacity-50"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-1.5 py-1 text-stone-500 hover:text-[#232329] dark:hover:text-[#F5F3EE] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(list.id)}
                              aria-label={`Delete ${list.title}`}
                              className="inline-flex items-center gap-1 px-2 py-1 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </div>

          {/* Right Column: Active Checklist Workspace */}
          <div className="lg:col-span-7">
            {activeChecklist ? (
              (() => {
                const activeMetrics = getCompletionMetrics(activeChecklist.items);
                return (
                  <section className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl overflow-hidden">
                    <div className="p-6 border-b border-[#E2DFD7] dark:border-[#2B2B33] space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-[#A6A29A]">
                            <span>{activeChecklist.category}</span>
                            <span aria-hidden="true">·</span>
                            <span>{activeChecklist.cadence}</span>
                            <span aria-hidden="true">·</span>
                            <span>Updated {activeChecklist.updatedAt}</span>
                          </div>
                          <h2 className="font-display text-2xl font-bold text-[#141416] dark:text-[#F5F3EE]">
                            {activeChecklist.title}
                          </h2>
                          {activeChecklist.notes && (
                            <p className="text-sm text-stone-600 dark:text-[#A6A29A] leading-relaxed">
                              {activeChecklist.notes}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={savingAction}
                            onClick={() => handleCompleteAll(activeChecklist)}
                            className="px-3 py-1.5 text-xs font-medium text-[#93560D] dark:text-[#E5AE52] border border-[#D99B38]/50 dark:border-[#D99B38]/40 hover:bg-[#D99B38]/12 dark:hover:bg-[#D99B38]/15 rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
                          >
                            Mark All Done
                          </button>
                          <button
                            type="button"
                            disabled={savingAction}
                            onClick={() => handleResetChecks(activeChecklist)}
                            title="Uncheck all items for next week"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-[#D4D0C8] border border-[#D1CCC1] dark:border-[#35353F] hover:bg-[#EFECE6] dark:hover:bg-[#222228] rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                            Reset Checks
                          </button>
                        </div>
                      </div>

                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-stone-700 dark:text-[#D4D0C8]">
                            Status: {activeMetrics.status}
                          </span>
                          <span className="font-mono-tabular font-semibold text-[#141416] dark:text-[#F5F3EE]">
                            {activeMetrics.completed} of {activeMetrics.total} completed (
                            {activeMetrics.percent}%)
                          </span>
                        </div>
                        <div className="h-2 w-full bg-[#E2DFD7] dark:bg-[#222228] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#B46E15] dark:bg-[#D99B38] rounded-full transition-[width] duration-200"
                            style={{ width: `${activeMetrics.percent}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="divide-y divide-[#EFECE6] dark:divide-[#2B2B33]/80">
                      {activeChecklist.items.length === 0 ? (
                        <div className="p-8 text-center text-sm text-stone-500 dark:text-[#A6A29A]">
                          No verification items in this checklist yet. Add your first step below.
                        </div>
                      ) : (
                        activeChecklist.items.map((item) => (
                          <div
                            key={item.id}
                            className="px-6 py-3.5 flex items-start justify-between gap-4 hover:bg-[#F6F5F1]/80 dark:hover:bg-[#222228]/40"
                          >
                            <label className="flex items-start gap-3.5 flex-1 cursor-pointer min-h-[28px]">
                              <input
                                type="checkbox"
                                checked={item.completed}
                                onChange={() => handleToggleItem(activeChecklist, item.id)}
                                className="mt-1 h-4 w-4 rounded border-[#D1CCC1] dark:border-[#3E3E48] accent-[#B46E15] dark:accent-[#D99B38] text-[#B46E15] focus:ring-[#B46E15] cursor-pointer shrink-0"
                              />
                              <span className="space-y-0.5">
                                <span
                                  className={`block text-sm leading-snug ${
                                    item.completed
                                      ? 'line-through text-stone-400 dark:text-[#F5F3EE]0'
                                      : 'text-[#141416] dark:text-[#F5F3EE]'
                                  }`}
                                >
                                  {item.label}
                                </span>
                                {item.owner && (
                                  <span className="block text-xs text-stone-500 dark:text-[#A6A29A]">
                                    Owner: {item.owner}
                                  </span>
                                )}
                              </span>
                            </label>

                            <button
                              type="button"
                              onClick={() => handleDeleteItem(activeChecklist, item.id)}
                              aria-label={`Remove item ${item.label}`}
                              className="p-1.5 text-stone-400 hover:text-red-600 dark:hover:text-red-400 rounded cursor-pointer shrink-0"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>

                    <form
                      onSubmit={handleAddItem}
                      className="p-5 bg-[#F6F5F1] dark:bg-[#17171B]/60 border-t border-[#E2DFD7] dark:border-[#2B2B33] flex flex-col sm:flex-row gap-3"
                    >
                      <input
                        type="text"
                        maxLength={240}
                        value={newItemLabel}
                        onChange={(e) => setNewItemLabel(e.target.value)}
                        placeholder="Add a new checklist verification step..."
                        aria-label="New checklist step"
                        className="flex-1 px-3.5 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE] placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
                      />
                      <input
                        type="text"
                        maxLength={60}
                        value={newItemOwner}
                        onChange={(e) => setNewItemOwner(e.target.value)}
                        placeholder="Owner (optional)"
                        aria-label="Item owner"
                        className="sm:w-36 px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE] placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
                      />
                      <button
                        type="submit"
                        disabled={!newItemLabel.trim() || savingAction}
                        className="px-4 py-2 text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Add Step
                      </button>
                    </form>
                  </section>
                );
              })()
            ) : null}
          </div>
        </div>
      )}

      {/* Create New Checklist Modal */}
      {isCreateOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-checklist-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-xl bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2DFD7] dark:border-[#2B2B33]">
              <h2
                id="create-checklist-title"
                className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]"
              >
                Create New Checklist
              </h2>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="p-1.5 text-stone-500 hover:bg-[#EFECE6] dark:hover:bg-[#222228] rounded-lg cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="p-6 space-y-4">
              <div>
                <label
                  htmlFor="new-list-title"
                  className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1"
                >
                  Checklist Title *
                </label>
                <input
                  id="new-list-title"
                  type="text"
                  required
                  maxLength={140}
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="e.g., Easter Sunday High-Attendance Readiness"
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE] focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="new-list-category"
                    className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1"
                  >
                    Category
                  </label>
                  <select
                    id="new-list-category"
                    value={draftCategory}
                    onChange={(e) => setDraftCategory(e.target.value as ChecklistCategory)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="new-list-cadence"
                    className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1"
                  >
                    Cadence
                  </label>
                  <input
                    id="new-list-cadence"
                    type="text"
                    maxLength={80}
                    value={draftCadence}
                    onChange={(e) => setDraftCadence(e.target.value)}
                    placeholder="Weekly · Fridays"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="new-list-campus"
                    className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1"
                  >
                    Campus / Client Tag
                  </label>
                  <input
                    id="new-list-campus"
                    type="text"
                    maxLength={80}
                    value={draftCampus}
                    onChange={(e) => setDraftCampus(e.target.value)}
                    placeholder="LC-001 · Main"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="new-list-notes"
                  className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1"
                >
                  Short Notes (Optional)
                </label>
                <input
                  id="new-list-notes"
                  type="text"
                  maxLength={600}
                  value={draftNotes}
                  onChange={(e) => setDraftNotes(e.target.value)}
                  placeholder="Purpose or timing reminder for this list"
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                />
              </div>

              <div>
                <label
                  htmlFor="new-list-items"
                  className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1"
                >
                  Initial Checklist Items (one per line, up to 50)
                </label>
                <textarea
                  id="new-list-items"
                  rows={5}
                  value={draftItemsText}
                  onChange={(e) => setDraftItemsText(e.target.value)}
                  placeholder={
                    'Verify Guest Wi-Fi DHCP lease cap for 2x holiday crowd\nTest all 4 Lobby Check-In Brother printers\nConfirm Resi livestream local SSD backup armed'
                  }
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE] placeholder:text-stone-400"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#E2DFD7] dark:border-[#2B2B33]">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-stone-700 dark:text-[#D4D0C8] hover:bg-[#EFECE6] dark:hover:bg-[#222228] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAction}
                  className="px-5 py-2 text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {savingAction ? 'Saving...' : 'Save Checklist'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
