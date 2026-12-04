import React, { useCallback, useEffect, useState } from 'react';
import { Edit3, Plus, Trash2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { AdminMediaField, useDeferredMediaCleanup } from '../../components/admin/AdminMediaField.tsx';
import {
  deleteCategoryFromFirestore,
  fetchAdminCategoriesFromFirestore,
  saveCategoryToFirestore,
} from '../../lib/firebase-store.ts';
import {
  IMAGE_OPTIMIZATION_PRESETS,
  deleteFirebaseStorageMediaByUrl,
} from '../../lib/media-upload.ts';
import { resolveAssetUrl } from '../../lib/assetUrl.ts';
import type { CategoryRecord } from '../../types.ts';

const DEFAULT_CAT_IMG = '/src/assets/images/cat_n8n_workflows_1796212536522.jpg';

const EMPTY_CAT = {
  name: '',
  slug: '',
  description: '',
  imageUrl: DEFAULT_CAT_IMG,
  displayOrder: 0,
  isActive: true,
};

export function AdminCategoriesTab() {
  const { refreshStorefront, notify } = useApp();
  const {
    initPersisted,
    trackSessionUpload,
    handleReplacedUrl,
    commitSavedUrls,
    discardSessionUploads,
  } = useDeferredMediaCleanup();

  const [items, setItems] = useState<Array<CategoryRecord & { firestoreId?: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingFirestoreId, setEditingFirestoreId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_CAT);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAdminCategoriesFromFirestore();
      setItems(data);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to load categories.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  const closeFormAndCleanup = async () => {
    await discardSessionUploads();
    setShowForm(false);
  };

  const openNew = () => {
    setEditingId(null);
    setEditingFirestoreId(null);
    initPersisted([]);
    setForm({ ...EMPTY_CAT, displayOrder: items.length + 1 });
    setShowForm(true);
  };

  const openEdit = (c: CategoryRecord & { firestoreId?: string }) => {
    setEditingId(c.id);
    setEditingFirestoreId(c.firestoreId || c.slug);
    initPersisted([c.imageUrl]);
    setForm({
      name: c.name,
      slug: c.slug,
      description: c.description,
      imageUrl: c.imageUrl,
      displayOrder: c.displayOrder,
      isActive: c.isActive,
    });
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || uploadingImage) return;
    setSaving(true);
    try {
      await saveCategoryToFirestore({
        ...form,
        id: editingId || undefined,
        firestoreId: editingFirestoreId || undefined,
      });
      await commitSavedUrls([form.imageUrl]);
      notify(editingId ? 'Category updated.' : 'Category created.', 'success');
      setShowForm(false);
      setEditingId(null);
      setEditingFirestoreId(null);
      await Promise.all([loadCategories(), refreshStorefront()]);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (c: CategoryRecord & { firestoreId?: string }) => {
    try {
      await saveCategoryToFirestore({
        ...c,
        isActive: !c.isActive,
        firestoreId: c.firestoreId || c.slug,
      });
      await Promise.all([loadCategories(), refreshStorefront()]);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Could not update category.', 'error');
    }
  };

  const handleDelete = async (c: CategoryRecord & { firestoreId?: string }) => {
    try {
      await deleteCategoryFromFirestore(c.firestoreId || c.slug);
      await deleteFirebaseStorageMediaByUrl(c.imageUrl);
      notify('Category deleted.', 'info');
      await Promise.all([loadCategories(), refreshStorefront()]);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Could not delete category.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#172554] dark:text-slate-100">
            Manage Categories
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Organize digital product categories displayed across the customer storefront and product
            forms.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="btn-gradient inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold"
        >
          <Plus className="h-4 w-4" />
          <span>Add Category</span>
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <h3 className="font-display text-base font-semibold text-[#172554] dark:text-slate-100">
              {editingId ? 'Edit Category' : 'Create Category'}
            </h3>
            <button
              type="button"
              onClick={() => {
                void closeFormAndCleanup();
              }}
              className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Category Name *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Category Slug {editingId ? '(Locked)' : '(Auto if blank)'}
              </label>
              <input
                type="text"
                disabled={Boolean(editingId)}
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                placeholder="e.g. ai_agents"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-[#172554] disabled:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:disabled:bg-slate-800"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Description
              </label>
              <input
                type="text"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div className="sm:col-span-2">
              <AdminMediaField
                label="Category Image (WebP / AVIF / JPEG / PNG)"
                badge={IMAGE_OPTIMIZATION_PRESETS.category.label}
                kind="image"
                folder="categories"
                optimizePreset="category"
                value={form.imageUrl}
                defaultResetValue={DEFAULT_CAT_IMG}
                onChange={(nextUrl) => setForm((p) => ({ ...p, imageUrl: nextUrl }))}
                onUploadingChange={setUploadingImage}
                onUploaded={async (result, prevUrl) => {
                  trackSessionUpload(result.url);
                  if (prevUrl && prevUrl !== result.url) await handleReplacedUrl(prevUrl);
                  notify('Category image uploaded.', 'success');
                }}
                onCleared={async (prevUrl) => {
                  await handleReplacedUrl(prevUrl);
                }}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Display Order
              </label>
              <input
                type="number"
                value={form.displayOrder}
                onChange={(e) => setForm({ ...form, displayOrder: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                void closeFormAndCleanup();
              }}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingImage}
              className="btn-gradient rounded-lg px-5 py-2 text-xs font-semibold disabled:opacity-60"
            >
              {uploadingImage
                ? 'Upload in progress...'
                : saving
                  ? 'Saving...'
                  : 'Save Category'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {loading ? (
          <div className="col-span-2 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Loading categories...
          </div>
        ) : items.length === 0 ? (
          <div className="col-span-2 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            No categories found.
          </div>
        ) : (
          items.map((c) => (
            <div
              key={c.id}
              className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <img
                src={resolveAssetUrl(
                  c.imageUrl || '/src/assets/images/cat_n8n_workflows_1796212536522.jpg'
                )}
                alt={c.name}
                referrerPolicy="no-referrer"
                className="h-16 w-20 shrink-0 rounded-lg border border-slate-200 object-cover dark:border-slate-700"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="truncate font-display text-sm font-semibold text-[#172554] dark:text-slate-100">
                    {c.name}
                  </h3>
                  <button
                    type="button"
                    onClick={() => toggleActive(c)}
                    className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                      c.isActive
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {c.isActive ? 'Active' : 'Hidden'}
                  </button>
                </div>
                <div className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                  {c.slug}
                </div>
                <p className="mt-1 line-clamp-1 text-xs text-slate-600 dark:text-slate-300">
                  {c.description}
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEdit(c)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline dark:text-blue-400"
                  >
                    <Edit3 className="h-3 w-3" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(c)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
