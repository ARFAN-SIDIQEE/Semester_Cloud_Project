import {
  ExternalLink,
  FileImage,
  QrCode,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ConfirmModal } from '../components/ConfirmModal';
import { MENU_HERO_FLATLAY_IMAGE } from '../components/foodAssets';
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
  const [dragActive, setDragActive] = useState(false);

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
  const [bannerFailed, setBannerFailed] = useState(false);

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

  const acceptFile = (file?: File) => {
    setUploadSuccess(null);
    setUploadError(null);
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

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    acceptFile(e.target.files?.[0]);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (!isSubscriptionActive || uploading) return;
    acceptFile(e.dataTransfer.files?.[0]);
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
          `Menu replaced for ${activeRestaurant.restaurantId}. Connected displays will update automatically.`,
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
        setUploadSuccess(`Menu v1 published and live for ${activeRestaurant.restaurantId}.`);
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
    return <div className="h-64 rounded-xl border border-[#E6E8EC] bg-white animate-pulse" />;
  }

  if (restaurants.length === 0) {
    return (
      <div className="rounded-xl border border-[#E6E8EC] bg-white p-12 text-center">
        <FileImage className="mx-auto h-8 w-8 text-[#5F6B7A]" />
        <p className="mt-3 font-display text-base font-semibold text-[#111827]">
          No restaurants registered yet
        </p>
        <p className="mt-1 text-sm text-[#5F6B7A]">
          Add a restaurant first to upload and manage versioned digital menu boards.
        </p>
        <Link
          to="/admin/restaurants"
          className="mt-5 inline-flex h-10 items-center rounded-lg bg-[#D9531E] px-4 text-sm font-semibold text-white hover:bg-[#B84214]"
        >
          Go to Restaurants
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Editorial Studio Header */}
      <div className="relative overflow-hidden rounded-xl border border-[#E6E8EC] bg-[#111827]">
        {!bannerFailed && (
          <img
            src={MENU_HERO_FLATLAY_IMAGE}
            alt="Editorial artisanal restaurant spread"
            referrerPolicy="no-referrer"
            onError={() => setBannerFailed(true)}
            className="absolute inset-0 h-full w-full object-cover opacity-45"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#111827]/95 via-[#111827]/80 to-[#111827]/45"
        />
        <div className="relative z-10 flex flex-col gap-4 p-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <h2 className="font-display text-xl font-bold text-white">
              Cloud Menu Board Studio
            </h2>
            <p className="mt-1 text-sm text-white/80">
              Publish high-resolution PNG or JPEG menu boards directly to AWS S3 with instant
              version history and automatic display syncing.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {activeRestaurant && (
              <Link
                to={`/admin/qr-codes?restaurantId=${encodeURIComponent(activeRestaurant.restaurantId)}`}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-white/15 backdrop-blur px-4 text-xs font-semibold text-white border border-white/25 hover:bg-white/25 transition-colors whitespace-nowrap"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>QR Code</span>
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Restaurant Selector Toolbar */}
      <div className="flex flex-col gap-4 rounded-xl border border-[#E6E8EC] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="menu-restaurant-select" className="text-xs font-semibold text-[#111827]">
            Location
          </label>
          <select
            id="menu-restaurant-select"
            value={selectedId}
            onChange={(e) => handleSelectRestaurant(e.target.value)}
            className="h-10 rounded-lg border border-[#E6E8EC] bg-[#F5F6F8] px-3 text-sm font-medium text-[#111827] focus:border-[#D9531E] focus:bg-white focus:outline-none"
          >
            {restaurants.map((r) => (
              <option key={r.restaurantId} value={r.restaurantId}>
                {r.restaurantId} — {r.name}
              </option>
            ))}
          </select>

          {activeRestaurant && (
            <div className="flex items-center gap-2 text-xs text-[#5F6B7A]">
              <span aria-hidden="true">·</span>
              <StatusText
                status={activeRestaurant.subscriptionStatus}
                activeLabel="Subscribed"
                inactiveLabel="Paused"
              />
            </div>
          )}
        </div>

        {activeRestaurant && (
          <a
            href={`/display/${activeRestaurant.restaurantId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E6E8EC] bg-white px-4 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8] transition-colors whitespace-nowrap shrink-0"
          >
            <ExternalLink className="h-3.5 w-3.5 text-[#5F6B7A]" />
            <span>Open /display/{activeRestaurant.restaurantId}</span>
          </a>
        )}
      </div>

      {!isSubscriptionActive && activeRestaurant && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900 flex flex-wrap items-center justify-between gap-3"
        >
          <span>
            Subscription for <strong>{activeRestaurant.name}</strong> is paused. Activate it before
            uploading or replacing menus.
          </span>
          <Link
            to="/admin/subscriptions"
            className="inline-flex h-9 items-center rounded-lg bg-amber-900 px-3.5 text-xs font-semibold text-white hover:bg-amber-800 whitespace-nowrap"
          >
            Manage Subscriptions
          </Link>
        </div>
      )}

      {/* Split Panel: Current Menu + Upload/Replace Dropzone */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-6 rounded-xl border border-[#E6E8EC] bg-white p-6">
          <div className="flex items-center justify-between border-b border-[#E6E8EC] pb-4">
            <div>
              <h3 className="font-display text-base font-bold text-[#111827]">
                Active Display Board
              </h3>
              <p className="text-xs text-[#5F6B7A]">
                Currently served to /display/{activeRestaurant?.restaurantId}
              </p>
            </div>
            {currentMenu && (
              <span className="font-mono text-xs font-semibold text-[#111827] tabular-nums">
                v{currentMenu.version}
              </span>
            )}
          </div>

          {loadingMenu ? (
            <div className="mt-5 h-64 rounded-lg bg-[#F5F6F8] animate-pulse" />
          ) : currentMenu ? (
            <div className="mt-5 space-y-4">
              <div className="overflow-hidden rounded-lg border border-[#E6E8EC] bg-[#111827]">
                <img
                  src={currentMenu.imageUrl}
                  alt={`Active menu v${currentMenu.version} for ${activeRestaurant?.name}`}
                  referrerPolicy="no-referrer"
                  className="h-64 w-full object-contain"
                />
              </div>

              <dl className="grid grid-cols-2 gap-4 text-xs pt-2">
                <div>
                  <dt className="text-[#5F6B7A]">File Name</dt>
                  <dd className="mt-0.5 truncate font-semibold text-[#111827]">
                    {currentMenu.fileName}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#5F6B7A]">Status</dt>
                  <dd className="mt-0.5 flex items-center gap-2">
                    <span className="font-mono font-semibold text-[#111827] tabular-nums">
                      v{currentMenu.version}
                    </span>
                    <span aria-hidden="true" className="text-[#CBD5E1]">
                      ·
                    </span>
                    <StatusText status={currentMenu.status} />
                  </dd>
                </div>
                <div>
                  <dt className="text-[#5F6B7A]">Published</dt>
                  <dd className="mt-0.5 font-mono text-[#111827] tabular-nums">
                    {formatTimestamp(currentMenu.uploadedAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#5F6B7A]">Size & Provider</dt>
                  <dd className="mt-0.5 font-mono text-[#111827] tabular-nums">
                    {formatBytes(currentMenu.fileSize)} · {currentMenu.storageProvider}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[#5F6B7A]">Storage Key</dt>
                  <dd className="mt-0.5 truncate font-mono text-[11px] text-[#5F6B7A]">
                    {currentMenu.s3ObjectKey}
                  </dd>
                </div>
              </dl>
            </div>
          ) : (
            <div className="mt-5 flex h-64 flex-col items-center justify-center rounded-lg border border-dashed border-[#E6E8EC] bg-[#F5F6F8]/70 p-6 text-center">
              <FileImage className="h-8 w-8 text-[#5F6B7A]" />
              <p className="mt-2 text-sm font-semibold text-[#111827]">No active menu board yet</p>
              <p className="mt-1 text-xs text-[#5F6B7A]">
                Drop or select a PNG, JPG, or JPEG menu image to publish v1.
              </p>
            </div>
          )}
        </section>

        <section className="lg:col-span-6 rounded-xl border border-[#E6E8EC] bg-white p-6">
          <div className="border-b border-[#E6E8EC] pb-4">
            <h3 className="font-display text-base font-bold text-[#111827]">
              {currentMenu ? 'Replace Menu Board' : 'Upload Menu Board'}
            </h3>
            <p className="text-xs text-[#5F6B7A]">
              Drag and drop PNG, JPG, or JPEG up to 10 MB · Verified server-side
            </p>
          </div>

          <form onSubmit={handleUploadClick} className="mt-5 space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (isSubscriptionActive && !uploading) setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              className={`rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
                dragActive
                  ? 'border-[#D9531E] bg-[#FFF2EC]'
                  : 'border-[#E6E8EC] bg-[#F5F6F8]/70'
              }`}
            >
              <input
                ref={fileInputRef}
                id="menu-file-input"
                type="file"
                accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                onChange={handleFileChange}
                disabled={!isSubscriptionActive || uploading}
                className="sr-only"
              />
              <Upload className="mx-auto h-6 w-6 text-[#5F6B7A]" />
              <p className="mt-2 text-sm font-medium text-[#111827]">
                {selectedFile ? selectedFile.name : 'Drop your menu board image here'}
              </p>
              <p className="mt-0.5 text-xs text-[#5F6B7A] tabular-nums">
                {selectedFile
                  ? `${formatBytes(selectedFile.size)} ready to upload`
                  : 'PNG, JPG, or JPEG · Maximum 10 MB'}
              </p>
              <label
                htmlFor="menu-file-input"
                className={`mt-4 inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-[#E6E8EC] bg-white px-4 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8] transition-colors ${
                  !isSubscriptionActive ? 'pointer-events-none opacity-50' : ''
                }`}
              >
                <span>{selectedFile ? 'Choose Different File' : 'Browse Files'}</span>
              </label>
            </div>

            {fileError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#B91C1C]">
                {fileError}
              </div>
            )}

            {previewUrl && (
              <div>
                <p className="mb-1.5 text-xs font-semibold text-[#111827]">Upload Preview</p>
                <div className="overflow-hidden rounded-lg border border-[#E6E8EC] bg-[#111827]">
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
                <div className="flex items-center justify-between text-xs text-[#5F6B7A]">
                  <span>Uploading to cloud storage...</span>
                  <span className="font-mono tabular-nums">{uploadProgress}%</span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#F5F6F8]">
                  <div
                    className="h-full bg-[#D9531E] transition-all duration-150"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            {uploadError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#B91C1C]">
                {uploadError}
              </div>
            )}

            {uploadSuccess && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-[#15803D]">
                {uploadSuccess}
              </div>
            )}

            <div className="flex items-center justify-end pt-2">
              <button
                type="submit"
                disabled={!selectedFile || !isSubscriptionActive || uploading || Boolean(fileError)}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9531E] px-5 text-sm font-semibold text-white hover:bg-[#B84214] transition-colors disabled:opacity-50"
              >
                {currentMenu ? (
                  <>
                    <RefreshCw className="h-4 w-4" />
                    <span>{uploading ? 'Replacing...' : `Replace Menu (v${currentMenu.version + 1})`}</span>
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    <span>{uploading ? 'Uploading...' : 'Upload & Publish'}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Upload History Table */}
      <section className="rounded-xl border border-[#E6E8EC] bg-white overflow-hidden">
        <div className="border-b border-[#E6E8EC] px-6 py-4">
          <h3 className="font-display text-base font-bold text-[#111827]">
            Version History ({activeRestaurant?.restaurantId})
          </h3>
        </div>

        {history.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#5F6B7A]">
            No menu board uploads recorded for this location yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E6E8EC] bg-[#F5F6F8]/70 text-xs font-medium text-[#5F6B7A]">
                  <th className="px-6 py-3">Version</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">File Name</th>
                  <th className="px-4 py-3 text-right">Size</th>
                  <th className="px-4 py-3">Uploaded By</th>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-6 py-3 text-right">Preview</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E8EC]">
                {history.map((item) => (
                  <tr key={item.id} className="hover:bg-[#F5F6F8]/70 transition-colors">
                    <td className="px-6 py-3 font-mono text-xs font-semibold text-[#111827] tabular-nums">
                      v{item.version}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#5F6B7A]">
                      {item.action === 'REPLACE'
                        ? `Replaced v${item.previousVersion ?? item.version - 1}`
                        : 'Initial Upload'}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-[#111827]">{item.fileName}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-[#5F6B7A] tabular-nums">
                      {formatBytes(item.fileSize)}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#5F6B7A]">{item.uploadedBy}</td>
                    <td className="px-4 py-3 font-mono text-xs text-[#5F6B7A] tabular-nums whitespace-nowrap">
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
                        className="h-8 rounded-lg border border-[#E6E8EC] px-3 text-xs font-medium text-[#111827] hover:bg-[#F5F6F8]"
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
        description={`Replacing the active menu for ${activeRestaurant?.name} (${activeRestaurant?.restaurantId}) archives v${currentMenu?.version} and immediately pushes v${(currentMenu?.version || 0) + 1} to connected digital displays.`}
        confirmLabel="Replace Menu"
        busy={uploading}
        onConfirm={executeUpload}
        onCancel={() => setConfirmReplaceOpen(false)}
      />

      {previewModalItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/65 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl rounded-xl border border-[#E6E8EC] bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E6E8EC] pb-3">
              <h4 className="font-mono text-xs font-semibold text-[#111827]">
                {previewModalItem.title}
              </h4>
              <button
                type="button"
                onClick={() => setPreviewModalItem(null)}
                className="rounded-lg p-1.5 text-[#5F6B7A] hover:bg-[#F5F6F8] hover:text-[#111827]"
                aria-label="Close image preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 overflow-hidden rounded-lg bg-[#111827]">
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
