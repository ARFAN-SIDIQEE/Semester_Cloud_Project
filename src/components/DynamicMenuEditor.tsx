import type { AxiosInstance } from 'axios';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  FolderPlus,
  ImagePlus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { extractApiErrorMessage } from '../services/apiClient';
import type {
  ApiSuccessEnvelope,
  DisplayTheme,
  DynamicCategory,
  DynamicMenuItem,
  Restaurant,
  RestaurantProfile,
} from '../types/api';
import { ConfirmModal } from './ConfirmModal';

type EditorSection = 'items' | 'categories' | 'profile';

interface DynamicMenuEditorProps {
  client: AxiosInstance;
  mode: 'admin' | 'customer';
  restaurantId: string;
  initialSection?: EditorSection;
  hideSectionTabs?: boolean;
  onDataChanged?: () => void;
}

const CURRENCIES = ['USD', 'EUR', 'GBP', 'PKR', 'AED', 'SAR', 'CAD', 'AUD', 'INR'];

const THEME_OPTIONS: { value: DisplayTheme; label: string; description: string; preview: string }[] = [
  {
    value: 'dark',
    label: 'Midnight Slate',
    description: 'High-contrast dark signage ideal for bright dining rooms & TVs',
    preview: 'bg-[#090D16] border-slate-700 text-white',
  },
  {
    value: 'warm',
    label: 'Warm Bistro',
    description: 'Rich espresso tones paired with warm amber accents',
    preview: 'bg-[#1E1410] border-amber-800/70 text-amber-50',
  },
  {
    value: 'light',
    label: 'Clean Daylight',
    description: 'Crisp editorial white cards for daytime cafes & bakeries',
    preview: 'bg-[#F8FAFC] border-slate-300 text-slate-900',
  },
];

function formatMoney(amount: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currency.toUpperCase(),
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function DynamicMenuEditor({
  client,
  mode,
  restaurantId,
  initialSection = 'items',
  hideSectionTabs = false,
  onDataChanged,
}: DynamicMenuEditorProps) {
  const endpoints = useMemo(() => {
    if (mode === 'customer') {
      return {
        profile: '/customer/restaurant',
        background: '/customer/restaurant/background',
        categories: '/customer/categories',
        category: (id: string) => `/customer/categories/${encodeURIComponent(id)}`,
        items: '/customer/items',
        item: (id: string) => `/customer/items/${encodeURIComponent(id)}`,
        itemImage: (id: string) => `/customer/items/${encodeURIComponent(id)}/image`,
      };
    }
    const rid = encodeURIComponent(restaurantId);
    return {
      profile: `/restaurants/${rid}/profile`,
      background: `/restaurants/${rid}/profile/background`,
      categories: `/restaurants/${rid}/categories`,
      category: (id: string) => `/restaurants/${rid}/categories/${encodeURIComponent(id)}`,
      items: `/restaurants/${rid}/items`,
      item: (id: string) => `/restaurants/${rid}/items/${encodeURIComponent(id)}`,
      itemImage: (id: string) => `/restaurants/${rid}/items/${encodeURIComponent(id)}/image`,
    };
  }, [mode, restaurantId]);

  const [section, setSection] = useState<EditorSection>(initialSection);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [profile, setProfile] = useState<RestaurantProfile | null>(null);
  const [categories, setCategories] = useState<DynamicCategory[]>([]);
  const [items, setItems] = useState<DynamicMenuItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Item Filters
  const [search, setSearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');

  // Profile form state
  const [profileForm, setProfileForm] = useState({
    name: '',
    contactPerson: '',
    email: '',
    phone: '',
    address: '',
    tagline: '',
    description: '',
    displayTheme: 'dark' as DisplayTheme,
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingBg, setUploadingBg] = useState(false);
  const bgInputRef = useRef<HTMLInputElement | null>(null);

  // Category modal state
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<DynamicCategory | null>(null);
  const [categoryForm, setCategoryForm] = useState({
    name: '',
    description: '',
    sortOrder: 0,
    isActive: true,
  });
  const [savingCategory, setSavingCategory] = useState(false);
  const [deleteCategoryTarget, setDeleteCategoryTarget] = useState<DynamicCategory | null>(null);

  // Item modal state
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DynamicMenuItem | null>(null);
  const [itemForm, setItemForm] = useState({
    name: '',
    description: '',
    categoryId: '',
    price: '',
    currency: 'USD',
    enabled: true,
    featured: false,
    sortOrder: 0,
  });
  const [pendingItemImage, setPendingItemImage] = useState<File | null>(null);
  const [pendingItemPreview, setPendingItemPreview] = useState<string | null>(null);
  const [savingItem, setSavingItem] = useState(false);
  const [uploadingItemId, setUploadingItemId] = useState<string | null>(null);
  const [deleteItemTarget, setDeleteItemTarget] = useState<DynamicMenuItem | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    setError(null);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const loadAll = useCallback(async () => {
    if (!restaurantId) return;
    setLoading(true);
    setError(null);
    try {
      const [profileRes, catRes, itemsRes] = await Promise.all([
        client.get<
          ApiSuccessEnvelope<{ restaurant: Restaurant; profile: RestaurantProfile }>
        >(endpoints.profile),
        client.get<ApiSuccessEnvelope<{ categories: DynamicCategory[] }>>(endpoints.categories),
        client.get<ApiSuccessEnvelope<{ items: DynamicMenuItem[] }>>(endpoints.items),
      ]);

      const rest = profileRes.data.data.restaurant;
      const prof = profileRes.data.data.profile;
      setRestaurant(rest);
      setProfile(prof);
      setCategories(catRes.data.data.categories);
      setItems(itemsRes.data.data.items);

      setProfileForm({
        name: rest.name || '',
        contactPerson: rest.contactPerson || '',
        email: rest.email || '',
        phone: rest.phone || '',
        address: rest.address || '',
        tagline: prof.tagline || '',
        description: prof.description || '',
        displayTheme: prof.displayTheme || 'dark',
      });
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load restaurant menu data.'));
    } finally {
      setLoading(false);
    }
  }, [client, endpoints, restaurantId]);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    return () => {
      if (pendingItemPreview) URL.revokeObjectURL(pendingItemPreview);
    };
  }, [pendingItemPreview]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedCategoryId !== 'ALL' && item.categoryId !== selectedCategoryId) {
        return false;
      }
      if (q) {
        const hay = `${item.name} ${item.description} ${item.categoryName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, search, selectedCategoryId]);

  // ========== PROFILE & BACKGROUND ==========
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profileForm.name.trim().length < 2) {
      setError('Restaurant name must be at least 2 characters.');
      return;
    }
    setSavingProfile(true);
    setError(null);
    try {
      const payload: Record<string, string> = {
        name: profileForm.name.trim(),
        tagline: profileForm.tagline.trim(),
        description: profileForm.description.trim(),
        displayTheme: profileForm.displayTheme,
      };
      if (profileForm.contactPerson.trim()) payload.contactPerson = profileForm.contactPerson.trim();
      if (profileForm.email.trim()) payload.email = profileForm.email.trim();
      if (profileForm.phone.trim()) payload.phone = profileForm.phone.trim();
      if (profileForm.address.trim()) payload.address = profileForm.address.trim();

      const res = await client.patch<
        ApiSuccessEnvelope<{ restaurant: Restaurant; profile: RestaurantProfile }>
      >(endpoints.profile, payload);
      setRestaurant(res.data.data.restaurant);
      setProfile(res.data.data.profile);
      showNotice('Restaurant details saved and synced to the digital display.');
      onDataChanged?.();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to update restaurant details.'));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleBackgroundFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      setError('Please upload a PNG or JPEG background image.');
      return;
    }
    setUploadingBg(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await client.post<ApiSuccessEnvelope<{ profile: RestaurantProfile }>>(
        endpoints.background,
        fd,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );
      setProfile(res.data.data.profile);
      showNotice('Background image uploaded and live on the digital display.');
      onDataChanged?.();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to upload background image.'));
    } finally {
      setUploadingBg(false);
    }
  };

  const handleClearBackground = async () => {
    setUploadingBg(true);
    setError(null);
    try {
      const res = await client.patch<
        ApiSuccessEnvelope<{ restaurant: Restaurant; profile: RestaurantProfile }>
      >(endpoints.profile, { backgroundImageUrl: null });
      setProfile(res.data.data.profile);
      showNotice('Background image removed.');
      onDataChanged?.();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to remove background image.'));
    } finally {
      setUploadingBg(false);
    }
  };

  // ========== CATEGORIES CRUD ==========
  const openCreateCategory = () => {
    setEditingCategory(null);
    setCategoryForm({
      name: '',
      description: '',
      sortOrder: categories.length,
      isActive: true,
    });
    setCategoryModalOpen(true);
  };

  const openEditCategory = (cat: DynamicCategory) => {
    setEditingCategory(cat);
    setCategoryForm({
      name: cat.name,
      description: cat.description || '',
      sortOrder: cat.sortOrder,
      isActive: cat.isActive,
    });
    setCategoryModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (categoryForm.name.trim().length < 2) {
      setError('Category name must be at least 2 characters.');
      return;
    }
    setSavingCategory(true);
    setError(null);
    try {
      if (editingCategory) {
        await client.patch(endpoints.category(editingCategory.id), {
          name: categoryForm.name.trim(),
          description: categoryForm.description.trim(),
          sortOrder: Number(categoryForm.sortOrder) || 0,
          isActive: categoryForm.isActive,
        });
        showNotice(`Category "${categoryForm.name.trim()}" updated.`);
      } else {
        await client.post(endpoints.categories, {
          name: categoryForm.name.trim(),
          description: categoryForm.description.trim(),
          sortOrder: Number(categoryForm.sortOrder) || 0,
          isActive: categoryForm.isActive,
        });
        showNotice(`Category "${categoryForm.name.trim()}" created.`);
      }
      setCategoryModalOpen(false);
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to save category.'));
    } finally {
      setSavingCategory(false);
    }
  };

  const handleToggleCategory = async (cat: DynamicCategory) => {
    setError(null);
    try {
      await client.patch(endpoints.category(cat.id), { isActive: !cat.isActive });
      showNotice(
        cat.isActive
          ? `Category "${cat.name}" hidden from display.`
          : `Category "${cat.name}" is now visible on display.`,
      );
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to update category status.'));
    }
  };

  const confirmDeleteCategory = async () => {
    if (!deleteCategoryTarget) return;
    setDeletingBusy(true);
    setError(null);
    try {
      await client.delete(endpoints.category(deleteCategoryTarget.id));
      const deletedName = deleteCategoryTarget.name;
      if (selectedCategoryId === deleteCategoryTarget.id) {
        setSelectedCategoryId('ALL');
      }
      setDeleteCategoryTarget(null);
      showNotice(`Deleted category "${deletedName}".`);
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to delete category.'));
    } finally {
      setDeletingBusy(false);
    }
  };

  // ========== MENU ITEMS CRUD ==========
  const openCreateItem = () => {
    if (categories.length === 0) {
      setSection('categories');
      setError('Create at least one menu category before adding menu items.');
      return;
    }
    const defaultCat =
      selectedCategoryId !== 'ALL' ? selectedCategoryId : categories[0].id;
    setEditingItem(null);
    setPendingItemImage(null);
    if (pendingItemPreview) URL.revokeObjectURL(pendingItemPreview);
    setPendingItemPreview(null);
    setItemForm({
      name: '',
      description: '',
      categoryId: defaultCat,
      price: '',
      currency: 'USD',
      enabled: true,
      featured: false,
      sortOrder: items.length,
    });
    setItemModalOpen(true);
  };

  const openEditItem = (item: DynamicMenuItem) => {
    setEditingItem(item);
    setPendingItemImage(null);
    if (pendingItemPreview) URL.revokeObjectURL(pendingItemPreview);
    setPendingItemPreview(null);
    setItemForm({
      name: item.name,
      description: item.description || '',
      categoryId: item.categoryId,
      price: String(item.price),
      currency: item.currency || 'USD',
      enabled: item.enabled,
      featured: item.featured,
      sortOrder: item.sortOrder,
    });
    setItemModalOpen(true);
  };

  const handlePendingImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      setError('Only PNG and JPEG images are supported for menu items.');
      return;
    }
    if (pendingItemPreview) URL.revokeObjectURL(pendingItemPreview);
    setPendingItemImage(file);
    setPendingItemPreview(URL.createObjectURL(file));
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericPrice = Number(itemForm.price);
    if (itemForm.name.trim().length < 2) {
      setError('Item name must be at least 2 characters.');
      return;
    }
    if (!itemForm.categoryId) {
      setError('Please select a category.');
      return;
    }
    if (Number.isNaN(numericPrice) || numericPrice < 0) {
      setError('Enter a valid non-negative price.');
      return;
    }

    setSavingItem(true);
    setError(null);
    try {
      let savedId = editingItem?.id;
      if (editingItem) {
        await client.patch(endpoints.item(editingItem.id), {
          name: itemForm.name.trim(),
          description: itemForm.description.trim(),
          categoryId: itemForm.categoryId,
          price: numericPrice,
          currency: itemForm.currency,
          enabled: itemForm.enabled,
          featured: itemForm.featured,
          sortOrder: Number(itemForm.sortOrder) || 0,
        });
      } else {
        const res = await client.post<ApiSuccessEnvelope<{ item: DynamicMenuItem }>>(
          endpoints.items,
          {
            name: itemForm.name.trim(),
            description: itemForm.description.trim(),
            categoryId: itemForm.categoryId,
            price: numericPrice,
            currency: itemForm.currency,
            enabled: itemForm.enabled,
            featured: itemForm.featured,
            sortOrder: Number(itemForm.sortOrder) || 0,
          },
        );
        savedId = res.data.data.item.id;
      }

      if (pendingItemImage && savedId) {
        const fd = new FormData();
        fd.append('image', pendingItemImage);
        await client.post(endpoints.itemImage(savedId), fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      }

      setItemModalOpen(false);
      setPendingItemImage(null);
      if (pendingItemPreview) URL.revokeObjectURL(pendingItemPreview);
      setPendingItemPreview(null);
      showNotice(
        editingItem
          ? `Updated "${itemForm.name.trim()}" on the digital menu.`
          : `Added "${itemForm.name.trim()}" to the digital menu.`,
      );
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to save menu item.'));
    } finally {
      setSavingItem(false);
    }
  };

  const handleToggleItem = async (item: DynamicMenuItem) => {
    setError(null);
    try {
      await client.patch(endpoints.item(item.id), { enabled: !item.enabled });
      setItems((prev) =>
        prev.map((row) => (row.id === item.id ? { ...row, enabled: !item.enabled } : row)),
      );
      showNotice(
        item.enabled
          ? `"${item.name}" disabled and hidden from display.`
          : `"${item.name}" enabled and visible on display.`,
      );
      onDataChanged?.();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to toggle item visibility.'));
    }
  };

  const handleQuickItemImageUpload = async (itemId: string, file: File) => {
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      setError('Only PNG and JPEG images are supported.');
      return;
    }
    setUploadingItemId(itemId);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await client.post<ApiSuccessEnvelope<{ item: DynamicMenuItem }>>(
        endpoints.itemImage(itemId),
        fd,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );
      setItems((prev) =>
        prev.map((row) => (row.id === itemId ? res.data.data.item : row)),
      );
      showNotice('Dish photo uploaded and live on display.');
      onDataChanged?.();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to upload dish photo.'));
    } finally {
      setUploadingItemId(null);
    }
  };

  const confirmDeleteItem = async () => {
    if (!deleteItemTarget) return;
    setDeletingBusy(true);
    setError(null);
    try {
      await client.delete(endpoints.item(deleteItemTarget.id));
      const deletedName = deleteItemTarget.name;
      setDeleteItemTarget(null);
      showNotice(`Deleted "${deletedName}".`);
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to delete menu item.'));
    } finally {
      setDeletingBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-12 w-full rounded-xl bg-white border border-[#E6E8EC] animate-pulse" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-56 rounded-xl bg-white border border-[#E6E8EC] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Feedback Banners */}
      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-[#15803D]"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss message">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-[#B91C1C]"
        >
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss error">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Section Tabs + Live Display Action */}
      {!hideSectionTabs && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center rounded-lg border border-[#E6E8EC] bg-white p-1">
            {(
              [
                { id: 'items', label: `Menu Items (${items.length})` },
                { id: 'categories', label: `Categories (${categories.length})` },
                { id: 'profile', label: 'Restaurant & Backdrop' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`h-9 rounded-md px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  section === tab.id
                    ? 'bg-[#FFF2EC] text-[#D9531E]'
                    : 'text-[#5F6B7A] hover:text-[#111827]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadAll}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E6E8EC] bg-white px-3.5 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8]"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#5F6B7A]" />
              <span>Refresh</span>
            </button>
            <a
              href={`/display/${encodeURIComponent(restaurantId)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E6E8EC] bg-white px-3.5 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8]"
            >
              <ExternalLink className="h-3.5 w-3.5 text-[#D9531E]" />
              <span>Preview Display</span>
            </a>
          </div>
        </div>
      )}

      {/* ============ MENU ITEMS TAB ============ */}
      {section === 'items' && (
        <div className="space-y-4">
          {/* Toolbar */}
          <div className="flex flex-col gap-3 rounded-xl border border-[#E6E8EC] bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5F6B7A]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search dishes or descriptions..."
                  className="h-10 w-full rounded-lg border border-[#E6E8EC] bg-[#F5F6F8] pl-9 pr-3 text-sm text-[#111827] placeholder:text-[#5F6B7A] focus:border-[#D9531E] focus:bg-white focus:outline-none"
                />
              </div>

              <select
                value={selectedCategoryId}
                onChange={(e) => setSelectedCategoryId(e.target.value)}
                aria-label="Filter by category"
                className="h-10 rounded-lg border border-[#E6E8EC] bg-[#F5F6F8] px-3 text-sm text-[#111827] focus:border-[#D9531E] focus:bg-white focus:outline-none"
              >
                <option value="ALL">All Categories ({items.length})</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name} ({cat.itemCount ?? 0})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openCreateCategory}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E6E8EC] bg-white px-3.5 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8]"
              >
                <FolderPlus className="h-4 w-4 text-[#5F6B7A]" />
                <span>Add Category</span>
              </button>
              <button
                type="button"
                onClick={openCreateItem}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9531E] px-4 text-xs font-semibold text-white hover:bg-[#B84214]"
              >
                <Plus className="h-4 w-4" />
                <span>Add Menu Item</span>
              </button>
            </div>
          </div>

          {/* Items Grid */}
          {categories.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E6E8EC] bg-white p-12 text-center">
              <FolderPlus className="mx-auto h-9 w-9 text-[#5F6B7A]" />
              <h3 className="mt-3 font-display text-base font-bold text-[#111827]">
                Start with a menu category
              </h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-[#5F6B7A]">
                Organize dishes into categories like Starters, Mains, Grill, Drinks, or Desserts.
              </p>
              <button
                type="button"
                onClick={openCreateCategory}
                className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9531E] px-4 text-sm font-semibold text-white hover:bg-[#B84214]"
              >
                <Plus className="h-4 w-4" />
                <span>Create First Category</span>
              </button>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E6E8EC] bg-white p-12 text-center">
              <UtensilsCrossed className="mx-auto h-9 w-9 text-[#5F6B7A]" />
              <h3 className="mt-3 font-display text-base font-bold text-[#111827]">
                No menu items found
              </h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-[#5F6B7A]">
                {search || selectedCategoryId !== 'ALL'
                  ? 'Try clearing your search or category filter.'
                  : 'Add dishes with photos, descriptions, and live pricing to appear on your display screen.'}
              </p>
              {!search && (
                <button
                  type="button"
                  onClick={openCreateItem}
                  className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9531E] px-4 text-sm font-semibold text-white hover:bg-[#B84214]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add First Item</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filteredItems.map((item) => {
                const isUploading = uploadingItemId === item.id;
                return (
                  <article
                    key={item.id}
                    className={`flex flex-col overflow-hidden rounded-xl border bg-white transition-colors ${
                      item.enabled
                        ? 'border-[#E6E8EC] hover:border-[#D9531E]/40'
                        : 'border-[#E6E8EC] bg-[#F8FAFC] opacity-80'
                    }`}
                  >
                    {/* Dish Photo */}
                    <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F5F6F8]">
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center text-[#94A3B8]">
                          <UtensilsCrossed className="h-8 w-8" />
                          <span className="mt-1.5 text-xs font-medium">No dish photo</span>
                        </div>
                      )}

                      <label
                        className={`absolute bottom-2.5 right-2.5 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[#111827]/80 px-2.5 text-xs font-semibold text-white backdrop-blur-sm hover:bg-[#111827] transition-colors ${
                          isUploading ? 'opacity-60 pointer-events-none' : ''
                        }`}
                      >
                        <ImagePlus className="h-3.5 w-3.5" />
                        <span>{isUploading ? 'Uploading...' : item.imageUrl ? 'Change' : 'Photo'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) handleQuickItemImageUpload(item.id, f);
                          }}
                        />
                      </label>

                      {item.featured && (
                        <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-md bg-[#D9531E] px-2 py-1 text-[11px] font-semibold text-white shadow-sm">
                          <Sparkles className="h-3 w-3" />
                          <span>Featured</span>
                        </span>
                      )}
                    </div>

                    {/* Content */}
                    <div className="flex flex-1 flex-col p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#D9531E] truncate">
                            {item.categoryName || 'Uncategorized'}
                          </p>
                          <h3 className="mt-0.5 truncate font-display text-base font-bold text-[#111827]">
                            {item.name}
                          </h3>
                        </div>
                        <span className="shrink-0 font-display text-base font-bold text-[#111827] tabular-nums">
                          {formatMoney(item.price, item.currency)}
                        </span>
                      </div>

                      <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#5F6B7A] flex-1">
                        {item.description || 'No description added.'}
                      </p>

                      {/* Actions Footer */}
                      <div className="mt-4 flex items-center justify-between border-t border-[#E6E8EC] pt-3">
                        <button
                          type="button"
                          onClick={() => handleToggleItem(item)}
                          className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                            item.enabled
                              ? 'bg-emerald-50 text-[#15803D] hover:bg-emerald-100'
                              : 'bg-slate-100 text-[#5F6B7A] hover:bg-slate-200'
                          }`}
                        >
                          {item.enabled ? (
                            <>
                              <Eye className="h-3.5 w-3.5" />
                              <span>Visible</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="h-3.5 w-3.5" />
                              <span>Hidden</span>
                            </>
                          )}
                        </button>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditItem(item)}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5F6B7A] hover:bg-[#F5F6F8] hover:text-[#111827]"
                            title="Edit item"
                            aria-label={`Edit ${item.name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteItemTarget(item)}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5F6B7A] hover:bg-red-50 hover:text-[#B91C1C]"
                            title="Delete item"
                            aria-label={`Delete ${item.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ============ CATEGORIES TAB ============ */}
      {section === 'categories' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6E8EC] bg-white p-4">
            <div>
              <h3 className="font-display text-sm font-bold text-[#111827]">Menu Categories</h3>
              <p className="text-xs text-[#5F6B7A]">
                Lower sort order appears first on your customer digital display.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateCategory}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9531E] px-4 text-xs font-semibold text-white hover:bg-[#B84214]"
            >
              <Plus className="h-4 w-4" />
              <span>Add Category</span>
            </button>
          </div>

          <div className="rounded-xl border border-[#E6E8EC] bg-white overflow-hidden">
            {categories.length === 0 ? (
              <div className="p-12 text-center">
                <FolderPlus className="mx-auto h-9 w-9 text-[#5F6B7A]" />
                <p className="mt-3 font-display text-base font-bold text-[#111827]">
                  No categories yet
                </p>
                <p className="mt-1 text-sm text-[#5F6B7A]">
                  Create categories to structure your digital menu screen.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E6E8EC] bg-[#F5F6F8]/70 text-xs font-medium text-[#5F6B7A]">
                      <th className="px-6 py-3">Order</th>
                      <th className="px-4 py-3">Category Name</th>
                      <th className="px-4 py-3">Description</th>
                      <th className="px-4 py-3 text-right">Items</th>
                      <th className="px-4 py-3">Visibility</th>
                      <th className="px-6 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E8EC]">
                    {categories.map((cat) => (
                      <tr key={cat.id} className="hover:bg-[#F5F6F8]/70 transition-colors">
                        <td className="px-6 py-3.5 font-mono text-xs text-[#5F6B7A] tabular-nums">
                          #{cat.sortOrder}
                        </td>
                        <td className="px-4 py-3.5 font-semibold text-[#111827]">{cat.name}</td>
                        <td className="px-4 py-3.5 text-xs text-[#5F6B7A] max-w-xs truncate">
                          {cat.description || '—'}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs font-semibold text-[#111827] tabular-nums">
                          {cat.itemCount ?? 0}
                        </td>
                        <td className="px-4 py-3.5">
                          <button
                            type="button"
                            onClick={() => handleToggleCategory(cat)}
                            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                              cat.isActive
                                ? 'bg-emerald-50 text-[#15803D] hover:bg-emerald-100'
                                : 'bg-slate-100 text-[#5F6B7A] hover:bg-slate-200'
                            }`}
                          >
                            {cat.isActive ? (
                              <>
                                <Eye className="h-3.5 w-3.5" />
                                <span>Visible</span>
                              </>
                            ) : (
                              <>
                                <EyeOff className="h-3.5 w-3.5" />
                                <span>Hidden</span>
                              </>
                            )}
                          </button>
                        </td>
                        <td className="px-6 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditCategory(cat)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E6E8EC] bg-white px-2.5 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8]"
                            >
                              <Pencil className="h-3 w-3" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteCategoryTarget(cat)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 bg-white text-[#B91C1C] hover:bg-red-50"
                              aria-label={`Delete category ${cat.name}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============ RESTAURANT & BACKDROP TAB ============ */}
      {section === 'profile' && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Background Image Card */}
          <section className="xl:col-span-5 rounded-xl border border-[#E6E8EC] bg-white p-6 space-y-4">
            <div>
              <h3 className="font-display text-base font-bold text-[#111827]">
                Display Background Image
              </h3>
              <p className="mt-1 text-xs text-[#5F6B7A]">
                Shown behind your categories and dishes on the full-screen digital display (PNG or
                JPEG).
              </p>
            </div>

            <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-[#E6E8EC] bg-[#090D16]">
              {profile?.backgroundImageUrl ? (
                <>
                  <img
                    src={profile.backgroundImageUrl}
                    alt={`${restaurant?.name || restaurantId} display background`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                  <div className="absolute bottom-3 left-3 right-3 text-white">
                    <p className="font-display text-sm font-bold truncate">
                      {profileForm.name || restaurant?.name}
                    </p>
                    {profileForm.tagline && (
                      <p className="text-xs text-white/80 truncate">{profileForm.tagline}</p>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center text-slate-400">
                  <ImagePlus className="h-8 w-8 text-slate-500" />
                  <p className="mt-2 text-xs font-medium text-slate-300">
                    No custom background uploaded
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Using selected display theme backdrop
                  </p>
                </div>
              )}
            </div>

            <input
              ref={bgInputRef}
              type="file"
              accept="image/png,image/jpeg"
              onChange={handleBackgroundFileChange}
              className="hidden"
            />

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={uploadingBg}
                onClick={() => bgInputRef.current?.click()}
                className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-[#D9531E] px-4 text-xs font-semibold text-white hover:bg-[#B84214] disabled:opacity-60"
              >
                <Upload className="h-4 w-4" />
                <span>
                  {uploadingBg
                    ? 'Uploading...'
                    : profile?.backgroundImageUrl
                      ? 'Replace Background'
                      : 'Upload Background'}
                </span>
              </button>
              {profile?.backgroundImageUrl && (
                <button
                  type="button"
                  disabled={uploadingBg}
                  onClick={handleClearBackground}
                  className="inline-flex h-10 items-center justify-center rounded-lg border border-red-200 bg-white px-3.5 text-xs font-semibold text-[#B91C1C] hover:bg-red-50 disabled:opacity-60"
                >
                  Remove
                </button>
              )}
            </div>

            <p className="font-mono text-[11px] text-[#5F6B7A] tabular-nums">
              Dynamic Menu Version: v{profile?.dynamicMenuVersion ?? 1}
              {profile?.backgroundStorageProvider ? ` · ${profile.backgroundStorageProvider}` : ''}
            </p>
          </section>

          {/* Details & Display Theme Form */}
          <form
            onSubmit={handleSaveProfile}
            className="xl:col-span-7 rounded-xl border border-[#E6E8EC] bg-white p-6 space-y-5"
          >
            <div>
              <h3 className="font-display text-base font-bold text-[#111827]">
                Restaurant Details & Theme
              </h3>
              <p className="mt-1 text-xs text-[#5F6B7A]">
                All updates sync immediately to `/display/{restaurantId}`.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#111827]">
                  Restaurant Name
                </label>
                <input
                  type="text"
                  required
                  value={profileForm.name}
                  onChange={(e) => setProfileForm((p) => ({ ...p, name: e.target.value }))}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] bg-white px-3 text-sm text-[#111827] focus:border-[#D9531E] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#111827]">
                  Menu Tagline
                </label>
                <input
                  type="text"
                  value={profileForm.tagline}
                  onChange={(e) => setProfileForm((p) => ({ ...p, tagline: e.target.value }))}
                  placeholder="e.g. Fresh Wood-Fired Kitchen · Open Daily 11 AM – 11 PM"
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] bg-white px-3 text-sm text-[#111827] focus:border-[#D9531E] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#111827]">
                  About / Description
                </label>
                <textarea
                  rows={2}
                  value={profileForm.description}
                  onChange={(e) => setProfileForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Optional short description shown below your restaurant name"
                  className="mt-1.5 w-full rounded-lg border border-[#E6E8EC] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#D9531E] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111827]">
                  Contact Person
                </label>
                <input
                  type="text"
                  value={profileForm.contactPerson}
                  onChange={(e) => setProfileForm((p) => ({ ...p, contactPerson: e.target.value }))}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] bg-white px-3 text-sm text-[#111827] focus:border-[#D9531E] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111827]">Phone</label>
                <input
                  type="text"
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] bg-white px-3 text-sm text-[#111827] focus:border-[#D9531E] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111827]">Email</label>
                <input
                  type="email"
                  value={profileForm.email}
                  onChange={(e) => setProfileForm((p) => ({ ...p, email: e.target.value }))}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] bg-white px-3 text-sm text-[#111827] focus:border-[#D9531E] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111827]">Address</label>
                <input
                  type="text"
                  value={profileForm.address}
                  onChange={(e) => setProfileForm((p) => ({ ...p, address: e.target.value }))}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] bg-white px-3 text-sm text-[#111827] focus:border-[#D9531E] focus:outline-none"
                />
              </div>
            </div>

            {/* Theme Selector */}
            <div>
              <label className="block text-xs font-semibold text-[#111827]">Display Theme</label>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {THEME_OPTIONS.map((opt) => {
                  const active = profileForm.displayTheme === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setProfileForm((p) => ({ ...p, displayTheme: opt.value }))}
                      className={`rounded-xl border p-3 text-left transition-all ${
                        active
                          ? 'border-[#D9531E] ring-2 ring-[#D9531E]/20'
                          : 'border-[#E6E8EC] hover:border-[#CBD5E1]'
                      }`}
                    >
                      <div className={`h-8 w-full rounded-md border ${opt.preview} flex items-center px-2.5 text-[10px] font-mono`}>
                        Menu · $14
                      </div>
                      <p className="mt-2 text-xs font-bold text-[#111827]">{opt.label}</p>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#5F6B7A]">
                        {opt.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end border-t border-[#E6E8EC] pt-4">
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex h-10 items-center justify-center rounded-lg bg-[#D9531E] px-5 text-sm font-semibold text-white hover:bg-[#B84214] disabled:opacity-60"
              >
                {savingProfile ? 'Saving Changes...' : 'Save Restaurant Details'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ============ CATEGORY MODAL ============ */}
      {categoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/50 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={handleSaveCategory}
            className="w-full max-w-md rounded-2xl border border-[#E6E8EC] bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#111827]">
                {editingCategory ? 'Edit Category' : 'Add Menu Category'}
              </h3>
              <button
                type="button"
                onClick={() => setCategoryModalOpen(false)}
                className="rounded-lg p-1.5 text-[#5F6B7A] hover:bg-[#F5F6F8]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111827]">Category Name</label>
              <input
                type="text"
                required
                value={categoryForm.name}
                onChange={(e) => setCategoryForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Signature Burgers"
                className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm focus:border-[#D9531E] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111827]">
                Description (Optional)
              </label>
              <textarea
                rows={2}
                value={categoryForm.description}
                onChange={(e) => setCategoryForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Short subtitle displayed under the category heading"
                className="mt-1.5 w-full rounded-lg border border-[#E6E8EC] px-3 py-2 text-sm focus:border-[#D9531E] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#111827]">Sort Order</label>
                <input
                  type="number"
                  min={0}
                  value={categoryForm.sortOrder}
                  onChange={(e) =>
                    setCategoryForm((f) => ({ ...f, sortOrder: Number(e.target.value) }))
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm focus:border-[#D9531E] focus:outline-none"
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-[#111827]">
                  <input
                    type="checkbox"
                    checked={categoryForm.isActive}
                    onChange={(e) => setCategoryForm((f) => ({ ...f, isActive: e.target.checked }))}
                    className="h-4 w-4 rounded accent-[#D9531E]"
                  />
                  <span>Visible on display</span>
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 border-t border-[#E6E8EC] pt-4">
              <button
                type="button"
                onClick={() => setCategoryModalOpen(false)}
                className="h-10 rounded-lg border border-[#E6E8EC] px-4 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCategory}
                className="h-10 rounded-lg bg-[#D9531E] px-5 text-xs font-semibold text-white hover:bg-[#B84214] disabled:opacity-60"
              >
                {savingCategory ? 'Saving...' : editingCategory ? 'Save Category' : 'Create Category'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ============ MENU ITEM MODAL ============ */}
      {itemModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/50 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={handleSaveItem}
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E6E8EC] bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#111827]">
                {editingItem ? 'Edit Menu Item' : 'Add Menu Item'}
              </h3>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="rounded-lg p-1.5 text-[#5F6B7A] hover:bg-[#F5F6F8]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Optional Image Upload */}
            <div className="flex items-center gap-4">
              <div className="h-20 w-28 shrink-0 overflow-hidden rounded-xl border border-[#E6E8EC] bg-[#F5F6F8] flex items-center justify-center">
                {pendingItemPreview || editingItem?.imageUrl ? (
                  <img
                    src={pendingItemPreview || editingItem?.imageUrl || ''}
                    alt="Item preview"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <UtensilsCrossed className="h-6 w-6 text-[#94A3B8]" />
                )}
              </div>
              <div className="min-w-0">
                <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-[#E6E8EC] bg-white px-3 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8]">
                  <ImagePlus className="h-3.5 w-3.5 text-[#D9531E]" />
                  <span>{pendingItemPreview || editingItem?.imageUrl ? 'Change Photo' : 'Upload Dish Photo'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    className="hidden"
                    onChange={handlePendingImagePick}
                  />
                </label>
                <p className="mt-1 text-[11px] text-[#5F6B7A]">PNG or JPEG recommended.</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#111827]">Item Name</label>
                <input
                  type="text"
                  required
                  value={itemForm.name}
                  onChange={(e) => setItemForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Truffle Smash Burger"
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm focus:border-[#D9531E] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#111827]">Category</label>
                <select
                  required
                  value={itemForm.categoryId}
                  onChange={(e) => setItemForm((f) => ({ ...f, categoryId: e.target.value }))}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] bg-white px-3 text-sm focus:border-[#D9531E] focus:outline-none"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111827]">Price</label>
                <input
                  type="number"
                  required
                  min={0}
                  step="0.01"
                  value={itemForm.price}
                  onChange={(e) => setItemForm((f) => ({ ...f, price: e.target.value }))}
                  placeholder="14.99"
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm font-mono tabular-nums focus:border-[#D9531E] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111827]">Currency</label>
                <select
                  value={itemForm.currency}
                  onChange={(e) => setItemForm((f) => ({ ...f, currency: e.target.value }))}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] bg-white px-3 text-sm focus:border-[#D9531E] focus:outline-none"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#111827]">Description</label>
                <textarea
                  rows={2}
                  value={itemForm.description}
                  onChange={(e) => setItemForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Ingredients, spice level, or portion size"
                  className="mt-1.5 w-full rounded-lg border border-[#E6E8EC] px-3 py-2 text-sm focus:border-[#D9531E] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111827]">Sort Order</label>
                <input
                  type="number"
                  min={0}
                  value={itemForm.sortOrder}
                  onChange={(e) =>
                    setItemForm((f) => ({ ...f, sortOrder: Number(e.target.value) }))
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm focus:border-[#D9531E] focus:outline-none"
                />
              </div>

              <div className="flex flex-col justify-end gap-2 pb-1">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#111827]">
                  <input
                    type="checkbox"
                    checked={itemForm.enabled}
                    onChange={(e) => setItemForm((f) => ({ ...f, enabled: e.target.checked }))}
                    className="h-4 w-4 rounded accent-[#D9531E]"
                  />
                  <span>Enabled on display</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#111827]">
                  <input
                    type="checkbox"
                    checked={itemForm.featured}
                    onChange={(e) => setItemForm((f) => ({ ...f, featured: e.target.checked }))}
                    className="h-4 w-4 rounded accent-[#D9531E]"
                  />
                  <span>Highlight as Featured</span>
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 border-t border-[#E6E8EC] pt-4">
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="h-10 rounded-lg border border-[#E6E8EC] px-4 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingItem}
                className="h-10 rounded-lg bg-[#D9531E] px-5 text-xs font-semibold text-white hover:bg-[#B84214] disabled:opacity-60"
              >
                {savingItem ? 'Saving...' : editingItem ? 'Save Changes' : 'Add Item'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Category */}
      <ConfirmModal
        open={Boolean(deleteCategoryTarget)}
        title={`Delete "${deleteCategoryTarget?.name}"?`}
        description="Deleting this category also removes any menu items assigned to it from the digital display. This action cannot be undone."
        confirmLabel="Delete Category"
        variant="danger"
        busy={deletingBusy}
        onConfirm={confirmDeleteCategory}
        onCancel={() => setDeleteCategoryTarget(null)}
      />

      {/* Confirm Delete Item */}
      <ConfirmModal
        open={Boolean(deleteItemTarget)}
        title={`Delete "${deleteItemTarget?.name}"?`}
        description="This dish will be removed from the restaurant menu and digital display immediately."
        confirmLabel="Delete Item"
        variant="danger"
        busy={deletingBusy}
        onConfirm={confirmDeleteItem}
        onCancel={() => setDeleteItemTarget(null)}
      />
    </div>
  );
}
