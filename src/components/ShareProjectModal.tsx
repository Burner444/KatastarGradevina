import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Mail,
  MessageCircle,
  QrCode,
  Share2,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import type { BuildingConfig, InspectionSettings, ZadarZoneId } from '../types/building';
import {
  buildShareProjectLink,
  getDefaultShareBaseUrl,
  isLocalOrigin,
  savePublicBaseUrl,
  type GeneratedShareLink,
} from '../utils/shareLink';

interface ShareProjectModalProps {
  config: BuildingConfig;
  zadarZone: ZadarZoneId;
  includePermits: boolean;
  priceOverrides: Record<string, number>;
  inspection: InspectionSettings;
  onClose: () => void;
}

export const ShareProjectModal: React.FC<ShareProjectModalProps> = ({
  config,
  zadarZone,
  includePermits,
  priceOverrides,
  inspection,
  onClose,
}) => {
  const runningLocally = useMemo(() => isLocalOrigin(window.location.origin), []);
  const [baseUrl, setBaseUrl] = useState<string>(() => getDefaultShareBaseUrl());
  const [presentationMode, setPresentationMode] = useState<boolean>(true);
  const [includeViewState, setIncludeViewState] = useState<boolean>(true);
  const [includePricing, setIncludePricing] = useState<boolean>(true);
  const [senderNote, setSenderNote] = useState<string>('');

  const [generated, setGenerated] = useState<GeneratedShareLink | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [nativeShared, setNativeShared] = useState(false);

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const overridesCount = Object.keys(priceOverrides).length;

  // Persist custom public base URL when working locally
  useEffect(() => {
    if (runningLocally && /^https?:\/\//i.test(baseUrl.trim()) && !isLocalOrigin(baseUrl)) {
      savePublicBaseUrl(baseUrl);
    }
  }, [baseUrl, runningLocally]);

  // Regenerate compressed share link + high-contrast QR code whenever options change
  useEffect(() => {
    let cancelled = false;
    const generate = async () => {
      const link = await buildShareProjectLink(config, {
        baseUrl: baseUrl || window.location.origin,
        zadarZone,
        includePermits,
        priceOverrides,
        includePricing,
        includeViewState,
        inspection,
        presentationMode,
        senderNote,
      });
      if (cancelled) return;
      setGenerated(link);

      try {
        const dataUrl = await QRCode.toDataURL(link.url, {
          errorCorrectionLevel: link.hashLength > 1500 ? 'L' : 'M',
          margin: 2,
          width: 320,
          color: {
            dark: '#141413',
            light: '#FCFBF8',
          },
        });
        if (!cancelled) {
          setQrDataUrl(dataUrl);
          setQrError(null);
        }
      } catch {
        if (!cancelled) {
          setQrDataUrl(null);
          setQrError('Projekt je prevelik za QR kod — koristite gumb „Kopiraj link” ili WhatsApp.');
        }
      }
    };
    void generate();
    return () => {
      cancelled = true;
    };
  }, [
    config,
    baseUrl,
    zadarZone,
    includePermits,
    priceOverrides,
    includePricing,
    includeViewState,
    inspection,
    presentationMode,
    senderNote,
  ]);

  const handleCopy = async () => {
    if (!generated) return;
    try {
      await navigator.clipboard.writeText(generated.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // Fallback copy via textarea
      const ta = document.createElement('textarea');
      ta.value = generated.url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    }
  };

  const handleNativeShare = async () => {
    if (!generated || !canNativeShare) return;
    try {
      await navigator.share({
        title: `${config.projectName} — STRUKTURA 3D`,
        text: senderNote.trim()
          ? `${senderNote.trim()} — Otvori interaktivni 3D model:`
          : `Interaktivni 3D model projekta "${config.projectName}" (${config.widthM.toFixed(1)}×${config.lengthM.toFixed(1)} m, ${config.floors} etaž.):`,
        url: generated.url,
      });
      setNativeShared(true);
      window.setTimeout(() => setNativeShared(false), 2500);
    } catch {
      // User dismissed share sheet
    }
  };

  const handleWhatsApp = () => {
    if (!generated) return;
    const loc = config.siteLocation ? ` (${config.siteLocation.name}, k.č. ${config.siteLocation.parcelNumber})` : '';
    const intro = senderNote.trim()
      ? `${senderNote.trim()}\n`
      : `STRUKTURA 3D — ${config.projectName}${loc}\n`;
    const msg = `${intro}Pogledajte interaktivni 3D model uživo na mobitelu ili računalu:\n${generated.url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const handleEmail = () => {
    if (!generated) return;
    const subject = `STRUKTURA 3D — ${config.projectName}`;
    const body = `${senderNote.trim() ? `${senderNote.trim()}\n\n` : ''}Otvorite interaktivni 3D projekt "${config.projectName}" izravno u pregledniku bez instalacije:\n\n${generated.url}\n`;
    window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const handleDownloadQrPng = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    const slug = config.projectName
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '');
    a.download = `struktura3d-qr-${slug || 'projekt'}.png`;
    a.click();
  };

  const effectiveIsLocal = isLocalOrigin(baseUrl || window.location.origin);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#141413]/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[780px] max-h-[92vh] bg-[#FCFBF8] border border-[#141413]/15 rounded-[6px] shadow-2xl flex flex-col overflow-hidden text-[#141413]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* HEADER */}
        <div className="px-6 py-4 border-b border-[#141413]/10 flex items-center justify-between gap-3 bg-[#F6F5F1]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-[4px] bg-[#141413] text-[#F6F5F1] flex items-center justify-center shrink-0">
              <Share2 className="w-4 h-4 text-[#D9825B]" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#87857E]">
                Javni link · Mobitel na terenu · Prezentacija kupcu
              </div>
              <h2 className="text-base font-semibold tracking-[-0.02em] truncate">
                Podijeli projekt — {config.projectName}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[4px] text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/8 cursor-pointer transition"
            title="Zatvori (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 md:grid-cols-[1fr_240px] gap-6">
          {/* LEFT: LINK, OPTIONS & ACTIONS */}
          <div className="space-y-5 min-w-0">
            {/* LIVE HTTPS STATUS BANNER */}
            <div
              className={`px-3.5 py-2.5 rounded-[4px] border text-[11.5px] flex items-start gap-2.5 ${
                effectiveIsLocal
                  ? 'bg-[#FEF7EE] border-[#9A5807]/25 text-[#7C4706]'
                  : 'bg-[#EEF7F1] border-[#1B6B40]/25 text-[#1B6B40]'
              }`}
            >
              <Globe className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                {effectiveIsLocal ? (
                  <>
                    <div className="font-semibold">
                      Lokalni način rada ({window.location.host})
                    </div>
                    <p className="text-[11px] leading-relaxed text-[#7C4706]/90">
                      Link trenutno pokazuje na lokalno računalo. Nakon objave na{' '}
                      <strong>Cloudflare Pages</strong> (ili Firebase / Vercel), ovdje unesi svoju
                      javnu HTTPS domenu (ili otvori aplikaciju s javnog URL-a) da link radi kupcima i
                      na mobitelu na terenu u Zadru.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="font-semibold">
                      Aktivan javni HTTPS link — radi bez instalacije na mobitelu i računalu
                    </div>
                    <p className="text-[11px] leading-relaxed text-[#1B6B40]/90">
                      Cijeli projekt (3D geometrija, materijali, katastarska čestica, solarni ROI i
                      cjenik) komprimiran je izravno u link — bez registracije i baze podataka.
                    </p>
                  </>
                )}
              </div>
            </div>

            {/* OPTIONAL PUBLIC DOMAIN OVERRIDE WHEN RUNNING LOCALLY */}
            {runningLocally && (
              <div className="space-y-1.5">
                <label className="text-[10px] font-mono uppercase tracking-[0.09em] text-[#87857E] block">
                  Javna HTTPS domena (Cloudflare Workers)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="url"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    placeholder="https://katastargradevina.antic-mate.workers.dev"
                    className="flex-1 px-3 py-1.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 text-xs font-mono text-[#141413] focus:outline-none focus:border-[#B8502A]"
                  />
                  {baseUrl !== window.location.origin && (
                    <button
                      type="button"
                      onClick={() => setBaseUrl(window.location.origin)}
                      className="px-2.5 py-1.5 rounded-[4px] border border-[#141413]/15 text-[11px] text-[#53524D] hover:text-[#141413] cursor-pointer"
                    >
                      Localhost
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* SHARE OPTIONS */}
            <div className="space-y-2.5 pt-1">
              <div className="text-[10px] font-mono uppercase tracking-[0.09em] text-[#87857E]">
                Postavke dijeljenog prikaza
              </div>

              <label className="flex items-start justify-between gap-3 p-2.5 rounded-[4px] border border-[#141413]/10 bg-[#F6F5F1]/60 cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-[#141413] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#B8502A]" />
                    Prezentacijski mod za kupca / investitora
                  </div>
                  <div className="text-[11px] text-[#53524D] mt-0.5">
                    Otvara čisti full-screen 3D model bez lijevog izbornika materijala (kupac može
                    rotirati, ući u 3D šetnju i provjeriti pogled na more).
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={presentationMode}
                  onChange={(e) => setPresentationMode(e.target.checked)}
                  className="accent-[#B8502A] mt-1 shrink-0"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-[4px] border border-[#141413]/10 text-[11.5px] cursor-pointer">
                  <span>Trenutno svjetlo (dan/noć LED)</span>
                  <input
                    type="checkbox"
                    checked={includeViewState}
                    onChange={(e) => setIncludeViewState(e.target.checked)}
                    className="accent-[#B8502A]"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-[4px] border border-[#141413]/10 text-[11.5px] cursor-pointer">
                  <span>
                    Zadar cjenik{overridesCount > 0 ? ` (+${overridesCount})` : ''}
                  </span>
                  <input
                    type="checkbox"
                    checked={includePricing}
                    onChange={(e) => setIncludePricing(e.target.checked)}
                    className="accent-[#B8502A]"
                  />
                </label>
              </div>

              <div className="space-y-1">
                <label className="text-[10.5px] text-[#53524D] block">
                  Kratka poruka / potpis na vrhu ekrana (opcionalno)
                </label>
                <input
                  type="text"
                  value={senderNote}
                  maxLength={140}
                  onChange={(e) => setSenderNote(e.target.value)}
                  placeholder="npr. Idejni prijedlog — Diklo k.č. 412/3 · kontakt +385 91 ..."
                  className="w-full px-3 py-1.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 text-xs text-[#141413] focus:outline-none focus:border-[#B8502A]"
                />
              </div>
            </div>

            {/* GENERATED URL BOX + 1-CLICK COPY */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.09em] text-[#87857E]">
                <span>Generirani javni link</span>
                {generated && (
                  <span>
                    {generated.hashLength} znakova ·{' '}
                    {generated.compressed ? 'Deflate kompresija' : 'Base64'}
                  </span>
                )}
              </div>

              <div className="flex items-stretch gap-2">
                <input
                  type="text"
                  readOnly
                  value={generated?.url ?? 'Generiram link...'}
                  onFocus={(e) => e.target.select()}
                  className="flex-1 min-w-0 px-3 py-2 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/15 text-[11px] font-mono text-[#2A2927]"
                />
                <button
                  type="button"
                  onClick={handleCopy}
                  disabled={!generated}
                  className={`px-3.5 py-2 rounded-[4px] text-xs font-medium flex items-center gap-1.5 cursor-pointer transition shrink-0 ${
                    copied
                      ? 'bg-[#1B6B40] text-white'
                      : 'bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1]'
                  }`}
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Kopirano!' : 'Kopiraj link'}</span>
                </button>
              </div>

              {/* QUICK SEND BUTTONS */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleWhatsApp}
                  disabled={!generated}
                  className="px-3 py-1.5 rounded-[4px] border border-[#141413]/15 hover:border-[#1B6B40] hover:text-[#1B6B40] text-xs font-medium flex items-center gap-1.5 cursor-pointer transition"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp
                </button>
                <button
                  type="button"
                  onClick={handleEmail}
                  disabled={!generated}
                  className="px-3 py-1.5 rounded-[4px] border border-[#141413]/15 hover:border-[#141413] text-xs font-medium flex items-center gap-1.5 cursor-pointer transition"
                >
                  <Mail className="w-3.5 h-3.5" />
                  E-mail
                </button>
                {canNativeShare && (
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    disabled={!generated}
                    className="px-3 py-1.5 rounded-[4px] border border-[#141413]/15 hover:border-[#B8502A] hover:text-[#B8502A] text-xs font-medium flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    {nativeShared ? 'Poslano!' : 'Podijeli (Mobitel)'}
                  </button>
                )}
                {generated && (
                  <a
                    href={generated.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-[4px] border border-[#141413]/15 hover:border-[#141413] text-xs font-medium flex items-center gap-1.5 cursor-pointer transition ml-auto"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Testiraj link
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT: OFFLINE QR CODE CARD */}
          <div className="flex flex-col items-center justify-between p-4 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/12 text-center space-y-3">
            <div className="w-full flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.09em] text-[#87857E]">
              <span className="flex items-center gap-1">
                <QrCode className="w-3.5 h-3.5 text-[#B8502A]" />
                QR za mobitel
              </span>
              <span>ISO 18004</span>
            </div>

            <div className="w-[196px] h-[196px] rounded-[4px] bg-[#FCFBF8] border border-[#141413]/12 flex items-center justify-center p-2">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="QR kod dijeljenog projekta"
                  className="w-full h-full object-contain"
                />
              ) : qrError ? (
                <p className="text-[11px] text-[#9A5807] leading-snug px-2">{qrError}</p>
              ) : (
                <span className="text-[11px] text-[#87857E]">Generiram QR...</span>
              )}
            </div>

            <div className="text-[11px] text-[#53524D] leading-snug">
              Skeniraj kamerom mobitela na parceli u Zadru ili ubaci QR kod u prodajni prospekt.
            </div>

            <button
              type="button"
              onClick={handleDownloadQrPng}
              disabled={!qrDataUrl}
              className="w-full py-2 px-3 rounded-[4px] border border-[#141413]/20 hover:bg-[#141413] hover:text-[#F6F5F1] disabled:opacity-40 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Download className="w-3.5 h-3.5" />
              Preuzmi QR PNG
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
