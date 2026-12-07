import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Copy,
  FolderOpen,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { evaluateVariant } from '../engine/compare';
import type { BuildingConfig } from '../types/building';
import {
  parseImportedProjectJson,
  type SavedProject,
} from '../utils/projectStorage';

interface ProjectsModalProps {
  currentConfig: BuildingConfig;
  activeSavedId: string | null;
  savedProjects: SavedProject[];
  onSaveProject: (name: string, overwriteId?: string) => void;
  onLoadProject: (project: SavedProject) => void;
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
  onSaveProject,
  onLoadProject,
  onImportProject,
  onDeleteProject,
  onDuplicateProject,
  onCompareWithProject,
  onClose,
}) => {
  const [projectName, setProjectName] = useState(currentConfig.projectName);
  const [importError, setImportError] = useState<string | null>(null);
  const [justSavedMsg, setJustSavedMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const evaluatedList = useMemo(
    () =>
      savedProjects.map((sp) => ({
        project: sp,
        evalData: evaluateVariant(sp.name, sp.config),
      })),
    [savedProjects],
  );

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/45 backdrop-blur-xs p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-[6px] bg-[#FCFBF8] text-[#141413] border border-[#141413]/15 shadow-2xl overflow-hidden"
      >
        {/* HEADER */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#141413]/10">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#B8502A]">
              Arhiva projekata
            </div>
            <h2 className="text-base font-semibold tracking-[-0.02em] text-[#141413] mt-0.5">
              Spremanje, učitavanje i uvoz projekata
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

        {/* SAVE CURRENT PROJECT BAR */}
        <div className="px-6 py-4 bg-[#F6F5F1] border-b border-[#141413]/10 space-y-3">
          <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[#87857E]">
            Trenutačni projekt u 3D sceni
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="Naziv projekta (npr. Kuća Zagreb — Porotherm + Vuna)"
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
            Spremljeni projekti ({savedProjects.length})
          </div>

          {evaluatedList.length === 0 ? (
            <div className="py-10 text-center space-y-2 border-t border-b border-[#141413]/8">
              <FolderOpen className="w-6 h-6 mx-auto text-[#87857E]" />
              <div className="text-xs font-medium text-[#141413]">Još nema spremljenih projekata</div>
              <p className="text-[11px] text-[#6B6A64] max-w-sm mx-auto leading-relaxed">
                Spremi trenutačnu konfiguraciju iznad kako bi je mogao ponovno učitati ili usporediti
                s drugom varijantom u A/B usporedbi.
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
                      isActive ? 'border-l-[#B8502A] bg-[#EFEDE8]/50 pr-2' : 'border-l-transparent'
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
                          {project.config.widthM}×{project.config.lengthM} m ({project.config.floors} et.)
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
                            evalData.errorCount > 0 ? 'text-[#B42318] font-medium' : 'text-[#1B6B40]'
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
      </div>
    </div>
  );
};
