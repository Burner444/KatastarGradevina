import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Banknote,
  Building2,
  Calculator,
  Calendar,
  Camera,
  ClipboardCheck,
  Compass,
  CornerDownLeft,
  FileText,
  Film,
  FolderOpen,
  Footprints,
  Grid,
  Landmark,
  Layers,
  MapPin,
  Moon,
  Mountain,
  Radar,
  Scale,
  Scissors,
  Search,
  Share2,
  ShieldAlert,
  SlidersHorizontal,
  Smartphone,
  Sofa,
  Sparkles,
  Sun,
  Sunset,
  X,
} from 'lucide-react';
import type { BuildingTypeId } from '../types/building';

export interface CommandPaletteAction {
  id: string;
  group: 'Katastar & Investicija' | 'Inženjering & 3D' | 'Atmosfera & Prikaz' | 'Predlošci zgrada';
  label: string;
  subtitle: string;
  shortcut?: string;
  keywords: string;
  icon: React.ReactNode;
  run: () => void;
}

interface CommandPaletteModalProps {
  onOpenSiteMap: () => void;
  onOpenParcelAdvisor: () => void;
  onOpenSubdivision: () => void;
  onOpenTaxCalculator: () => void;
  onOpenZadarPermits: () => void;
  onOpenEDozvolaRoadmap: () => void;
  onOpenCashflow: () => void;
  onOpenFinancing: () => void;
  onOpenCostInflation: () => void;
  onOpenBankDossier: () => void;
  onOpenLandScout: () => void;
  onOpenLandScanner: () => void;
  onOpenOptimizer: () => void;
  onOpenCompare: () => void;
  onOpenCutAndFill: () => void;
  onOpenLayerExplorer: () => void;
  onOpenInteriorConfigurator: () => void;
  onOpenFloorplan: () => void;
  onOpenFieldAr: () => void;
  onOpenSolarRoi: () => void;
  onOpenProjects: () => void;
  onOpenShare: () => void;
  onOpenInspector: () => void;
  onOpenXrayMep: () => void;
  onOpenPhotoStudio: () => void;
  onOpenVideoTour: () => void;
  onToggleSunHeatmap: () => void;
  onSelectPreset: (typeId: BuildingTypeId) => void;
  onSetAtmosphere: (mode: 'day' | 'golden' | 'night') => void;
  onStartWalkthrough: () => void;
  onClose: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  onOpenSiteMap,
  onOpenParcelAdvisor,
  onOpenSubdivision,
  onOpenTaxCalculator,
  onOpenZadarPermits,
  onOpenEDozvolaRoadmap,
  onOpenCashflow,
  onOpenFinancing,
  onOpenCostInflation,
  onOpenBankDossier,
  onOpenLandScout,
  onOpenLandScanner,
  onOpenOptimizer,
  onOpenCompare,
  onOpenCutAndFill,
  onOpenLayerExplorer,
  onOpenInteriorConfigurator,
  onOpenFloorplan,
  onOpenFieldAr,
  onOpenSolarRoi,
  onOpenProjects,
  onOpenShare,
  onOpenInspector,
  onOpenXrayMep,
  onOpenPhotoStudio,
  onOpenVideoTour,
  onToggleSunHeatmap,
  onSelectPreset,
  onSetAtmosphere,
  onStartWalkthrough,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const allActions = useMemo<CommandPaletteAction[]>(
    () => [
      {
        id: 'advisor',
        group: 'Katastar & Investicija',
        label: 'Elaborat izvodljivosti čestice + 3 varijante',
        subtitle: 'Zakonski limiti, radar zamki (ZOP, put, krš) i 3 gotove 3D opcije',
        shortcut: 'I',
        keywords: 'elaborat izvodljivost cestica zamke zop 3 varijante profit',
        icon: <Compass className="w-4 h-4 text-[#D4522E]" />,
        run: onOpenParcelAdvisor,
      },
      {
        id: 'sitemap',
        group: 'Katastar & Investicija',
        label: 'DGU Katastar RH — odabir čestice na karti',
        subtitle: '1-klik uvoz granica k.č., ISPU PPU/GUP zona, DEM teren & ortofoto',
        shortcut: 'M',
        keywords: 'karta lokacija dgu katastar cestica mapa ppu gup zadar diklo',
        icon: <MapPin className="w-4 h-4 text-[#D4522E]" />,
        run: onOpenSiteMap,
      },
      {
        id: 'subdivision',
        group: 'Katastar & Investicija',
        label: 'Parcelacija & Okrupnjavanje čestica',
        subtitle: 'Podijeli veliku česticu na 2–4 vile s putem ili spoji 2 susjedne k.č.',
        shortcut: 'U',
        keywords: 'parcelacija okrupnjavanje podjela spajanje put kozino sukosan',
        icon: <Scissors className="w-4 h-4 text-[#D4522E]" />,
        run: onOpenSubdivision,
      },
      {
        id: 'tax',
        group: 'Katastar & Investicija',
        label: 'Hrvatski porezni kalkulator (d.o.o. vs. Fizička osoba)',
        subtitle: 'PDV 25%, PPN 3%, porez na dobit 10/18%, dividenda 12%, otuđenje 24%',
        shortcut: 'R',
        keywords: 'porez doo fizicka osoba pdv ppn dividenda otudjenje knjigovodja',
        icon: <Calculator className="w-4 h-4 text-emerald-400" />,
        run: onOpenTaxCalculator,
      },
      {
        id: 'permits',
        group: 'Katastar & Investicija',
        label: 'Kalkulator dozvola & priključaka (Zadarska županija)',
        subtitle: 'Komunalni, vodni doprinos, HEP kW, geodet po općinama ZŽ',
        shortcut: 'D',
        keywords: 'dozvole komunalni doprinos hep prikljucak vodovod zadar bibinje nin',
        icon: <Landmark className="w-4 h-4 text-[#D4522E]" />,
        run: onOpenZadarPermits,
      },
      {
        id: 'edozvola-roadmap',
        group: 'Katastar & Investicija',
        label: 'eDozvola Roadmap — Lista dokumenata i rokova do dozvole',
        subtitle: 'Geodet, eKonferencija (HEP/Vodovod/ZOP <100m), glavni projekt, prijava gradilišta',
        shortcut: 'J',
        keywords: 'edozvola roadmap checklist dokumenti rokovi tjedni geodet posebni uvjeti hep vodovod zop glavni projekt prijava gradilista',
        icon: <ClipboardCheck className="w-4 h-4 text-[#D4522E]" />,
        run: onOpenEDozvolaRoadmap,
      },
      {
        id: 'cashflow',
        group: 'Katastar & Investicija',
        label: 'Gantogram gradnje & Mjesečni Cash-Flow',
        subtitle: 'Raspored F0–F8, kapare kupaca i vršni potrebni kapital',
        shortcut: 'G',
        keywords: 'gantogram cashflow novcani tok kapare mjesecno kredit',
        icon: <Calendar className="w-4 h-4 text-[#D4522E]" />,
        run: onOpenCashflow,
      },
      {
        id: 'financing',
        group: 'Katastar & Investicija',
        label: 'Usporedba financiranja: Gotovina vs. Stambeni vs. Projektni kredit',
        subtitle: 'Vlastito učešće 20–30%, kamata, anuitet, poluga i Cash-on-Cash ROI',
        shortcut: 'H',
        keywords: 'financiranje gotovina stambeni projektni kredit banka kamata anuitet ucesce roi poluga stres test',
        icon: <Banknote className="w-4 h-4 text-emerald-400" />,
        run: onOpenFinancing,
      },
      {
        id: 'cost-inflation',
        group: 'Katastar & Investicija',
        label: 'Cjenovni alarmi & Indeks inflacije materijala (-10% / +25%)',
        subtitle: 'Osjetljivost betona, B500B, stolarije i ruku + točka pucanja profita (Break-Even)',
        shortcut: 'Y',
        keywords: 'inflacija cjenovni alarmi poskupljenje beton zeljezo break even tocka pucanja troskovnik',
        icon: <ShieldAlert className="w-4 h-4 text-amber-400" />,
        run: onOpenCostInflation,
      },
      {
        id: 'bank',
        group: 'Katastar & Investicija',
        label: 'Dossier za banku (2-stranični PDF za kredit)',
        subtitle: 'Investicija, situacije za isplatu tranši i procijenjena vrijednost',
        shortcut: 'B',
        keywords: 'banka kredit dossier pdf transe elaborat',
        icon: <FileText className="w-4 h-4 text-emerald-400" />,
        run: onOpenBankDossier,
      },
      {
        id: 'landscanner',
        group: 'Katastar & Investicija',
        label: 'Zadar / HR Land Scanner — Automatski lovac na parcele',
        subtitle: 'Skeniraj zonu (Kožino, Diklo, Bibinje...) iz DGU katastra i rangiraj po dobiti i ROI-u',
        shortcut: 'Z',
        keywords: 'land scanner skener lovac parcele neizgradjene zona kozino diklo bibinje dgu roi dobit',
        icon: <Radar className="w-4 h-4 text-[#D4522E]" />,
        run: onOpenLandScanner,
      },
      {
        id: 'landscout',
        group: 'Katastar & Investicija',
        label: 'Land Scout — usporedi 3 potencijalna zemljišta',
        subtitle: 'Diklo vs. Bili Brig vs. Sukošan — koje zemljište kupiti?',
        shortcut: 'L',
        keywords: 'land scout zemljiste usporedba parcela kupiti',
        icon: <Scale className="w-4 h-4 text-[#D4522E]" />,
        run: onOpenLandScout,
      },
      {
        id: 'floorplan',
        group: 'Inženjering & 3D',
        label: 'Interaktivni 2D/3D tlocrt (Drag & Drop sobe)',
        subtitle: 'Pomicanje pregradnih zidova, otvora i namještaja uživo u 3D-u',
        shortcut: 'F',
        keywords: 'tlocrt 2d sobe zidovi prozori vrata namjestaj',
        icon: <Grid className="w-4 h-4 text-[#D4522E]" />,
        run: onOpenFloorplan,
      },
      {
        id: 'cutfill',
        group: 'Inženjering & 3D',
        label: 'Cut & Fill kalkulator (Iskop u zadarskom kršu & AB zidovi)',
        subtitle: 'Kubici kamena, pikamer/miniranje, nasip i potporni zidovi',
        shortcut: 'X',
        keywords: 'cut fill iskop krs kamen potporni zid kubici',
        icon: <Mountain className="w-4 h-4 text-[#D4522E]" />,
        run: onOpenCutAndFill,
      },
      {
        id: 'photo-studio-4k',
        group: 'Inženjering & 3D',
        label: 'Photo Studio 4K · Path-Tracing & Blender Cycles',
        subtitle: 'Studijska 4K fotografija s ogledalnim refleksijama bazena, stakla i mekim sjenama za PDF naslovnicu',
        shortcut: 'Q',
        keywords: 'photo studio 4k render path tracing blender cycles refleksije voda bazen staklo prospekt naslovnica',
        icon: <Camera className="w-4 h-4 text-[#D4522E]" />,
        run: onOpenPhotoStudio,
      },
      {
        id: 'video-tour',
        group: 'Inženjering & 3D',
        label: 'Automatski 3D Video Obilazak (360° / Dan→Noć Reels MP4)',
        subtitle: 'Snimi 10s video vile za Instagram Reels (9:16), WhatsApp ili Njuškalo (16:9)',
        keywords: 'video obilazak 360 turntable reels mp4 webm snimanje njuskalo',
        icon: <Film className="w-4 h-4 text-[#D4522E]" />,
        run: onOpenVideoTour,
      },
      {
        id: 'sun-heatmap',
        group: 'Inženjering & 3D',
        label: 'Sun-Hours Heatmap na 3D bazenu i terasi (Srpanj / Prosinac)',
        subtitle: 'Oboji pločice po satima direktnog sunca uz sjene kuće, pergole i OSM susjeda',
        keywords: 'sunce heatmap sjena bazen terasa srpanj prosinac sati sunca',
        icon: <Sun className="w-4 h-4 text-amber-400" />,
        run: onToggleSunHeatmap,
      },
      {
        id: 'xray-mep',
        group: 'Inženjering & 3D',
        label: '3D X-Ray Instalacije & Armatura (Podno, DT, Voda, Bio-jama, Solar)',
        subtitle: 'PEX-a petlje po sobama, vodovod, kanalizacija DN110/160, bio-pročišćivač i baterija',
        shortcut: '3',
        keywords: 'xray armatura mep instalacije podno grijanje dizalica topline vodovod odvodnja kanalizacija bio jama solar baterija',
        icon: <Layers className="w-4 h-4 text-sky-400" />,
        run: onOpenXrayMep,
      },
      {
        id: 'interior-configurator',
        group: 'Inženjering & 3D',
        label: 'Konfigurator interijera po sobama & Namještaj',
        subtitle: 'Mediteran / Japandi / Kamen & Orah · Kuhinja Otok vs. L · Stubište · Troškovnik',
        shortcut: 'I',
        keywords: 'interijer sobe namjestaj kuhinja otok kupaonica stubiste japandi mediteran rasvjeta kljuc u ruke',
        icon: <Sofa className="w-4 h-4 text-[#D4522E]" />,
        run: onOpenInteriorConfigurator,
      },
      {
        id: 'layers',
        group: 'Inženjering & 3D',
        label: '3D Layer Explorer (Eksplodirani presjek zida i krova)',
        subtitle: 'Klik na svaki sloj: debljina, U-vrijednost, točka rosišta, cijena',
        shortcut: 'K',
        keywords: 'slojevi presjek zida krova glaser rosiste u vrijednost',
        icon: <Layers className="w-4 h-4 text-[#D4522E]" />,
        run: onOpenLayerExplorer,
      },
      {
        id: 'optimizer',
        group: 'Inženjering & 3D',
        label: 'Pametni Optimizator troškova & ROI-a',
        subtitle: '1-klik scenariji (-15% troška uz A+ nZEB ili ROI > 22%)',
        shortcut: 'O',
        keywords: 'optimizator usteda roi cijena automatski',
        icon: <Sparkles className="w-4 h-4 text-[#D4522E]" />,
        run: onOpenOptimizer,
      },
      {
        id: 'compare',
        group: 'Inženjering & 3D',
        label: 'Usporedba Varijante A vs. Varijante B',
        subtitle: 'Porotherm vs. Ytong, PVC vs. ALU — cijena, grijanje, dB, povrat',
        shortcut: 'C',
        keywords: 'usporedba varijanta a b ytong porotherm pvc alu',
        icon: <ArrowLeftRight className="w-4 h-4 text-[#D4522E]" />,
        run: onOpenCompare,
      },
      {
        id: 'solar',
        group: 'Inženjering & 3D',
        label: 'Solarna elektrana + Baterija + EV punjač (Solar ROI Zadar)',
        subtitle: '1.450 kWh/kWp insolacija, FZOEU poticaji i godina povrata',
        shortcut: 'V',
        keywords: 'solar fotonapon paneli baterija ev punjac struja',
        icon: <Sun className="w-4 h-4 text-amber-400" />,
        run: onOpenSolarRoi,
      },
      {
        id: 'ar',
        group: 'Inženjering & 3D',
        label: 'Terenski AR mod (Kamera uživo na parceli)',
        subtitle: 'Postavi 3D vilu uživo na stvarnu parcelu preko kamere mobitela',
        shortcut: 'A',
        keywords: 'ar kamera mobitel teren uzivo parcela',
        icon: <Smartphone className="w-4 h-4 text-[#D4522E]" />,
        run: onOpenFieldAr,
      },
      {
        id: 'inspector',
        group: 'Inženjering & 3D',
        label: 'Otvori Inženjerski elaborat (Statika · Fizika · Troškovnik)',
        subtitle: 'Eurokod provjere, Glaser, stavke zadarskog troškovnika i PDF/DXF/GLB',
        shortcut: 'E',
        keywords: 'elaborat statika fizika troskovnik bom pdf glb dxf',
        icon: <SlidersHorizontal className="w-4 h-4 text-white/80" />,
        run: onOpenInspector,
      },
      {
        id: 'projects',
        group: 'Inženjering & 3D',
        label: 'Spremljeni projekti & JSON uvoz/izvoz',
        subtitle: 'Učitaj, dupliciraj ili izvezi svoj projekt',
        shortcut: 'S',
        keywords: 'projekti spremi ucitaj json arhiva',
        icon: <FolderOpen className="w-4 h-4 text-white/80" />,
        run: onOpenProjects,
      },
      {
        id: 'share',
        group: 'Inženjering & 3D',
        label: 'Podijeli projekt javnim linkom ili QR kodom',
        subtitle: 'Pošalji interaktivni 3D link investitoru ili kupcu',
        shortcut: 'P',
        keywords: 'podijeli link qr kod kupac prezentacija',
        icon: <Share2 className="w-4 h-4 text-[#D4522E]" />,
        run: onOpenShare,
      },
      {
        id: 'night',
        group: 'Atmosfera & Prikaz',
        label: 'Noćni LED render mod (21:30 + Bloom)',
        subtitle: 'Pali fasadnu LED rasvjetu, tirkizni bazen, komin žar i ulične stupiće',
        keywords: 'noc led rasvjeta bloom bazen vecer 21:30',
        icon: <Moon className="w-4 h-4 text-sky-400" />,
        run: () => onSetAtmosphere('night'),
      },
      {
        id: 'golden',
        group: 'Atmosfera & Prikaz',
        label: 'Zlatni sat (18:50 — Jadranski zalazak)',
        subtitle: 'Toplo nisko sunce za naslovnicu prospekta i oglasnik',
        keywords: 'zlatni sat zalazak sunce render golden hour',
        icon: <Sunset className="w-4 h-4 text-amber-400" />,
        run: () => onSetAtmosphere('golden'),
      },
      {
        id: 'day',
        group: 'Atmosfera & Prikaz',
        label: 'Jadranski dan (13:30 — Čisto sunce)',
        subtitle: 'Snažno dnevno svjetlo i kristalno plavo nebo',
        keywords: 'dan sunce dnevno svjetlo nebo',
        icon: <Sun className="w-4 h-4 text-yellow-400" />,
        run: () => onSetAtmosphere('day'),
      },
      {
        id: 'walk',
        group: 'Atmosfera & Prikaz',
        label: '3D Šetnja interijerom (First-Person WASD)',
        subtitle: 'Uđi u vilu i provjeri stvarni pogled kroz prozore i s balkona',
        shortcut: 'W',
        keywords: 'setnja first person wasd interijer pogled kroz prozor',
        icon: <Footprints className="w-4 h-4 text-[#D4522E]" />,
        run: onStartWalkthrough,
      },
      {
        id: 'preset_villa',
        group: 'Predlošci zgrada',
        label: 'Predložak: Urbana vila na padini (S+P+1 + bazen + kamen)',
        subtitle: 'Luksuzna jadranska vila s bazenom, pergolom i benkovačkim kamenom',
        keywords: 'vila jadranska bazen pergola zadar',
        icon: <Building2 className="w-4 h-4 text-[#D4522E]" />,
        run: () => onSelectPreset('villa'),
      },
      {
        id: 'preset_house',
        group: 'Predlošci zgrada',
        label: 'Predložak: Obiteljska kuća (P+1 + garaža)',
        subtitle: 'Klasična dvostrešna kuća s Porothermom i garažom',
        keywords: 'obiteljska kuca garaza dvostresni krov',
        icon: <Building2 className="w-4 h-4 text-white/75" />,
        run: () => onSelectPreset('house'),
      },
      {
        id: 'preset_apartment',
        group: 'Predlošci zgrada',
        label: 'Predložak: Višestambena zgrada (P+3 + stanovi + lift)',
        subtitle: 'Apartmanska / stambena novogradnja za investitore',
        keywords: 'zgrada stanovi apartmani lift podzemna garaza',
        icon: <Building2 className="w-4 h-4 text-white/75" />,
        run: () => onSelectPreset('apartment'),
      },
    ],
    [
      onOpenSiteMap,
      onOpenParcelAdvisor,
      onOpenSubdivision,
      onOpenTaxCalculator,
      onOpenZadarPermits,
      onOpenCashflow,
      onOpenBankDossier,
      onOpenLandScout,
      onOpenOptimizer,
      onOpenCompare,
      onOpenCutAndFill,
      onOpenLayerExplorer,
      onOpenInteriorConfigurator,
      onOpenFloorplan,
      onOpenFieldAr,
      onOpenSolarRoi,
      onOpenProjects,
      onOpenShare,
      onOpenInspector,
      onSelectPreset,
      onSetAtmosphere,
      onStartWalkthrough,
    ],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allActions;
    return allActions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.subtitle.toLowerCase().includes(q) ||
        a.keywords.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q),
    );
  }, [query, allActions]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  const execute = (action: CommandPaletteAction | undefined) => {
    if (!action) return;
    onClose();
    action.run();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#07080B]/70 backdrop-blur-sm flex items-start justify-center pt-[10vh] px-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[600px] rounded-[10px] bg-[#12151B] border border-white/15 shadow-[0_28px_80px_rgba(0,0,0,0.75)] overflow-hidden text-[#F4F5F7]"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setSelectedIdx((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setSelectedIdx((i) =>
              filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0,
            );
          } else if (e.key === 'Enter') {
            e.preventDefault();
            execute(filtered[selectedIdx]);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          }
        }}
      >
        {/* Search Bar */}
        <div className="px-4 py-3.5 border-b border-white/10 flex items-center gap-3">
          <Search className="w-4.5 h-4.5 text-[#D4522E] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Pretraži alate, poreze, parcelaciju, noćni LED, predloške..."
            className="flex-1 bg-transparent text-sm text-white placeholder:text-white/40 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-white/45 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results List */}
        <div className="max-h-[56vh] overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-white/45">
              Nema rezultata za „{query}”. Pokušaj npr. <em>porez</em>, <em>parcelacija</em>, <em>noć</em> ili <em>bazen</em>.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const active = idx === selectedIdx;
              const prevGroup = idx > 0 ? filtered[idx - 1].group : null;
              return (
                <React.Fragment key={item.id}>
                  {item.group !== prevGroup && (
                    <div className="px-2.5 pt-2 pb-1 text-[9.5px] font-mono uppercase tracking-[0.12em] text-white/40 font-semibold">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setSelectedIdx(idx)}
                    onClick={() => execute(item)}
                    className={`w-full px-3 py-2 rounded-[6px] text-left flex items-center justify-between gap-3 transition cursor-pointer ${
                      active
                        ? 'bg-[#D4522E]/20 border border-[#D4522E]/50 text-white'
                        : 'border border-transparent text-white/85 hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-7 h-7 rounded-[5px] bg-white/6 border border-white/10 flex items-center justify-center shrink-0">
                        {item.icon}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{item.label}</div>
                        <div className="text-[10.5px] text-white/50 truncate">{item.subtitle}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.shortcut && (
                        <kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[10px] text-white/75">
                          {item.shortcut}
                        </kbd>
                      )}
                      {active && <CornerDownLeft className="w-3.5 h-3.5 text-[#D4522E]" />}
                    </div>
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        {/* Footer Hint */}
        <div className="px-4 py-2 border-t border-white/10 bg-[#0B0D11] flex items-center justify-between text-[10px] font-mono text-white/40">
          <span>↑↓ navigacija · Enter pokreni · Esc zatvori</span>
          <span>STRUKTURA 3D · ⌘K</span>
        </div>
      </div>
    </div>
  );
};
