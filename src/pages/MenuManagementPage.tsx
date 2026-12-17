import { ExternalLink, FileImage, RefreshCw, Upload, X } from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ConfirmModal } from '../components/ConfirmModal';
import { StatusText } from '../components/StatusText';
import { apiClient, extractApiErrorMessage } from '../services/apiClient';
import type {
  ApiSuccessEnvelope,
  MenuHistoryItem,
  MenuItem,
  Restaurant,
} from '../types/api';
import {
  formatBytes,
  formatTimestamp,
  validateImageFileClient,
} from '../validators/clientValidators';

export function MenuManagementPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [selectedId, setSelectedId] = useState<string>(searchParams.get('restaurantId') || '');
  const [currentMenu, setCurrentMenu] = useState<MenuItem | null>(null);
  const [history, setHistory] = useState<MenuHistoryItem[]>([]);
  const [loadingRestaurants, setLoadingRestaurants] = useState(true);
  const [loadingMenu, setLoadingMenu] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploading, setUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);
  const [previewModalItem, setPreviewModalItem] = useState<{ title: string; url: string } | null>(
    null,
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadRestaurants = useCallback(async () => {
    setLoadingRestaurants(true);
    try {
      const res = await apiClient.get<ApiSuccessEnvelope<{ items: Restaurant[] }>>('/restaurants', {
        params: { limit: 100 },
      });
      const list = res.data.data.items;
      setRestaurants(list);
      const paramId = searchParams.get('restaurantId')?.toUpperCase();
      if (paramId && list.some((r) => r.restaurantId === paramId)) {
        setSelectedId(paramId);
      } else if (list.length > 0 && !selectedId) {
        setSelectedId(list[0].restaurantId);
      }
    } catch {
      setRestaurants([]);
    } finally {
      setLoadingRestaurants(false);
    }
  }, [searchParams, selectedId]);

  useEffect(() => {
    loadRestaurants();
  }, [loadRestaurants]);

  const loadRestaurantMenus = useCallback(async (restaurantId: string) => {
    if (!restaurantId) return;
    setLoadingMenu(true);
    try {
      const [currRes, histRes] = await Promise.all([
        apiClient.get<ApiSuccessEnvelope<{ menu: MenuItem | null }>>(
          `/restaurants/${restaurantId}/menus/current`,
        ),
        apiClient.get<ApiSuccessEnvelope<{ history: MenuHistoryItem[] }>>(
          `/restaurants/${restaurantId}/menus/history`,
        ),
      ]);
      setCurrentMenu(currRes.data.data.menu);
      setHistory(histRes.data.data.history);
    } catch {
      setCurrentMenu(null);
      setHistory([]);
    } finally {
      setLoadingMenu(false);
    }
  }, []);

  useEffect(() => {
    if (selectedId) {
      loadRestaurantMenus(selectedId);
    }
  }, [selectedId, loadRestaurantMenus]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const activeRestaurant = restaurants.find((r) => r.restaurantId === selectedId) || null;
  const isSubscriptionActive = activeRestaurant?.subscriptionStatus === 'ACTIVE';

  const handleSelectRestaurant = (id: string) => {
    setSelectedId(id);
    setSearchParams({ restaurantId: id });
    setSelectedFile(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setFileError(null);
    setUploadSuccess(null);
    setUploadError(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadSuccess(null);
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const validationError = validateImageFileClient(file, 10);
    if (validationError) {
      setFileError(validationError);
      setSelectedFile(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      return;
    }

    setFileError(null);
    setSelectedFile(file);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const executeUpload = async () => {
    if (!activeRestaurant || !selectedFile) return;

    setConfirmReplaceOpen(false);
    setUploading(true);
    setUploadProgress(0);
    setUploadError(null);
    setUploadSuccess(null);

    try {
      const formData = new FormData();
      formData.append('menuImage', selectedFile);

      if (currentMenu) {
        formData.append('confirmReplace', 'true');
        await apiClient.patch(
          `/restaurants/${activeRestaurant.restaurantId}/menus/${currentMenu.id}/replace`,
          formData,
          {
            headers: { 'Content-Type': 'multipart/form-data' },
            onUploadProgress: (evt) => {
              if (evt.total) {
                setUploadProgress(Math.round((evt.loaded / evt.total) * 100));
              }
            },
          },
        );
        setUploadSuccess(
          `Menu replaced successfully for ${activeRestaurant.restaurantId}. Connected displays will update automatically.`,
        );
      } else {
        await apiClient.post(`/restaurants/${activeRestaurant.restaurantId}/menus`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
          onUploadProgress: (evt) => {
            if (evt.total) {
              setUploadProgress(Math.round((evt.loaded / evt.total) * 100));
            }
          },
        });
        setUploadSuccess(
          `Menu v1 uploaded and activated for ${activeRestaurant.restaurantId}.`,
        );
      }

      setSelectedFile(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await Promise.all([loadRestaurantMenus(activeRestaurant.restaurantId), loadRestaurants()]);
    } catch (err) {
      setUploadError(extractApiErrorMessage(err, 'Menu upload failed.'));
    } finally {
      setUploading(false);
    }
  };

  const handleUploadClick = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !activeRestaurant) return;
    if (currentMenu) {
      setConfirmReplaceOpen(true);
    } else {
      executeUpload();
    }
  };

  if (loadingRestaurants) {
    return <div className="h-64 rounded-xl border border-slate-200 bg-white animate-pulse" />;
  }

  if (restaurants.length === 0) {
    return (
      <div className="rounded-2xl border border-[#EFEFEF] bg-white p-12 text-center shadow-[0_2px_10px_rgba(17,24,39,0.03)]">
        <p className="text-sm font-semibold text-[#1A1D1F]">No restaurants registered yet</p>
        <p className="mt-1 text-xs text-[#6F767E]">
          Add a restaurant first so you can upload and manage its digital menu images.
        </p>
        <Link
          to="/admin/restaurants"
          className="mt-4 inline-block rounded-xl bg-[#E56B4E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D45B3E]"
        >
          Go to Restaurants
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Restaurant Selector Bar */}
      <div className="flex flex-col gap-4 rounded-2xl border border-[#EFEFEF] bg-white p-4 shadow-[0_2px_10px_rgba(17,24,39,0.03)] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="menu-restaurant-select" className="text-xs font-semibold text-slate-700">
            Select Restaurant
          </label>
          <select
            id="menu-restaurant-select"
            value={selectedId}
            onChange={(e) => handleSelectRestaurant(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-slate-900 focus:outline-none"
          >
            {restaurants.map((r) => (
              <option key={r.restaurantId} value={r.restaurantId}>
                {r.restaurantId} — {r.name}
              </option>
            ))}
          </select>

          {activeRestaurant && (
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span>Subscription:</span>
              <StatusText status={activeRestaurant.subscriptionStatus} />
            </div>
          )}
        </div>

        {activeRestaurant && (
          <div className="flex items-center gap-2">
            <a
              href={`/display/${activeRestaurant.restaurantId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Open /display/{activeRestaurant.restaurantId}</span>
            </a>
          </div>
        )}
      </div>

      {!isSubscriptionActive && activeRestaurant && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900 flex flex-wrap items-center justify-between gap-3"
        >
          <span>
            Subscription for <strong>{activeRestaurant.name}</strong> is currently inactive. Active
            subscription is required before uploading or replacing menus.
          </span>
          <Link
            to="/admin/subscriptions"
            className="rounded-lg bg-amber-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 whitespace-nowrap"
          >
            Manage Subscriptions
          </Link>
        </div>
      )}

      {/* Main Split: Current Menu + Upload/Replace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Current Active Menu */}
        <section className="lg:col-span-6 rounded-2xl border border-[#EFEFEF] bg-white p-6 shadow-[0_2px_10px_rgba(17,24,39,0.03)]">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Current Active Menu
              </h3>
              <p className="text-xs text-slate-500">
                Live menu served to /display/{activeRestaurant?.restaurantId}
              </p>
            </div>
            {currentMenu && (
              <span className="font-mono text-xs font-semibold text-slate-900">
                v{currentMenu.version}
              </span>
            )}
          </div>

          {loadingMenu ? (
            <div className="mt-5 h-64 rounded-lg bg-slate-100 animate-pulse" />
          ) : currentMenu ? (
            <div className="mt-5 space-y-4">
              <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-950">
                <img
                  src={currentMenu.imageUrl}
                  alt={`Active menu v${currentMenu.version} for ${activeRestaurant?.name}`}
                  referrerPolicy="no-referrer"
                  className="h-64 w-full object-contain"
                />
              </div>

              <dl className="grid grid-cols-2 gap-3 text-xs pt-2">
                <div>
                  <dt className="text-slate-500">File Name</dt>
                  <dd className="mt-0.5 truncate font-medium text-slate-900">
                    {currentMenu.fileName}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Version & Status</dt>
                  <dd className="mt-0.5 flex items-center gap-2 font-mono text-slate-900">
                    <span>v{currentMenu.version}</span>
                    <span>·</span>
                    <StatusText status={currentMenu.status} />
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Uploaded Timestamp</dt>
                  <dd className="mt-0.5 font-mono text-slate-700 tabular-nums">
                    {formatTimestamp(currentMenu.uploadedAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">File Size & Storage</dt>
                  <dd className="mt-0.5 font-mono text-slate-700 tabular-nums">
                    {formatBytes(currentMenu.fileSize)} · {currentMenu.storageProvider}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-slate-500">Object Storage Key</dt>
                  <dd className="mt-0.5 truncate font-mono text-[11px] text-slate-600">
                    {currentMenu.s3ObjectKey}
                  </dd>
                </div>
              </dl>
            </div>
          ) : (
            <div className="mt-5 flex h-64 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
              <FileImage className="h-8 w-8 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-700">No active menu uploaded yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Upload a PNG, JPG, or JPEG menu image on the right to publish v1.
              </p>
            </div>
          )}
        </section>

        {/* Upload or Replace Menu Form */}
        <section className="lg:col-span-6 rounded-2xl border border-[#EFEFEF] bg-white p-6 shadow-[0_2px_10px_rgba(17,24,39,0.03)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFEFEF] pb-4">
            <div>
              <h3 className="font-display text-base font-semibold text-[#1A1D1F]">
                {currentMenu ? 'Replace Existing Menu' : 'Upload New Menu'}
              </h3>
              <p className="text-xs text-[#6F767E]">
                PNG, JPG, or JPEG up to 10 MB · Verified server-side before storage
              </p>
            </div>
          </div>

          <form onSubmit={handleUploadClick} className="mt-5 space-y-4">
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5 text-center">
              <input
                ref={fileInputRef}
                id="menu-file-input"
                type="file"
                accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                onChange={handleFileChange}
                disabled={!isSubscriptionActive || uploading}
                className="sr-only"
              />
              <label
                htmlFor="menu-file-input"
                className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors ${
                  !isSubscriptionActive ? 'pointer-events-none opacity-50' : ''
                }`}
              >
                <Upload className="h-4 w-4 text-slate-600" />
                <span>{selectedFile ? 'Choose Different Image' : 'Select PNG / JPG Image'}</span>
              </label>
              <p className="mt-2 text-xs text-slate-500">
                {selectedFile
                  ? `${selectedFile.name} (${formatBytes(selectedFile.size)})`
                  : 'Accepted formats: PNG, JPG, JPEG · Max 10 MB'}
              </p>
            </div>

            {fileError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                {fileError}
              </div>
            )}

            {previewUrl && (
              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-700">Selected Image Preview</p>
                <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-950">
                  <img
                    src={previewUrl}
                    alt="Selected menu upload preview"
                    className="h-48 w-full object-contain"
                  />
                </div>
              </div>
            )}

            {uploading && (
              <div>
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>Uploading to cloud storage...</span>
                  <span className="font-mono tabular-nums">{uploadProgress}%</span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#F8F9FA]">
                  <div
                    className="h-full bg-[#E56B4E] transition-all duration-150"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            {uploadError && (
              <div className="rounded-xl border border-[#FCE8E6] bg-[#FCE8E6]/60 px-3.5 py-2.5 text-xs text-[#D93025]">
                {uploadError}
              </div>
            )}

            {uploadSuccess && (
              <div className="rounded-xl border border-[#E6F4EA] bg-[#E6F4EA]/70 px-3.5 py-2.5 text-xs text-[#1E8E3E]">
                {uploadSuccess}
              </div>
            )}

            <div className="flex items-center justify-end pt-2">
              <button
                type="submit"
                disabled={!selectedFile || !isSubscriptionActive || uploading || Boolean(fileError)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#E56B4E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#D45B3E] transition-colors disabled:opacity-50"
              >
                {currentMenu ? (
                  <>
                    <RefreshCw className="h-4 w-4" />
                    <span>{uploading ? 'Replacing...' : `Replace Menu (v${currentMenu.version + 1})`}</span>
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    <span>{uploading ? 'Uploading...' : 'Upload & Publish Menu'}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Upload History Table */}
      <section className="rounded-2xl border border-[#EFEFEF] bg-white shadow-[0_2px_10px_rgba(17,24,39,0.03)] overflow-hidden">
        <div className="border-b border-slate-200 px-6 py-4">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Menu Upload History ({activeRestaurant?.restaurantId})
          </h3>
        </div>

        {history.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No menu upload history for this restaurant yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-6 py-3">Version</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">File Name</th>
                  <th className="px-4 py-3">Size</th>
                  <th className="px-4 py-3">Storage Key</th>
                  <th className="px-4 py-3">Uploaded By</th>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-6 py-3 text-right">Preview</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3 font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      v{item.version}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {item.action === 'REPLACE'
                        ? `Replaced v${item.previousVersion ?? item.version - 1}`
                        : 'Initial Upload'}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-800">{item.fileName}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 tabular-nums">
                      {formatBytes(item.fileSize)}
                    </td>
                    <td className="px-4 py-3 max-w-[200px] truncate font-mono text-[11px] text-slate-500">
                      {item.s3ObjectKey}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{item.uploadedBy}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {formatTimestamp(item.uploadedAt)}
                    </td>
                    <td className="px-6 py-3 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewModalItem({
                            title: `${item.restaurantId} — v${item.version} (${item.fileName})`,
                            url: item.imageUrl,
                          })
                        }
                        className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmModal
        open={confirmReplaceOpen}
        title="Confirm Menu Replacement"
        description={`Replacing the active menu for ${activeRestaurant?.name} (${activeRestaurant?.restaurantId}) will archive v${currentMenu?.version} and immediately push v${(currentMenu?.version || 0) + 1} to all connected digital displays.`}
        confirmLabel="Replace Active Menu"
        busy={uploading}
        onConfirm={executeUpload}
        onCancel={() => setConfirmReplaceOpen(false)}
      />

      {previewModalItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h4 className="font-mono text-xs font-semibold text-slate-900">
                {previewModalItem.title}
              </h4>
              <button
                type="button"
                onClick={() => setPreviewModalItem(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close image preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 overflow-hidden rounded-lg bg-slate-950">
              <img
                src={previewModalItem.url}
                alt={previewModalItem.title}
                referrerPolicy="no-referrer"
                className="max-h-[70vh] w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
