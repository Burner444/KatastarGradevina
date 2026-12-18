import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Cloud,
  CloudOff,
  Copy,
  Eye,
  FolderOpen,
  Globe,
  HardDrive,
  Link2,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { evaluateVariant } from '../engine/compare';
import type { BomReport, BuildingConfig, InspectionSettings, ZadarZoneId } from '../types/building';
import {
  buildShortPublicUrl,
  clearCloudAccount,
  deleteCloudProject,
  deriveOwnerHash,
  fetchCloudProjectBySlug,
  listCloudProjects,
  loadCloudAccount,
  saveCloudAccount,
  saveCloudProject,
  slugifyProjectTitle,
  type CloudAccount,
  type CloudProjectFull,
  type CloudProjectSummary,
} from '../utils/cloudProjects';
import {
  parseImportedProjectJson,
  type SavedProject,
} from '../utils/projectStorage';

interface ProjectsModalProps {
  currentConfig: BuildingConfig;
  activeSavedId: string | null;
  savedProjects: SavedProject[];
  zadarZone: ZadarZoneId;
  includePermits: boolean;
  priceOverrides: Record<string, number>;
  inspection: InspectionSettings;
  bom: BomReport;
  onSaveProject: (name: string, overwriteId?: string) => void;
  onLoadProject: (project: SavedProject) => void;
  onLoadCloudProject: (project: CloudProjectFull) => void;
  onImportProject: (name: string, config: BuildingConfig) => void;
  onDeleteProject: (id: string) => void;
  onDuplicateProject: (id: string) => void;
  onCompareWithProject: (project: SavedProject) => void;
  onClose: () => void;
}

export const ProjectsModal: React.FC<ProjectsModalProps> = ({
  currentConfig,
  activeSavedId,
  savedProjects,
  zadarZone,
  includePermits,
  priceOverrides,
  inspection,
  bom,
  onSaveProject,
  onLoadProject,
  onLoadCloudProject,
  onImportProject,
  onDeleteProject,
  onDuplicateProject,
  onCompareWithProject,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'cloud' | 'local'>('cloud');
  const [projectName, setProjectName] = useState(currentConfig.projectName);
  const [importError, setImportError] = useState<string | null>(null);
  const [justSavedMsg, setJustSavedMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Cloud state
  const [account, setAccount] = useState<CloudAccount | null>(() => loadCloudAccount());
  const [loginLabel, setLoginLabel] = useState('');
  const [loginPin, setLoginPin] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  const [cloudProjects, setCloudProjects] = useState<CloudProjectSummary[]>([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudSlug, setCloudSlug] = useState(() => slugifyProjectTitle(currentConfig.projectName));
  const [slugTouched, setSlugTouched] = useState(false);
  const [cloudIsPublic, setCloudIsPublic] = useState(true);
  const [cloudSaving, setCloudSaving] = useState(false);
  const [cloudSuccessUrl, setCloudSuccessUrl] = useState<string | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [loadingSlug, setLoadingSlug] = useState<string | null>(null);

  const evaluatedList = useMemo(
    () =>
      savedProjects.map((sp) => ({
        project: sp,
        evalData: evaluateVariant(sp.name, sp.config),
      })),
    [savedProjects],
  );

  const refreshCloudProjects = useCallback(async (ownerHash: string) => {
    setCloudLoading(true);
    setCloudError(null);
    try {
      const list = await listCloudProjects(ownerHash);
      setCloudProjects(list);
    } catch (err) {
      setCloudError(
        err instanceof Error
          ? err.message
          : 'Cloudflare D1 API nije dostupan (lokalni dev server ili offline).',
      );
    } finally {
      setCloudLoading(false);
    }
  }, []);

  useEffect(() => {
    if (account?.ownerHash) {
      void refreshCloudProjects(account.ownerHash);
    } else {
      setCloudProjects([]);
    }
  }, [account?.ownerHash, refreshCloudProjects]);

  const handleProjectNameChange = (val: string) => {
    setProjectName(val);
    if (!slugTouched) {
      setCloudSlug(slugifyProjectTitle(val));
    }
  };

  const handleConnectCloud = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    const label = loginLabel.trim();
    const pin = loginPin.trim();
    if (label.length < 2) {
      setLoginError('Unesi svoje ime ili e-mail adresu (min. 2 znaka).');
      return;
    }
    if (pin.length < 4) {
      setLoginError('Tajni sync kod / PIN mora imati najmanje 4 znaka.');
      return;
    }
    setConnecting(true);
    try {
      const ownerHash = await deriveOwnerHash(label, pin);
      const nextAccount: CloudAccount = {
        label,
        ownerHash,
        connectedAt: Date.now(),
      };
      saveCloudAccount(nextAccount);
      setAccount(nextAccount);
      setLoginPin('');
    } catch {
      setLoginError('Greška pri povezivanju Cloud računa.');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnectCloud = () => {
    clearCloudAccount();
    setAccount(null);
    setCloudProjects([]);
    setCloudSuccessUrl(null);
    setCloudError(null);
  };

  const handleSaveToCloud = async () => {
    if (!account) return;
    setCloudSaving(true);
    setCloudError(null);
    setCloudSuccessUrl(null);
    try {
      const cleanTitle = projectName.trim() || currentConfig.projectName;
      const cleanSlug = slugifyProjectTitle(cloudSlug || cleanTitle);
      const locationLabel = currentConfig.siteLocation
        ? `${currentConfig.siteLocation.name}${currentConfig.siteLocation.parcelNumber ? ` · k.č. ${currentConfig.siteLocation.parcelNumber}` : ''}`
        : 'Zadar';
      const result = await saveCloudProject({
        ownerHash: account.ownerHash,
        ownerLabel: account.label,
        slug: cleanSlug,
        title: cleanTitle,
        locationLabel,
        buildingType: currentConfig.buildingType,
        grossAreaM2: Math.round(bom.grossAreaM2),
        totalEur: Math.round(bom.grandTotalEur),
        isPublic: cloudIsPublic,
        presentationMode: true,
        senderNote: '',
        payload: {
          v: 1,
          config: structuredClone({ ...currentConfig, projectName: cleanTitle }),
          zadarZone,
          includePermits,
          priceOverrides,
          inspection: {
            viewMode: inspection.viewMode,
            sunHour: inspection.sunHour,
            sunSeason: inspection.sunSeason,
            nightMode: inspection.nightMode,
            showTerrain: inspection.showTerrain,
            showEnvironment: inspection.showEnvironment,
          },
          presentationMode: true,
        },
      });
      setCloudSlug(result.slug);
      setCloudSuccessUrl(buildShortPublicUrl(result.slug));
      await refreshCloudProjects(account.ownerHash);
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Neuspješno spremanje u Cloud.');
    } finally {
      setCloudSaving(false);
    }
  };

  const handleLoadCloud = async (slug: string, forCompare = false) => {
    setLoadingSlug(slug);
    setCloudError(null);
    try {
      const full = await fetchCloudProjectBySlug(slug, account?.ownerHash);
      if (forCompare) {
        onCompareWithProject({
          id: `cloud-${full.slug}`,
          name: `${full.title} (Cloud)`,
          savedAt: new Date(full.createdAt).toISOString(),
          updatedAt: new Date(full.updatedAt).toISOString(),
          config: full.payload.config,
        });
      } else {
        onLoadCloudProject(full);
      }
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Neuspješno učitavanje Cloud projekta.');
    } finally {
      setLoadingSlug(null);
    }
  };

  const handleDeleteCloud = async (slug: string) => {
    if (!account) return;
    setCloudError(null);
    try {
      await deleteCloudProject(slug, account.ownerHash);
      setCloudProjects((prev) => prev.filter((p) => p.slug !== slug));
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Neuspješno brisanje Cloud projekta.');
    }
  };

  const handleCopyShortUrl = async (slug: string) => {
    const url = buildShortPublicUrl(slug);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedSlug(slug);
    window.setTimeout(() => setCopiedSlug(null), 2200);
  };

  const handleSaveNew = () => {
    const clean = projectName.trim() || currentConfig.projectName;
    onSaveProject(clean, undefined);
    setJustSavedMsg(`Spremljeno: "${clean}"`);
    setTimeout(() => setJustSavedMsg(null), 2600);
  };

  const handleOverwrite = () => {
    if (!activeSavedId) return;
    const clean = projectName.trim() || currentConfig.projectName;
    onSaveProject(clean, activeSavedId);
    setJustSavedMsg(`Ažurirano: "${clean}"`);
    setTimeout(() => setJustSavedMsg(null), 2600);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseImportedProjectJson(String(reader.result ?? ''));
      if (!parsed) {
        setImportError('Neispravna JSON datoteka — odaberi izvezenu STRUKTURA 3D specifikaciju.');
        return;
      }
      onImportProject(parsed.name, parsed.config);
      setProjectName(parsed.name);
      setJustSavedMsg(`Uvezeno: "${parsed.name}"`);
      setTimeout(() => setJustSavedMsg(null), 2600);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/55 backdrop-blur-xs p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-[6px] bg-[#FCFBF8] text-[#141413] border border-[#141413]/15 shadow-2xl overflow-hidden"
      >
        {/* HEADER */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#141413]/10">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#B8502A]">
              Cloud Sync (Cloudflare D1) & Lokalna arhiva
            </div>
            <h2 className="text-base font-semibold tracking-[-0.02em] text-[#141413] mt-0.5">
              Spremanje, sinkronizacija i kratki javni linkovi
            </h2>
          </div>
          <button
            onClick={onClose}
            title="Zatvori (Esc)"
            className="p-1.5 rounded-[4px] text-[#53524D] hover:text-[#141413] hover:bg-[#EFEDE8] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* MODE TABS: CLOUD vs LOCAL */}
        <div className="px-6 pt-3 pb-0 bg-[#F6F5F1] border-b border-[#141413]/10 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('cloud')}
            className={`px-3.5 py-2 text-xs font-medium flex items-center gap-1.5 border-b-2 transition cursor-pointer ${
              activeTab === 'cloud'
                ? 'border-[#B8502A] text-[#141413]'
                : 'border-transparent text-[#6B6A64] hover:text-[#141413]'
            }`}
          >
            <Cloud className="w-3.5 h-3.5 text-[#B8502A]" />
            <span>Cloud projekti</span>
            <span className="px-1.5 py-0.5 rounded-[3px] bg-[#141413]/8 font-mono text-[10px]">
              {cloudProjects.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('local')}
            className={`px-3.5 py-2 text-xs font-medium flex items-center gap-1.5 border-b-2 transition cursor-pointer ${
              activeTab === 'local'
                ? 'border-[#B8502A] text-[#141413]'
                : 'border-transparent text-[#6B6A64] hover:text-[#141413]'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5" />
            <span>Lokalno (Ovaj preglednik)</span>
            <span className="px-1.5 py-0.5 rounded-[3px] bg-[#141413]/8 font-mono text-[10px]">
              {savedProjects.length}
            </span>
          </button>
        </div>

        {/* TAB 1: CLOUD PROJECTS (CLOUDFLARE D1) */}
        {activeTab === 'cloud' ? (
          <div className="flex-1 overflow-y-auto">
            {/* ACCOUNT CONNECTION BAR */}
            <div className="px-6 py-4 bg-[#F6F5F1] border-b border-[#141413]/10 space-y-3">
              {!account ? (
                <form onSubmit={handleConnectCloud} className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#B8502A] font-semibold">
                        Sinkronizacija MacBook ↔ iPhone (100% Besplatno)
                      </div>
                      <p className="text-[11.5px] text-[#53524D] mt-0.5 leading-relaxed">
                        Unesi svoj nadimak/e-mail i tajni sync kod. Unosom istih podataka na mobitelu
                        na parceli u Zadru odmah dobivaš sve svoje Cloud projekte.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
                    <input
                      type="text"
                      value={loginLabel}
                      onChange={(e) => setLoginLabel(e.target.value)}
                      placeholder="Račun ili e-mail (npr. mate@zadar.hr)"
                      className="px-3 py-2 rounded-[4px] bg-white border border-[#141413]/15 text-xs text-[#141413] focus:border-[#B8502A] focus:outline-none"
                    />
                    <input
                      type="password"
                      value={loginPin}
                      onChange={(e) => setLoginPin(e.target.value)}
                      placeholder="Tajni sync kod / PIN (min. 4)"
                      className="px-3 py-2 rounded-[4px] bg-white border border-[#141413]/15 text-xs text-[#141413] focus:border-[#B8502A] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={connecting}
                      className="px-4 py-2 rounded-[4px] bg-[#B8502A] hover:bg-[#9E4120] text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-50"
                    >
                      {connecting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Cloud className="w-3.5 h-3.5" />
                      )}
                      <span>Poveži Cloud</span>
                    </button>
                  </div>
                  {loginError && <div className="text-[11px] text-[#B42318] font-medium">{loginError}</div>}
                </form>
              ) : (
                <div className="space-y-3">
                  {/* CONNECTED ACCOUNT HEADER */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#141413]/10">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-[#1B6B40]/15 text-[#1B6B40] flex items-center justify-center shrink-0">
                        <UserCheck className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#141413] truncate">
                          {account.label}
                        </div>
                        <div className="text-[10px] font-mono text-[#87857E]">
                          Cloudflare D1 sinkronizacija aktivna · ID #{account.ownerHash.slice(0, 8)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void refreshCloudProjects(account.ownerHash)}
                        disabled={cloudLoading}
                        className="px-2.5 py-1.5 rounded-[4px] border border-[#141413]/15 hover:border-[#141413] text-[11px] font-medium flex items-center gap-1 cursor-pointer transition"
                      >
                        <RefreshCw className={`w-3 h-3 ${cloudLoading ? 'animate-spin' : ''}`} />
                        Osvježi
                      </button>
                      <button
                        type="button"
                        onClick={handleDisconnectCloud}
                        title="Odjavi Cloud račun s ovog uređaja"
                        className="px-2.5 py-1.5 rounded-[4px] border border-[#141413]/15 hover:border-[#B42318] hover:text-[#B42318] text-[11px] font-medium flex items-center gap-1 cursor-pointer transition"
                      >
                        <LogOut className="w-3 h-3" />
                        Promijeni račun
                      </button>
                    </div>
                  </div>

                  {/* SAVE CURRENT SCENE TO CLOUD */}
                  <div className="space-y-2">
                    <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E]">
                      Spremi trenutni projekt u Cloud + Kratki link
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={projectName}
                        onChange={(e) => handleProjectNameChange(e.target.value)}
                        placeholder="Naziv projekta (npr. Vila Diklo S+P+1)"
                        className="px-3 py-2 rounded-[4px] bg-white border border-[#141413]/15 text-xs text-[#141413] focus:border-[#B8502A] focus:outline-none"
                      />
                      <div className="flex items-center rounded-[4px] bg-white border border-[#141413]/15 overflow-hidden focus-within:border-[#B8502A]">
                        <span className="px-2.5 py-2 text-[11px] font-mono text-[#87857E] bg-[#F6F5F1] border-r border-[#141413]/10 shrink-0">
                          /p/
                        </span>
                        <input
                          type="text"
                          value={cloudSlug}
                          onChange={(e) => {
                            setSlugTouched(true);
                            setCloudSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'));
                          }}
                          placeholder="vila-diklo"
                          className="flex-1 min-w-0 px-2.5 py-2 text-xs font-mono text-[#141413] bg-transparent focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <label className="flex items-center gap-2 text-[11.5px] text-[#53524D] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cloudIsPublic}
                          onChange={(e) => setCloudIsPublic(e.target.checked)}
                          className="accent-[#B8502A]"
                        />
                        <span>Javni kratki link (otvara svatko kome pošalješ link)</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleSaveToCloud()}
                        disabled={cloudSaving}
                        className="px-3.5 py-2 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-medium flex items-center gap-1.5 cursor-pointer transition disabled:opacity-50"
                      >
                        {cloudSaving ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Cloud className="w-3.5 h-3.5 text-[#D9825B]" />
                        )}
                        <span>{cloudSaving ? 'Spremam u D1...' : 'Spremi u Cloud'}</span>
                      </button>
                    </div>

                    {cloudSuccessUrl && (
                      <div className="px-3 py-2 rounded-[4px] bg-[#EEF7F1] border border-[#1B6B40]/25 text-[#1B6B40] text-[11.5px] flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[11px] truncate">
                          Spremljeno: <strong>{cloudSuccessUrl}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyShortUrl(cloudSlug)}
                          className="px-2.5 py-1 rounded-[3px] bg-[#1B6B40] text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          {copiedSlug === cloudSlug ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedSlug === cloudSlug ? 'Kopirano!' : 'Kopiraj kratki link'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {cloudError && (
                <div className="px-3 py-2 rounded-[4px] bg-[#FEF2F2] border border-[#B42318]/25 text-[#B42318] text-[11.5px] flex items-center gap-2">
                  <CloudOff className="w-4 h-4 shrink-0" />
                  <span>{cloudError}</span>
                </div>
              )}
            </div>

            {/* CLOUD PROJECTS LIST */}
            <div className="px-6 py-4">
              <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E] mb-2">
                Moji Cloud projekti ({cloudProjects.length})
              </div>

              {!account ? (
                <div className="py-9 text-center space-y-2 border-t border-b border-[#141413]/8">
                  <Cloud className="w-6 h-6 mx-auto text-[#87857E]" />
                  <div className="text-xs font-medium text-[#141413]">
                    Poveži Cloud račun za sinkronizaciju između uređaja
                  </div>
                  <p className="text-[11px] text-[#6B6A64] max-w-sm mx-auto leading-relaxed">
                    Svi projekti se pohranjuju besplatno u Cloudflare D1 bazi (EU regija) i dobivaju
                    kratki link tipa <span className="font-mono">/p/vila-diklo</span>.
                  </p>
                </div>
              ) : cloudLoading && cloudProjects.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#6B6A64] flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#B8502A]" />
                  <span>Učitavam projekte iz Cloudflare D1...</span>
                </div>
              ) : cloudProjects.length === 0 ? (
                <div className="py-9 text-center space-y-2 border-t border-b border-[#141413]/8">
                  <FolderOpen className="w-6 h-6 mx-auto text-[#87857E]" />
                  <div className="text-xs font-medium text-[#141413]">
                    Još nema Cloud projekata pod računom „{account.label}”
                  </div>
                  <p className="text-[11px] text-[#6B6A64] max-w-sm mx-auto leading-relaxed">
                    Klikni <strong>Spremi u Cloud</strong> iznad da pohraniš trenutni projekt i dobiješ
                    kratki link za mobitel ili kupca.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#141413]/10 border-t border-b border-[#141413]/10">
                  {cloudProjects.map((cp) => {
                    const dateLabel = new Date(cp.updatedAt).toLocaleString('hr-HR', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    });
                    const isBusy = loadingSlug === cp.slug;
                    return (
                      <div
                        key={cp.slug}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-[#141413] truncate">
                              {cp.title}
                            </span>
                            <span className="px-1.5 py-0.5 rounded-[3px] bg-[#B8502A]/12 text-[#B8502A] font-mono text-[10px]">
                              /p/{cp.slug}
                            </span>
                            <span
                              className="inline-flex items-center gap-0.5 text-[10px] font-mono text-[#6B6A64]"
                              title={cp.isPublic ? 'Javni link aktivan' : 'Privatni projekt'}
                            >
                              {cp.isPublic ? (
                                <Globe className="w-3 h-3 text-[#1B6B40]" />
                              ) : (
                                <Lock className="w-3 h-3 text-[#87857E]" />
                              )}
                              {cp.isPublic ? 'Javni' : 'Privatni'}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-[#53524D] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>{cp.locationLabel || 'Zadar'}</span>
                            <span>·</span>
                            <span>{cp.grossAreaM2} m²</span>
                            <span>·</span>
                            <span className="font-semibold text-[#141413]">
                              {cp.totalEur.toLocaleString('hr-HR')} €
                            </span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1 text-[#6B6A64]">
                              <Eye className="w-3 h-3" /> {cp.views}
                            </span>
                          </div>
                          <div className="text-[10px] text-[#87857E] mt-0.5">
                            Ažurirano {dateLabel}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleLoadCloud(cp.slug, false)}
                            className="px-2.5 py-1.5 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-[11px] font-medium cursor-pointer transition disabled:opacity-50"
                          >
                            {isBusy ? '...' : 'Učitaj'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCopyShortUrl(cp.slug)}
                            title={`Kopiraj kratki link /p/${cp.slug}`}
                            className={`px-2 py-1.5 rounded-[4px] border text-[11px] font-medium flex items-center gap-1 cursor-pointer transition ${
                              copiedSlug === cp.slug
                                ? 'border-[#1B6B40] text-[#1B6B40] bg-[#EEF7F1]'
                                : 'border-[#141413]/18 hover:border-[#B8502A] hover:text-[#B8502A] text-[#141413]'
                            }`}
                          >
                            {copiedSlug === cp.slug ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Link2 className="w-3 h-3" />
                            )}
                            <span>{copiedSlug === cp.slug ? 'OK' : 'Link'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleLoadCloud(cp.slug, true)}
                            title="Usporedi u A/B modu"
                            className="px-2 py-1.5 rounded-[4px] border border-[#141413]/18 hover:border-[#141413] text-[#141413] text-[11px] font-medium flex items-center gap-1 cursor-pointer transition"
                          >
                            <ArrowLeftRight className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteCloud(cp.slug)}
                            title="Obriši iz Clouda"
                            className="p-1.5 rounded-[4px] text-[#87857E] hover:text-[#B42318] hover:bg-[#B42318]/8 cursor-pointer transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* TAB 2: LOCAL BROWSER STORAGE */
          <>
            {/* SAVE CURRENT PROJECT BAR */}
            <div className="px-6 py-4 bg-[#F6F5F1] border-b border-[#141413]/10 space-y-3">
              <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E]">
                Trenutačni projekt u 3D sceni (lokalna pohrana)
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={projectName}
                  onChange={(e) => handleProjectNameChange(e.target.value)}
                  placeholder="Naziv projekta (npr. Kuća Zadar — Porotherm + Vuna)"
                  className="flex-1 px-3 py-2 rounded-[4px] bg-white border border-[#141413]/15 text-xs text-[#141413] focus:border-[#141413]"
                />
                <div className="flex items-center gap-1.5 shrink-0">
                  {activeSavedId && (
                    <button
                      onClick={handleOverwrite}
                      className="px-3 py-2 rounded-[4px] border border-[#141413]/20 hover:border-[#141413] text-xs font-medium text-[#141413] cursor-pointer transition"
                    >
                      Ažuriraj
                    </button>
                  )}
                  <button
                    onClick={handleSaveNew}
                    className="px-3.5 py-2 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-medium flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <Save className="w-3.5 h-3.5" /> Spremi novi
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] pt-0.5">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1.5 text-[#53524D] hover:text-[#141413] font-medium cursor-pointer transition"
                  >
                    <Upload className="w-3.5 h-3.5" /> Uvezi .JSON datoteku
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </div>

                {justSavedMsg && (
                  <span className="text-[#1B6B40] font-medium">{justSavedMsg}</span>
                )}
                {importError && <span className="text-[#B42318] font-medium">{importError}</span>}
              </div>
            </div>

            {/* SAVED PROJECTS LIST */}
            <div className="flex-1 overflow-y-auto px-6 py-4">
              <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E] mb-2">
                Lokalno spremljeni projekti ({savedProjects.length})
              </div>

              {evaluatedList.length === 0 ? (
                <div className="py-10 text-center space-y-2 border-t border-b border-[#141413]/8">
                  <FolderOpen className="w-6 h-6 mx-auto text-[#87857E]" />
                  <div className="text-xs font-medium text-[#141413]">
                    Još nema lokalno spremljenih projekata
                  </div>
                  <p className="text-[11px] text-[#6B6A64] max-w-sm mx-auto leading-relaxed">
                    Spremi trenutačnu konfiguraciju iznad kako bi je mogao ponovno učitati ili
                    usporediti s drugom varijantom u A/B usporedbi.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#141413]/10 border-t border-b border-[#141413]/10">
                  {evaluatedList.map(({ project, evalData }) => {
                    const isActive = project.id === activeSavedId;
                    const dateLabel = new Date(project.updatedAt).toLocaleString('hr-HR', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    });

                    return (
                      <div
                        key={project.id}
                        className={`py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pl-3 border-l-2 ${
                          isActive
                            ? 'border-l-[#B8502A] bg-[#EFEDE8]/50 pr-2'
                            : 'border-l-transparent'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-[#141413] truncate">
                              {project.name}
                            </span>
                            {isActive && (
                              <span className="text-[9.5px] font-mono uppercase tracking-[0.08em] text-[#B8502A] font-semibold">
                                Aktivno
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-[#53524D] mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                            <span>
                              {project.config.widthM}×{project.config.lengthM} m (
                              {project.config.floors} et.)
                            </span>
                            <span>·</span>
                            <span className="font-semibold text-[#141413]">
                              {evalData.bom.grandTotalEur.toLocaleString('hr-HR')} €
                            </span>
                            <span>·</span>
                            <span>
                              Razred <strong>{evalData.physics.energyClass}</strong>
                            </span>
                            <span>·</span>
                            <span
                              className={
                                evalData.errorCount > 0
                                  ? 'text-[#B42318] font-medium'
                                  : 'text-[#1B6B40]'
                              }
                            >
                              {evalData.errorCount > 0 ? `${evalData.errorCount} pad` : 'EC8 OK'}
                            </span>
                          </div>
                          <div className="text-[10px] text-[#87857E] mt-0.5">
                            Spremljeno {dateLabel}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => onLoadProject(project)}
                            className="px-2.5 py-1.5 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-[11px] font-medium cursor-pointer transition"
                          >
                            Učitaj
                          </button>
                          <button
                            onClick={() => onCompareWithProject(project)}
                            title="Usporedi s trenutačnim projektom (A vs B)"
                            className="px-2.5 py-1.5 rounded-[4px] border border-[#141413]/18 hover:border-[#141413] text-[#141413] text-[11px] font-medium flex items-center gap-1 cursor-pointer transition"
                          >
                            <ArrowLeftRight className="w-3 h-3" /> A/B
                          </button>
                          <button
                            onClick={() => onDuplicateProject(project.id)}
                            title="Dupliciraj projekt"
                            className="p-1.5 rounded-[4px] text-[#53524D] hover:text-[#141413] hover:bg-[#EFEDE8] cursor-pointer transition"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onDeleteProject(project.id)}
                            title="Obriši projekt"
                            className="p-1.5 rounded-[4px] text-[#87857E] hover:text-[#B42318] hover:bg-[#B42318]/8 cursor-pointer transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
