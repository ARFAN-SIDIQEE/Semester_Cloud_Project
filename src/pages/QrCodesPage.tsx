import {
  Check,
  Copy,
  Download,
  ExternalLink,
  QrCode as QrCodeIcon,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { StatusText } from '../components/StatusText';
import { apiClient, extractApiErrorMessage } from '../services/apiClient';
import type { ApiSuccessEnvelope, Restaurant } from '../types/api';

type CardTheme = 'light' | 'dark';

export function QrCodesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [selectedId, setSelectedId] = useState<string>(searchParams.get('restaurantId') || '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [baseUrl, setBaseUrl] = useState<string>(() => window.location.origin);
  const [headline, setHeadline] = useState('Scan to view our menu');
  const [caption, setCaption] = useState('Always updated live via MenuCast');
  const [cardTheme, setCardTheme] = useState<CardTheme>('light');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrSvg, setQrSvg] = useState<string>('');
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadRestaurants = useCallback(async () => {
    setLoading(true);
    setError(null);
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
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to load restaurants for QR generation.'));
    } finally {
      setLoading(false);
    }
  }, [searchParams, selectedId]);

  useEffect(() => {
    loadRestaurants();
  }, [loadRestaurants]);

  const cleanBase = baseUrl.trim().replace(/\/+$/, '') || window.location.origin;
  const activeRestaurant = restaurants.find((r) => r.restaurantId === selectedId) || null;
  const targetUrl = activeRestaurant
    ? `${cleanBase}/display/${activeRestaurant.restaurantId}`
    : '';

  useEffect(() => {
    if (!targetUrl) {
      setQrDataUrl('');
      setQrSvg('');
      return;
    }

    let cancelled = false;
    const fg = cardTheme === 'dark' ? '#FFFFFF' : '#111827';
    const bg = cardTheme === 'dark' ? '#111827' : '#FFFFFF';

    Promise.all([
      QRCode.toDataURL(targetUrl, {
        width: 1024,
        margin: 2,
        color: { dark: fg, light: bg },
        errorCorrectionLevel: 'H',
      }),
      QRCode.toString(targetUrl, {
        type: 'svg',
        margin: 2,
        color: { dark: '#111827', light: '#FFFFFF' },
        errorCorrectionLevel: 'H',
      }),
    ])
      .then(([dataUrl, svgString]) => {
        if (cancelled) return;
        setQrDataUrl(dataUrl);
        setQrSvg(svgString);
      })
      .catch(() => {
        if (!cancelled) {
          setQrDataUrl('');
          setQrSvg('');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [targetUrl, cardTheme]);

  useEffect(() => {
    if (restaurants.length === 0) return;
    let cancelled = false;
    Promise.all(
      restaurants.map(async (r) => {
        const url = `${cleanBase}/display/${r.restaurantId}`;
        try {
          const dataUrl = await QRCode.toDataURL(url, {
            width: 240,
            margin: 1,
            color: { dark: '#111827', light: '#FFFFFF' },
          });
          return [r.restaurantId, dataUrl] as const;
        } catch {
          return [r.restaurantId, ''] as const;
        }
      }),
    ).then((entries) => {
      if (cancelled) return;
      const map: Record<string, string> = {};
      for (const [id, img] of entries) {
        if (img) map[id] = img;
      }
      setThumbs(map);
    });
    return () => {
      cancelled = true;
    };
  }, [restaurants, cleanBase]);

  const handleSelectRestaurant = (rid: string) => {
    setSelectedId(rid);
    setSearchParams({ restaurantId: rid });
  };

  const handleCopy = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // Clipboard blocked in restricted browser contexts
    }
  };

  const downloadPng = () => {
    if (!qrDataUrl || !activeRestaurant) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `menucast-qr-${activeRestaurant.restaurantId.toLowerCase()}.png`;
    link.click();
  };

  const downloadSvg = () => {
    if (!qrSvg || !activeRestaurant) return;
    const blob = new Blob([qrSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `menucast-qr-${activeRestaurant.restaurantId.toLowerCase()}.svg`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (loading) {
    return <div className="h-80 rounded-xl border border-[#E6E8EC] bg-white animate-pulse" />;
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-white p-8 text-center text-sm text-[#B91C1C]">
        {error}
      </div>
    );
  }

  if (restaurants.length === 0) {
    return (
      <div className="rounded-xl border border-[#E6E8EC] bg-white p-12 text-center">
        <QrCodeIcon className="mx-auto h-8 w-8 text-[#5F6B7A]" />
        <p className="mt-3 font-display text-base font-semibold text-[#111827]">
          No restaurants available for QR codes
        </p>
        <p className="mt-1 text-sm text-[#5F6B7A]">
          Register a restaurant first to generate printable digital menu QR codes.
        </p>
        <Link
          to="/admin/restaurants"
          className="mt-5 inline-flex h-10 items-center rounded-lg bg-[#D9531E] px-4 text-sm font-semibold text-white hover:bg-[#B84214]"
        >
          Add Restaurant
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Builder Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Controls */}
        <section className="lg:col-span-6 rounded-xl border border-[#E6E8EC] bg-white p-6 space-y-5">
          <div className="border-b border-[#E6E8EC] pb-4">
            <h2 className="font-display text-base font-bold text-[#111827]">
              QR Code Generator
            </h2>
            <p className="mt-0.5 text-xs text-[#5F6B7A]">
              Encodes each restaurant’s live MenuCast display URL for table tents and counters
            </p>
          </div>

          <div>
            <label htmlFor="qr-rest-select" className="block text-xs font-semibold text-[#111827]">
              Restaurant Location
            </label>
            <select
              id="qr-rest-select"
              value={selectedId}
              onChange={(e) => handleSelectRestaurant(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] bg-[#F5F6F8] px-3 text-sm font-medium text-[#111827] focus:border-[#D9531E] focus:bg-white focus:outline-none"
            >
              {restaurants.map((r) => (
                <option key={r.restaurantId} value={r.restaurantId}>
                  {r.restaurantId} — {r.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="qr-base-url" className="block text-xs font-semibold text-[#111827]">
              Public Domain / Base URL
            </label>
            <input
              id="qr-base-url"
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://yourdomain.com"
              className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 font-mono text-xs text-[#111827] focus:border-[#D9531E] focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-[#5F6B7A]">
              Target URL: <span className="font-mono text-[#111827]">{targetUrl}</span>
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="qr-headline" className="block text-xs font-semibold text-[#111827]">
                Card Headline
              </label>
              <input
                id="qr-headline"
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm text-[#111827] focus:border-[#D9531E] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="qr-caption" className="block text-xs font-semibold text-[#111827]">
                Footer Caption
              </label>
              <input
                id="qr-caption"
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#E6E8EC] px-3 text-sm text-[#111827] focus:border-[#D9531E] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-[#111827]">Card Style</span>
            <div className="mt-2 inline-flex items-center rounded-lg bg-[#F5F6F8] p-1 border border-[#E6E8EC]">
              <button
                type="button"
                onClick={() => setCardTheme('light')}
                className={`h-8 rounded-md px-4 text-xs font-semibold transition-colors ${
                  cardTheme === 'light'
                    ? 'bg-white text-[#111827] shadow-xs'
                    : 'text-[#5F6B7A] hover:text-[#111827]'
                }`}
              >
                Light Print
              </button>
              <button
                type="button"
                onClick={() => setCardTheme('dark')}
                className={`h-8 rounded-md px-4 text-xs font-semibold transition-colors ${
                  cardTheme === 'dark'
                    ? 'bg-white text-[#111827] shadow-xs'
                    : 'text-[#5F6B7A] hover:text-[#111827]'
                }`}
              >
                Dark Table Card
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 border-t border-[#E6E8EC] pt-4">
            <button
              type="button"
              onClick={downloadPng}
              disabled={!qrDataUrl}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9531E] px-4 text-xs font-semibold text-white hover:bg-[#B84214] transition-colors disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download PNG (1024px)</span>
            </button>
            <button
              type="button"
              onClick={downloadSvg}
              disabled={!qrSvg}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E6E8EC] bg-white px-4 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8] transition-colors disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-[#5F6B7A]" />
              <span>Download SVG</span>
            </button>
            <button
              type="button"
              onClick={() => activeRestaurant && handleCopy(activeRestaurant.restaurantId, targetUrl)}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E6E8EC] bg-white px-4 text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8] transition-colors"
            >
              {copiedId === activeRestaurant?.restaurantId ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#15803D]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-[#5F6B7A]" />
                  <span>Copy URL</span>
                </>
              )}
            </button>
          </div>
        </section>

        {/* Live Printable Table-Tent Preview */}
        <section className="lg:col-span-6 rounded-xl border border-[#E6E8EC] bg-[#F5F6F8] p-6 flex items-center justify-center">
          <div
            className={`w-full max-w-sm rounded-2xl border p-8 text-center shadow-sm transition-colors ${
              cardTheme === 'dark'
                ? 'border-[#1F2937] bg-[#111827] text-white'
                : 'border-[#E6E8EC] bg-white text-[#111827]'
            }`}
          >
            <p
              className={`font-mono text-xs font-semibold tracking-wide ${
                cardTheme === 'dark' ? 'text-white/60' : 'text-[#5F6B7A]'
              }`}
            >
              {activeRestaurant?.restaurantId}
            </p>
            <h3 className="mt-1 font-display text-xl font-bold tracking-tight">
              {activeRestaurant?.name}
            </h3>
            <p
              className={`mt-1 text-sm font-medium ${
                cardTheme === 'dark' ? 'text-[#FDBA74]' : 'text-[#D9531E]'
              }`}
            >
              {headline}
            </p>

            <div
              className={`mx-auto my-6 flex h-56 w-56 items-center justify-center rounded-xl border p-3 ${
                cardTheme === 'dark'
                  ? 'border-white/15 bg-[#111827]'
                  : 'border-[#E6E8EC] bg-white'
              }`}
            >
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR code for ${activeRestaurant?.name}`}
                  className="h-full w-full object-contain"
                />
              ) : (
                <QrCodeIcon className="h-12 w-12 opacity-30" />
              )}
            </div>

            <p
              className={`text-xs ${
                cardTheme === 'dark' ? 'text-white/70' : 'text-[#5F6B7A]'
              }`}
            >
              {caption}
            </p>

            {activeRestaurant && (
              <div className="mt-4 pt-4 border-t border-current/10 flex items-center justify-center gap-2 text-[11px] font-mono opacity-75">
                <span className="truncate">/display/{activeRestaurant.restaurantId}</span>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* All Locations Quick QR Grid */}
      <section className="rounded-xl border border-[#E6E8EC] bg-white overflow-hidden">
        <div className="border-b border-[#E6E8EC] px-6 py-4">
          <h2 className="font-display text-base font-bold text-[#111827]">
            All Location QR Codes
          </h2>
          <p className="text-xs text-[#5F6B7A]">
            Select any restaurant to customize or export high-resolution print assets
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 p-6 sm:grid-cols-2 lg:grid-cols-4">
          {restaurants.map((r) => {
            const url = `${cleanBase}/display/${r.restaurantId}`;
            const isSelected = r.restaurantId === selectedId;
            return (
              <div
                key={r.restaurantId}
                className={`rounded-xl border p-4 flex flex-col justify-between transition-colors ${
                  isSelected
                    ? 'border-[#D9531E] bg-[#FFF2EC]/30'
                    : 'border-[#E6E8EC] bg-white hover:border-[#111827]/30'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-[11px] font-semibold text-[#5F6B7A]">
                      {r.restaurantId}
                    </p>
                    <p className="truncate font-display text-sm font-bold text-[#111827]">
                      {r.name}
                    </p>
                  </div>
                  <StatusText
                    status={r.subscriptionStatus}
                    activeLabel="Live"
                    inactiveLabel="Paused"
                  />
                </div>

                <div className="my-4 flex justify-center">
                  <div className="h-28 w-28 rounded-lg border border-[#E6E8EC] bg-white p-1.5">
                    {thumbs[r.restaurantId] ? (
                      <img
                        src={thumbs[r.restaurantId]}
                        alt={`QR for ${r.name}`}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <div className="h-full w-full animate-pulse rounded bg-[#F5F6F8]" />
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectRestaurant(r.restaurantId)}
                    className="h-9 flex-1 rounded-lg border border-[#E6E8EC] bg-white text-xs font-semibold text-[#111827] hover:bg-[#F5F6F8]"
                  >
                    Customize
                  </button>
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E6E8EC] bg-white text-[#5F6B7A] hover:bg-[#F5F6F8] hover:text-[#111827]"
                    title="Open display URL"
                    aria-label={`Open display URL for ${r.name}`}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
