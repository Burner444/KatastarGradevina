import React, { useMemo, useState } from 'react';
import {
  Box,
  Compass,
  Download,
  FileCode2,
  FileText,
  Grid,
  Layers,
  Printer,
  Ruler,
  X,
} from 'lucide-react';
import { downloadIfc4File } from '../engine/ifcExporter';
import {
  buildTechnicalDrawingPackage,
  downloadTextAsset,
  generateTechnicalDxf,
  openTechnicalDrawingsPrintSheet,
} from '../engine/technicalDrawings';
import type {
  BomReport,
  BuildingConfig,
  PhysicsReport,
  StructuralReport,
} from '../types/building';

interface TechnicalDrawingsModalProps {
  config: BuildingConfig;
  structural: StructuralReport;
  bom: BomReport;
  physics: PhysicsReport;
  onClose: () => void;
}

type SheetKey = `floor-${number}` | 'elevations' | 'section';

export const TechnicalDrawingsModal: React.FC<TechnicalDrawingsModalProps> = ({
  config,
  structural,
  bom,
  physics,
  onClose,
}) => {
  const [activeSheet, setActiveSheet] = useState<SheetKey>('floor-0');
  const [showDimensions, setShowDimensions] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [showLegend, setShowLegend] = useState(true);
  const [ifcNotice, setIfcNotice] = useState<string | null>(null);

  const pkg = useMemo(
    () =>
      buildTechnicalDrawingPackage(config, structural, bom, physics, {
        showDimensions,
        showGrid,
        showLegend,
      }),
    [config, structural, bom, physics, showDimensions, showGrid, showLegend],
  );

  const activeSvg = useMemo(() => {
    if (activeSheet === 'elevations') return pkg.elevationsSvg;
    if (activeSheet === 'section') return pkg.sectionSvg;
    const idx = Number(activeSheet.replace('floor-', '')) || 0;
    return pkg.floorplanSvgs[idx]?.svg ?? pkg.floorplanSvgs[0]?.svg ?? '';
  }, [activeSheet, pkg]);

  const safeSlug = (config.projectName || 'projekt')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

  const handleDownloadSvg = () => {
    downloadTextAsset(activeSvg, `${safeSlug}-${activeSheet}-1-100.svg`, 'image/svg+xml;charset=utf-8');
  };

  const handleDownloadDxf = () => {
    const dxf = generateTechnicalDxf(config);
    downloadTextAsset(dxf, `${safeSlug}-nacrti-1-1.dxf`, 'application/dxf;charset=utf-8');
  };

  const handleDownloadIfc = () => {
    const res = downloadIfc4File(config, structural, physics, bom);
    setIfcNotice(
      `BIM IFC4 izvezen (${res.stats.walls} zidova · ${res.stats.windows} prozora · ${res.stats.doors} vrata · ${res.stats.slabs} ploča · ${res.stats.spaces} soba)`,
    );
  };

  const handlePrintPdf = () => {
    openTechnicalDrawingsPrintSheet(pkg, config.projectName);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-2 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[1260px] h-[min(94vh,880px)] rounded-[10px] bg-[#FCFBF8] text-[#141413] border border-[#141413]/15 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#141413]/10 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#D4522E] font-semibold flex items-center gap-1.5">
              <Ruler className="w-3.5 h-3.5" />
              <span>2D Tehnički nacrti iz 3D modela · Mjerilo {pkg.scaleLabel}</span>
            </div>
            <h2 className="font-display text-lg font-bold text-[#141413] leading-tight mt-0.5">
              {config.projectName} — Tlocrti, 4 Pročelja &amp; Presjek A–A
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadIfc}
              className="px-3 py-1.5 rounded-[5px] border border-[#1B6B40]/45 bg-[#1B6B40]/12 hover:bg-[#1B6B40] hover:text-white text-xs font-semibold text-[#1B6B40] flex items-center gap-1.5 transition cursor-pointer"
              title="Preuzmi puni 3D BIM model (.IFC 4) za ArchiCAD, Autodesk Revit i Allplan"
            >
              <Box className="w-3.5 h-3.5" />
              <span>BIM .IFC 4</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadDxf}
              className="px-3 py-1.5 rounded-[5px] border border-[#141413]/20 hover:border-[#D4522E] bg-[#F6F5F1] text-xs font-semibold text-[#141413] flex items-center gap-1.5 transition cursor-pointer"
              title="Preuzmi AutoCAD / ArchiCAD / LibreCAD .DXF datoteku u mjerilu 1:1 (metri)"
            >
              <FileCode2 className="w-3.5 h-3.5 text-[#D4522E]" />
              <span>.DXF (CAD)</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadSvg}
              className="px-3 py-1.5 rounded-[5px] border border-[#141413]/20 hover:border-[#D4522E] bg-[#F6F5F1] text-xs font-semibold text-[#141413] flex items-center gap-1.5 transition cursor-pointer"
              title="Preuzmi aktivni list kao čisti vektorski .SVG"
            >
              <Download className="w-3.5 h-3.5 text-[#1B6B40]" />
              <span>.SVG List</span>
            </button>

            <button
              type="button"
              onClick={handlePrintPdf}
              className="px-3.5 py-1.5 rounded-[5px] bg-[#D4522E] hover:bg-[#B8421E] text-white text-xs font-display font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-sm"
              title="Otvori komplet svih listova za A3 ispis ili Spremi kao PDF"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Ispis / PDF (A3 1:100)</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-[5px] border border-[#141413]/15 hover:bg-[#EFEDE8] text-[#53524D] cursor-pointer transition"
              title="Zatvori (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sheet Selector Tabs + Display Options */}
        <div className="px-5 py-2.5 border-b border-[#141413]/10 bg-[#F6F5F1] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {pkg.floorplanSvgs.map((fp) => {
              const key: SheetKey = `floor-${fp.floorIndex}`;
              const active = activeSheet === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveSheet(key)}
                  className={`px-3 py-1.5 rounded-[5px] text-xs font-medium flex items-center gap-1.5 transition cursor-pointer border ${
                    active
                      ? 'porsche-primary-btn bg-[#141413] text-[#F6F5F1] border-[#141413] font-semibold'
                      : 'bg-[#FCFBF8] text-[#53524D] border-[#141413]/12 hover:border-[#D4522E]'
                  }`}
                >
                  <Grid className="w-3.5 h-3.5" />
                  <span>Tlocrt: {fp.label}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setActiveSheet('elevations')}
              className={`px-3 py-1.5 rounded-[5px] text-xs font-medium flex items-center gap-1.5 transition cursor-pointer border ${
                activeSheet === 'elevations'
                  ? 'porsche-primary-btn bg-[#141413] text-[#F6F5F1] border-[#141413] font-semibold'
                  : 'bg-[#FCFBF8] text-[#53524D] border-[#141413]/12 hover:border-[#D4522E]'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>4 Pročelja (J/S/I/Z)</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSheet('section')}
              className={`px-3 py-1.5 rounded-[5px] text-xs font-medium flex items-center gap-1.5 transition cursor-pointer border ${
                activeSheet === 'section'
                  ? 'porsche-primary-btn bg-[#141413] text-[#F6F5F1] border-[#141413] font-semibold'
                  : 'bg-[#FCFBF8] text-[#53524D] border-[#141413]/12 hover:border-[#D4522E]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Presjek A–A</span>
            </button>
          </div>

          <div className="flex items-center gap-3 text-[11px] font-medium text-[#53524D]">
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showDimensions}
                onChange={(e) => setShowDimensions(e.target.checked)}
                className="accent-[#D4522E]"
              />
              <span>Kote</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showGrid}
                onChange={(e) => setShowGrid(e.target.checked)}
                className="accent-[#D4522E]"
              />
              <span>Mreža</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showLegend}
                onChange={(e) => setShowLegend(e.target.checked)}
                className="accent-[#D4522E]"
              />
              <span>Legenda slojeva</span>
            </label>
          </div>
        </div>

        {/* Crisp Vector Sheet Preview (Always White Paper Architectural Blueprint Surface!) */}
        <div className="flex-1 min-h-0 overflow-auto p-3 sm:p-5 bg-[#202226] flex items-center justify-center">
          <div
            className="w-full max-w-[1140px] aspect-[1120/780] bg-white rounded-[4px] shadow-2xl overflow-hidden"
            dangerouslySetInnerHTML={{ __html: activeSvg }}
          />
        </div>

        {/* Bottom Elevation Levels Summary Bar */}
        <div className="px-5 py-2.5 border-t border-[#141413]/10 bg-[#FCFBF8] flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2 font-mono text-[#53524D]">
            <FileText className="w-3.5 h-3.5 text-[#D4522E]" />
            <span>Visinske kote:</span>
            {pkg.elevationLevelsM.map((lv) => (
              <span
                key={lv.label}
                className="px-2 py-0.5 rounded-[4px] bg-[#F6F5F1] border border-[#141413]/10 text-[#141413] font-semibold"
              >
                {lv.label}: {lv.zM === 0 ? '±0.00' : `+${lv.zM.toFixed(2)}`} m
              </span>
            ))}
          </div>
          <span className="text-[10.5px] text-[#7A7972]">
            {ifcNotice ? (
              <strong className="text-[#1B6B40]">{ifcNotice}</strong>
            ) : (
              'Spremno za A3 (1:100), AutoCAD (.DXF) i ArchiCAD/Revit BIM (.IFC 4)'
            )}
          </span>
        </div>
      </div>
    </div>
  );
};
