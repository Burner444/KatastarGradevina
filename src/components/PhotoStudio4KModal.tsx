import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Cloud,
  Code2,
  Copy,
  Download,
  Film,
  Image as ImageIcon,
  Layers,
  Moon,
  Play,
  Sparkles,
  Square,
  Sun,
  Sunset,
  UploadCloud,
  X,
} from 'lucide-react';
import { downloadDataUrlPng } from '../engine/exporters';
import {
  exportBuildingSceneToGlbBlob,
  generateBlenderCyclesScript,
  renderStudioPathTracedImage,
  STUDIO_CAMERA_PRESETS,
  STUDIO_LIGHTING_PRESETS,
  STUDIO_RESOLUTIONS,
  submitCloudCyclesRender,
  type StudioCameraPresetId,
  type StudioLightingPresetId,
  type StudioRenderConfig,
  type StudioRenderProgress,
  type StudioRenderResult,
  type StudioResolutionId,
} from '../scene/studioPathTracer';
import {
  record3DVideoTour,
  VIDEO_TOUR_MODES,
  type VideoAspectId,
  type VideoTourConfig,
  type VideoTourModeId,
  type VideoTourProgress,
  type VideoTourResult,
} from '../scene/videoTourRecorder';
import type {
  BuildingConfig,
  InspectionSettings,
  PhysicsReport,
  StructuralReport,
} from '../types/building';

interface PhotoStudio4KModalProps {
  config: BuildingConfig;
  structural: StructuralReport;
  physics: PhysicsReport;
  inspection: InspectionSettings;
  currentCameraPose?: { pos: [number, number, number]; target: [number, number, number] } | null;
  activeCoverPng?: string | null;
  initialTab?: 'gpu_pathtracer' | 'video_tour' | 'blender_cycles';
  onSetPdfCoverPng: (dataUrl: string | null) => void;
  onClose: () => void;
}

const CLOUD_ENDPOINT_KEY = 'struktura3d.cloudCyclesUrl';

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const PhotoStudio4KModal: React.FC<PhotoStudio4KModalProps> = ({
  config,
  structural,
  physics,
  inspection,
  currentCameraPose,
  activeCoverPng,
  initialTab = 'gpu_pathtracer',
  onSetPdfCoverPng,
  onClose,
}) => {
  const [studioTab, setStudioTab] = useState<'gpu_pathtracer' | 'video_tour' | 'blender_cycles'>(
    initialTab,
  );
  const [renderCfg, setRenderCfg] = useState<StudioRenderConfig>(() => ({
    lightingPreset: inspection.nightMode ? 'blue_hour_led' : 'golden_hour',
    cameraPreset: 'hero_pool',
    resolution: 'qhd_1440p',
    samples: 32,
    focalLengthMm: 28,
    exposure: 1.05,
    enableWaterMirror: true,
    enableSoftShadows: true,
    enableArchGrading: true,
    currentCameraPos: currentCameraPose?.pos,
    currentCameraTarget: currentCameraPose?.target,
  }));

  const [isRendering, setIsRendering] = useState(false);
  const [progress, setProgress] = useState<StudioRenderProgress | null>(null);
  const [history, setHistory] = useState<StudioRenderResult[]>([]);
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [coverSavedToast, setCoverSavedToast] = useState(false);

  // Blender Cycles / Cloud GPU state
  const [cloudUrl, setCloudUrl] = useState<string>(() => {
    try {
      return window.localStorage.getItem(CLOUD_ENDPOINT_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [cloudApiKey, setCloudApiKey] = useState('');
  const [cyclesBusy, setCyclesBusy] = useState(false);
  const [scriptCopied, setScriptCopied] = useState(false);

  // 3D Video Tour Recorder state (MP4 / WEBM Reels & Turntable)
  const [videoCfg, setVideoCfg] = useState<VideoTourConfig>({
    mode: 'day_to_night_led',
    aspect: 'landscape_16_9',
    durationSec: 10,
    fps: 30,
    includeWatermark: true,
  });
  const [isRecordingVideo, setIsRecordingVideo] = useState(false);
  const [videoProgress, setVideoProgress] = useState<VideoTourProgress | null>(null);
  const [videoResult, setVideoResult] = useState<VideoTourResult | null>(null);
  const videoAbortRef = useRef<AbortController | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      videoAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (videoResult?.objectUrl) {
        URL.revokeObjectURL(videoResult.objectUrl);
      }
    };
  }, [videoResult]);

  const totalHeightEst = useMemo(
    () => config.floors * (config.floorHeightM + config.slabThicknessMm / 1000) + 1.8,
    [config.floors, config.floorHeightM, config.slabThicknessMm],
  );

  const slugName = useMemo(
    () =>
      (config.projectName || 'struktura-3d')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'struktura-3d',
    [config.projectName],
  );

  const cyclesScript = useMemo(
    () =>
      generateBlenderCyclesScript(
        config,
        renderCfg,
        totalHeightEst,
        `${slugName}.glb`,
        `${slugName}_4k_cycles.png`,
      ),
    [config, renderCfg, totalHeightEst, slugName],
  );

  const activeResult = history[selectedIdx] ?? null;
  const previewSrc = isRendering
    ? progress?.previewDataUrl ?? activeResult?.dataUrl ?? null
    : activeResult?.dataUrl ?? null;

  const patchCfg = (p: Partial<StudioRenderConfig>) =>
    setRenderCfg((prev) => ({ ...prev, ...p }));

  const handleStartGpuRender = async () => {
    if (isRendering) {
      abortRef.current?.abort();
      return;
    }

    setErrorMsg(null);
    setIsRendering(true);
    setProgress({
      sample: 0,
      totalSamples: renderCfg.samples,
      phaseLabel: 'Pokrećem GPU Path-Tracing...',
      elapsedMs: 0,
    });

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await renderStudioPathTracedImage(
        config,
        structural,
        physics,
        inspection,
        {
          ...renderCfg,
          currentCameraPos: currentCameraPose?.pos,
          currentCameraTarget: currentCameraPose?.target,
        },
        (p) => setProgress(p),
        controller.signal,
      );
      setHistory((prev) => [result, ...prev].slice(0, 6));
      setSelectedIdx(0);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Greška pri 4K renderiranju.';
      if (!msg.includes('prekinut')) {
        setErrorMsg(msg);
      }
    } finally {
      setIsRendering(false);
      abortRef.current = null;
    }
  };

  const handleDownloadBlenderBundle = async () => {
    setCyclesBusy(true);
    setErrorMsg(null);
    try {
      const glbBlob = await exportBuildingSceneToGlbBlob(config, structural, physics, inspection);
      downloadBlob(glbBlob, `${slugName}.glb`);
      const pyBlob = new Blob([cyclesScript], { type: 'text/x-python;charset=utf-8' });
      downloadBlob(pyBlob, `render_cycles_4k.py`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Izvoz .GLB paketa nije uspio.');
    } finally {
      setCyclesBusy(false);
    }
  };

  const handleSubmitCloudCycles = async () => {
    if (!cloudUrl.trim()) {
      setErrorMsg('Unesi URL svog Cloud Blender Cycles GPU servera (npr. RunPod / Modal / lokalni API).');
      return;
    }
    try {
      window.localStorage.setItem(CLOUD_ENDPOINT_KEY, cloudUrl.trim());
    } catch {
      // ignore
    }
    setCyclesBusy(true);
    setErrorMsg(null);
    const t0 = performance.now();
    try {
      const glbBlob = await exportBuildingSceneToGlbBlob(config, structural, physics, inspection);
      const dataUrl = await submitCloudCyclesRender(
        cloudUrl,
        cloudApiKey,
        glbBlob,
        cyclesScript,
        renderCfg,
      );
      const resSpec = STUDIO_RESOLUTIONS[renderCfg.resolution];
      const cloudRes: StudioRenderResult = {
        dataUrl,
        width: resSpec.width,
        height: resSpec.height,
        samples: 256,
        renderTimeMs: Math.round(performance.now() - t0),
        engineLabel: 'Blender Cycles Cloud GPU (256 Samples · OpenImageDenoise · AgX)',
        lightingPreset: renderCfg.lightingPreset,
        cameraPreset: renderCfg.cameraPreset,
      };
      setHistory((prev) => [cloudRes, ...prev].slice(0, 6));
      setSelectedIdx(0);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cloud Cycles zahtjev nije uspio.');
    } finally {
      setCyclesBusy(false);
    }
  };

  const handleApplyAsPdfCover = () => {
    if (!activeResult) return;
    onSetPdfCoverPng(activeResult.dataUrl);
    setCoverSavedToast(true);
    window.setTimeout(() => setCoverSavedToast(false), 3200);
  };

  const handleStartVideoRecording = async () => {
    if (isRecordingVideo) {
      videoAbortRef.current?.abort();
      return;
    }
    setErrorMsg(null);
    setIsRecordingVideo(true);
    setVideoProgress({
      frame: 0,
      totalFrames: videoCfg.durationSec * videoCfg.fps,
      elapsedSec: 0,
      durationSec: videoCfg.durationSec,
      pct: 0,
      phaseLabel: 'Pripremam 3D kameru i filmski krug...',
    });
    const ctrl = new AbortController();
    videoAbortRef.current = ctrl;
    try {
      const res = await record3DVideoTour(
        config,
        structural,
        physics,
        inspection,
        videoCfg,
        (p) => setVideoProgress(p),
        ctrl.signal,
      );
      setVideoResult((prev) => {
        if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
        return res;
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Snimanje 3D videa nije uspjelo.';
      if (!msg.includes('prekinuto')) setErrorMsg(msg);
    } finally {
      setIsRecordingVideo(false);
      videoAbortRef.current = null;
    }
  };

  const lightingIcons: Record<StudioLightingPresetId, React.ReactNode> = {
    golden_hour: <Sunset className="w-3.5 h-3.5 text-[#D4522E]" />,
    adriatic_noon: <Sun className="w-3.5 h-3.5 text-amber-400" />,
    blue_hour_led: <Moon className="w-3.5 h-3.5 text-sky-400" />,
    archdaily_overcast: <Cloud className="w-3.5 h-3.5 text-slate-400" />,
  };

  const pct =
    progress && progress.totalSamples > 0
      ? Math.round((progress.sample / progress.totalSamples) * 100)
      : 0;

  return (
    <div className="fixed inset-0 z-50 bg-[#07080B]/75 backdrop-blur-[4px] flex items-center justify-center p-2.5 sm:p-5">
      <div className="w-full max-w-[1320px] h-[93vh] max-h-[900px] bg-[#FAF9F6] border border-[#141413]/15 rounded-[6px] shadow-[0_32px_90px_rgba(0,0,0,0.45)] flex flex-col overflow-hidden text-[#141413]">
        {/* HEADER */}
        <div className="px-5 py-3.5 border-b border-[#141413]/10 bg-[#F6F5F1] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-[4px] bg-[#141413] text-[#F6F5F1] flex items-center justify-center shrink-0">
              <Camera className="w-4 h-4 text-[#D4522E]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-[15px] font-bold tracking-[-0.015em] truncate">
                Photo Studio 4K · Path-Tracing &amp; Blender Cycles
              </h2>
              <p className="text-[11px] text-[#53524D] truncate">
                {config.projectName} · Ogledalne refleksije bazena, stakla i meke sjene — spremno za naslovnicu PDF prospekta
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeCoverPng && (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] bg-[#1B6B40]/12 text-[#1B6B40] text-[10.5px] font-mono font-medium">
                <Check className="w-3 h-3" />
                4K naslovnica aktivna za PDF
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-[4px] flex items-center justify-center text-[#53524D] hover:text-[#141413] hover:bg-[#141413]/8 transition cursor-pointer"
              title="Zatvori (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* MAIN SPLIT BODY */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* LEFT: 4K STUDIO PREVIEW STAGE */}
          <div className="flex-1 min-h-[280px] bg-[#0B0D12] relative flex flex-col overflow-hidden">
            <div className="flex-1 relative flex items-center justify-center p-4 overflow-hidden">
              {studioTab === 'video_tour' && videoResult ? (
                <video
                  key={videoResult.objectUrl}
                  src={videoResult.objectUrl}
                  controls
                  autoPlay
                  loop
                  playsInline
                  className="max-w-full max-h-full rounded-[4px] shadow-[0_20px_60px_rgba(0,0,0,0.65)] border border-white/10"
                />
              ) : previewSrc && studioTab !== 'video_tour' ? (
                <img
                  src={previewSrc}
                  alt="4K Path-Traced Architectural Render"
                  className="max-w-full max-h-full object-contain rounded-[4px] shadow-[0_20px_60px_rgba(0,0,0,0.65)] border border-white/10"
                />
              ) : studioTab === 'video_tour' ? (
                <div className="max-w-md text-center space-y-3 px-6">
                  <div className="w-14 h-14 mx-auto rounded-full bg-[#D4522E]/15 border border-[#D4522E]/40 flex items-center justify-center">
                    <Film className="w-6 h-6 text-[#D4522E]" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-white">
                    Automatski 3D Video Obilazak (.MP4 / .WEBM)
                  </h3>
                  <p className="text-xs text-white/60 leading-relaxed">
                    Jednim klikom snimi glatki 360° obilazak vile ili filmski prijelaz{' '}
                    <strong className="text-white/90">Dan → Zlatni sat → Noćni LED</strong> spreman za Instagram Reels (9:16), WhatsApp ili Njuškalo (16:9).
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleStartVideoRecording()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[5px] bg-[#D4522E] hover:bg-[#B8421E] text-white font-display text-xs font-semibold shadow-lg transition cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Snimi {videoCfg.durationSec}s 3D Video
                  </button>
                </div>
              ) : (
                <div className="max-w-md text-center space-y-3 px-6">
                  <div className="w-14 h-14 mx-auto rounded-full bg-[#D4522E]/15 border border-[#D4522E]/40 flex items-center justify-center">
                    <Sparkles className="w-6 h-6 text-[#D4522E]" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-white">
                    Studijska 4K fotografija u 1 klik
                  </h3>
                  <p className="text-xs text-white/60 leading-relaxed">
                    Odaberi osvjetljenje (npr. <strong className="text-white/90">Zlatni sat 18:50</strong> ili{' '}
                    <strong className="text-white/90">Plavi sat &amp; Noćni LED</strong>), kut kamere i pokreni progresivni GPU Path-Tracing s pravim ogledalnim refleksijama bazena i mekim sjenama.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleStartGpuRender()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[5px] bg-[#D4522E] hover:bg-[#B8421E] text-white font-display text-xs font-semibold shadow-lg transition cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Pokreni 1-Klik Path-Tracing Render
                  </button>
                </div>
              )}

              {/* Live Video Recording Overlay */}
              {isRecordingVideo && videoProgress && (
                <div className="absolute bottom-4 left-4 right-4 max-w-lg mx-auto rounded-[6px] bg-[#0E1015]/92 backdrop-blur-md border border-[#D4522E]/45 px-4 py-3 text-white shadow-2xl space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className="text-white/90 flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                      {videoProgress.phaseLabel}
                    </span>
                    <span className="text-[#D4522E] font-semibold">
                      {videoProgress.elapsedSec.toFixed(1)}s / {videoProgress.durationSec}s ({videoProgress.pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#D4522E] to-amber-400 transition-all duration-150"
                      style={{ width: `${Math.max(4, videoProgress.pct)}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Live Progressive Accumulation Overlay */}
              {isRendering && progress && (
                <div className="absolute bottom-4 left-4 right-4 max-w-lg mx-auto rounded-[6px] bg-[#0E1015]/90 backdrop-blur-md border border-white/15 px-4 py-3 text-white shadow-2xl space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className="text-white/90 flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-[#D4522E] animate-pulse" />
                      {progress.phaseLabel}
                    </span>
                    <span className="text-[#D4522E] font-semibold">
                      {pct}% · {(progress.elapsedMs / 1000).toFixed(1)}s
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#D4522E] to-amber-400 transition-all duration-150"
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Finished Telemetry Badge */}
              {!isRendering && activeResult && (
                <div className="absolute top-3 left-3 px-2.5 py-1 rounded-[4px] bg-[#0B0D12]/80 backdrop-blur-md border border-white/15 text-[10px] font-mono text-white/85 flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  <span>
                    {activeResult.width}×{activeResult.height} PNG
                  </span>
                  <span className="text-white/40">·</span>
                  <span>{activeResult.samples}× uzoraka</span>
                  <span className="text-white/40">·</span>
                  <span>{(activeResult.renderTimeMs / 1000).toFixed(1)}s</span>
                </div>
              )}
            </div>

            {/* Bottom Action & Session Gallery Strip */}
            <div className="px-4 py-3 bg-[#10131A] border-t border-white/10 flex flex-wrap items-center justify-between gap-2.5">
              {/* Session Thumbnail History */}
              <div className="flex items-center gap-2 overflow-x-auto">
                {history.length === 0 ? (
                  <span className="text-[11px] font-mono text-white/40">
                    Galerija rendera ove sesije pojavit će se ovdje
                  </span>
                ) : (
                  history.map((item, idx) => (
                    <button
                      key={`${item.renderTimeMs}-${idx}`}
                      type="button"
                      onClick={() => setSelectedIdx(idx)}
                      className={`relative w-16 h-10 rounded-[3px] overflow-hidden border transition shrink-0 cursor-pointer ${
                        idx === selectedIdx
                          ? 'border-[#D4522E] ring-1 ring-[#D4522E]'
                          : 'border-white/15 opacity-65 hover:opacity-100'
                      }`}
                      title={`${STUDIO_LIGHTING_PRESETS[item.lightingPreset].label} (${item.width}×${item.height})`}
                    >
                      <img src={item.dataUrl} alt="" className="w-full h-full object-cover" />
                    </button>
                  ))
                )}
              </div>

              {/* Action Buttons for Active Render / Video */}
              <div className="flex flex-wrap items-center gap-2">
                {studioTab === 'video_tour' && videoResult && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadBlob(
                        videoResult.blob,
                        `${slugName}-${videoResult.mode}-${videoResult.aspect}.${videoResult.extension}`,
                      )
                    }
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-[4px] bg-[#D4522E] hover:bg-[#B8421E] text-white text-xs font-semibold transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Preuzmi Video (.{videoResult.extension.toUpperCase()} · {(videoResult.sizeBytes / (1024 * 1024)).toFixed(1)} MB)
                  </button>
                )}
                {studioTab !== 'video_tour' && activeResult && (
                  <>
                    <button
                      type="button"
                      onClick={handleApplyAsPdfCover}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] border text-xs font-medium transition cursor-pointer ${
                        coverSavedToast
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'bg-white/10 hover:bg-white/18 border-white/20 text-white'
                      }`}
                      title="Automatski koristi ovaj 4K render na naslovnici PDF elaborata, Bankovnog dossiera i Prospekta stana"
                    >
                      {coverSavedToast ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <ImageIcon className="w-3.5 h-3.5 text-[#D4522E]" />
                      )}
                      {coverSavedToast ? 'Postavljeno za PDF!' : 'Postavi kao PDF naslovnicu'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadDataUrlPng(
                          activeResult.dataUrl,
                          config.projectName,
                          `studio-${activeResult.lightingPreset}-${activeResult.width}x${activeResult.height}`,
                        )
                      }
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] bg-[#D4522E] hover:bg-[#B8421E] text-white text-xs font-semibold transition cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Preuzmi {activeResult.width >= 3840 ? '4K' : activeResult.width >= 2560 ? '2K' : 'FHD'} PNG
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT: PORSCHE STUDIO CONTROLS PANEL */}
          <aside className="w-full lg:w-[390px] xl:w-[415px] shrink-0 border-t lg:border-t-0 lg:border-l border-[#141413]/12 bg-[#FAF9F6] flex flex-col overflow-hidden">
            {/* Engine Mode Tabs */}
            <div className="p-3 border-b border-[#141413]/10 bg-[#F6F5F1]">
              <div className="grid grid-cols-3 p-0.5 rounded-[4px] bg-[#141413]/8 border border-[#141413]/10 text-[10.5px]">
                <button
                  type="button"
                  onClick={() => setStudioTab('gpu_pathtracer')}
                  className={`py-1.5 rounded-[3px] font-medium flex items-center justify-center gap-1 transition cursor-pointer ${
                    studioTab === 'gpu_pathtracer'
                      ? 'bg-[#141413] text-[#F6F5F1]'
                      : 'text-[#53524D] hover:text-[#141413]'
                  }`}
                >
                  <Sparkles className="w-3 h-3 text-[#D4522E]" />
                  4K Foto
                </button>
                <button
                  type="button"
                  onClick={() => setStudioTab('video_tour')}
                  className={`py-1.5 rounded-[3px] font-medium flex items-center justify-center gap-1 transition cursor-pointer ${
                    studioTab === 'video_tour'
                      ? 'bg-[#141413] text-[#F6F5F1]'
                      : 'text-[#53524D] hover:text-[#141413]'
                  }`}
                >
                  <Film className="w-3 h-3 text-[#D4522E]" />
                  3D Video
                </button>
                <button
                  type="button"
                  onClick={() => setStudioTab('blender_cycles')}
                  className={`py-1.5 rounded-[3px] font-medium flex items-center justify-center gap-1 transition cursor-pointer ${
                    studioTab === 'blender_cycles'
                      ? 'bg-[#141413] text-[#F6F5F1]'
                      : 'text-[#53524D] hover:text-[#141413]'
                  }`}
                >
                  <Layers className="w-3 h-3 text-[#D4522E]" />
                  Cycles
                </button>
              </div>
            </div>

            {/* Scrollable Controls */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
              {errorMsg && (
                <div className="p-2.5 rounded-[4px] bg-[#C83E2B]/12 border border-[#C83E2B]/35 text-[#C83E2B] text-[11px]">
                  {errorMsg}
                </div>
              )}

              {/* 3D VIDEO TOUR CONTROLS */}
              {studioTab === 'video_tour' ? (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold">
                      01 · Scenarij kretanja kamere
                    </div>
                    <div className="space-y-1.5">
                      {VIDEO_TOUR_MODES.map((m) => {
                        const active = videoCfg.mode === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() =>
                              setVideoCfg((v) => ({ ...v, mode: m.id as VideoTourModeId }))
                            }
                            className={`w-full p-2.5 rounded-[5px] border text-left transition cursor-pointer ${
                              active
                                ? 'border-[#D4522E] bg-[#D4522E]/[0.08]'
                                : 'border-[#141413]/12 bg-[#FCFBF8] hover:border-[#141413]/35'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 font-semibold text-[#141413]">
                              <span>{m.label}</span>
                              {active && <Check className="w-3.5 h-3.5 text-[#D4522E]" />}
                            </div>
                            <p className="text-[10.5px] text-[#7A7972] mt-0.5">{m.desc}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold">
                      02 · Format kadra (Njuškalo vs. Reels)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'landscape_16_9', title: '16:9 Njuškalo / Web', sub: '1280 × 720 · 30 fps' },
                          { id: 'reels_9_16', title: '9:16 Reels / WhatsApp', sub: '720 × 1280 · Vertikalno' },
                        ] as { id: VideoAspectId; title: string; sub: string }[]
                      ).map((fmt) => (
                        <button
                          key={fmt.id}
                          type="button"
                          onClick={() => setVideoCfg((v) => ({ ...v, aspect: fmt.id }))}
                          className={`p-2.5 rounded-[5px] border text-left transition cursor-pointer ${
                            videoCfg.aspect === fmt.id
                              ? 'border-[#D4522E] bg-[#D4522E]/[0.08]'
                              : 'border-[#141413]/12 bg-[#FCFBF8]'
                          }`}
                        >
                          <div className="font-semibold text-[11px] text-[#141413]">{fmt.title}</div>
                          <div className="text-[9.5px] font-mono text-[#7A7972]">{fmt.sub}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-[#53524D]">Trajanje videa</span>
                      <div className="flex items-center gap-1 font-mono text-[10.5px]">
                        {([8, 10, 12] as const).map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() => setVideoCfg((v) => ({ ...v, durationSec: sec }))}
                            className={`px-2.5 py-0.5 rounded-[3px] border cursor-pointer transition ${
                              videoCfg.durationSec === sec
                                ? 'bg-[#141413] text-[#F6F5F1] border-[#141413]'
                                : 'bg-[#FCFBF8] text-[#53524D] border-[#141413]/15'
                            }`}
                          >
                            {sec}s
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-[11px] text-[#53524D] cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={videoCfg.includeWatermark}
                        onChange={(e) =>
                          setVideoCfg((v) => ({ ...v, includeWatermark: e.target.checked }))
                        }
                        className="accent-[#D4522E]"
                      />
                      <span>Ugradi naslov vile, m² i lokaciju (Cinema potpis)</span>
                    </label>
                  </div>
                </div>
              ) : (
                <>
              {/* 1. LIGHTING PRESETS */}
              <div className="space-y-2">
                <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold">
                  01 · Atmosfera &amp; Osvjetljenje
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {(Object.keys(STUDIO_LIGHTING_PRESETS) as StudioLightingPresetId[]).map((id) => {
                    const spec = STUDIO_LIGHTING_PRESETS[id];
                    const active = renderCfg.lightingPreset === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => patchCfg({ lightingPreset: id })}
                        className={`p-2.5 rounded-[5px] border text-left transition cursor-pointer ${
                          active
                            ? 'border-[#D4522E] bg-[#D4522E]/[0.08]'
                            : 'border-[#141413]/12 bg-[#FCFBF8] hover:border-[#141413]/35'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-2 font-semibold text-[#141413]">
                            {lightingIcons[id]}
                            {spec.label}
                          </span>
                          {active && <Check className="w-3.5 h-3.5 text-[#D4522E]" />}
                        </div>
                        <p className="text-[10.5px] text-[#7A7972] mt-0.5 leading-snug">
                          {spec.subtitle}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. CAMERA ANGLE PRESETS */}
              <div className="space-y-2">
                <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold">
                  02 · Kut kamere &amp; Objektiv
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {STUDIO_CAMERA_PRESETS.map((cam) => {
                    const disabled = cam.id === 'current_view' && !currentCameraPose;
                    const active = renderCfg.cameraPreset === cam.id;
                    return (
                      <button
                        key={cam.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => patchCfg({ cameraPreset: cam.id as StudioCameraPresetId })}
                        className={`p-2 rounded-[4px] border text-left transition ${
                          disabled
                            ? 'opacity-40 cursor-not-allowed border-[#141413]/10'
                            : active
                              ? 'border-[#D4522E] bg-[#D4522E]/[0.08] cursor-pointer'
                              : 'border-[#141413]/12 bg-[#FCFBF8] hover:border-[#141413]/35 cursor-pointer'
                        }`}
                      >
                        <div className="font-semibold text-[11px] text-[#141413] truncate">
                          {cam.label}
                        </div>
                        <div className="text-[9.5px] text-[#7A7972] truncate">{cam.desc}</div>
                      </button>
                    );
                  })}
                </div>

                {/* Lens Focal Length & Exposure */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <div className="flex justify-between text-[10px] font-mono text-[#7A7972]">
                      <span>Objektiv</span>
                      <span className="text-[#141413] font-semibold">{renderCfg.focalLengthMm} mm</span>
                    </div>
                    <input
                      type="range"
                      min={22}
                      max={50}
                      step={2}
                      value={renderCfg.focalLengthMm}
                      onChange={(e) => patchCfg({ focalLengthMm: Number(e.target.value) })}
                      className="w-full accent-[#D4522E] cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] font-mono text-[#7A7972]">
                      <span>Ekspozicija</span>
                      <span className="text-[#141413] font-semibold">
                        {renderCfg.exposure.toFixed(2)} EV
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.8}
                      max={1.4}
                      step={0.05}
                      value={renderCfg.exposure}
                      onChange={(e) => patchCfg({ exposure: Number(e.target.value) })}
                      className="w-full accent-[#D4522E] cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              {/* 3. RESOLUTION & QUALITY */}
              <div className="space-y-2">
                <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#7A7972] font-semibold">
                  03 · Rezolucija &amp; Kvaliteta
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(Object.keys(STUDIO_RESOLUTIONS) as StudioResolutionId[]).map((rid) => {
                    const spec = STUDIO_RESOLUTIONS[rid];
                    const active = renderCfg.resolution === rid;
                    return (
                      <button
                        key={rid}
                        type="button"
                        onClick={() => patchCfg({ resolution: rid })}
                        className={`p-2 rounded-[4px] border text-center transition cursor-pointer ${
                          active
                            ? 'border-[#D4522E] bg-[#D4522E]/[0.09]'
                            : 'border-[#141413]/12 bg-[#FCFBF8] hover:border-[#141413]/35'
                        }`}
                      >
                        <div className="font-display font-bold text-[11.5px] text-[#141413]">
                          {rid === 'uhd_4k' ? '4K UHD' : rid === 'qhd_1440p' ? '2K QHD' : 'Full HD'}
                        </div>
                        <div className="text-[9.5px] font-mono text-[#7A7972]">
                          {spec.width}×{spec.height}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {studioTab === 'gpu_pathtracer' && (
                  <>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-[#53524D]">Broj uzoraka (AA + Meke sjene)</span>
                      <div className="flex items-center gap-1 font-mono text-[10.5px]">
                        {([16, 32, 48] as const).map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => patchCfg({ samples: s })}
                            className={`px-2 py-0.5 rounded-[3px] border cursor-pointer transition ${
                              renderCfg.samples === s
                                ? 'bg-[#141413] text-[#F6F5F1] border-[#141413]'
                                : 'bg-[#FCFBF8] text-[#53524D] border-[#141413]/15'
                            }`}
                          >
                            {s}×
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-1 text-[11px] text-[#53524D]">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={renderCfg.enableWaterMirror}
                          onChange={(e) => patchCfg({ enableWaterMirror: e.target.checked })}
                          className="accent-[#D4522E]"
                        />
                        <span>Prava ogledalna refleksija bazena (Planar Reflector)</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={renderCfg.enableSoftShadows}
                          onChange={(e) => patchCfg({ enableSoftShadows: e.target.checked })}
                          className="accent-[#D4522E]"
                        />
                        <span>Meke penumbra sjene (Stochastic Area Sun 4K)</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={renderCfg.enableArchGrading}
                          onChange={(e) => patchCfg({ enableArchGrading: e.target.checked })}
                          className="accent-[#D4522E]"
                        />
                        <span>ACES Filmic tone mapping + fotografski bloom</span>
                      </label>
                    </div>
                  </>
                )}
              </div>

              {/* BLENDER CYCLES / CLOUD TAB EXTRA CONTROLS */}
              {studioTab === 'blender_cycles' && (
                <div className="space-y-3 pt-2 border-t border-[#141413]/10">
                  <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10.5px] font-mono uppercase tracking-[0.06em] font-semibold text-[#141413] flex items-center gap-1.5">
                        <Code2 className="w-3.5 h-3.5 text-[#D4522E]" />
                        Blender 4.x Cycles GPU (Mac M4 Metal / OptiX)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(cyclesScript);
                          setScriptCopied(true);
                          window.setTimeout(() => setScriptCopied(false), 2000);
                        }}
                        className="text-[10px] font-mono text-[#D4522E] hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        {scriptCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {scriptCopied ? 'Kopirano' : 'Kopiraj .py'}
                      </button>
                    </div>
                    <p className="text-[10.5px] text-[#53524D] leading-snug">
                      Skida <strong>{slugName}.glb</strong> + gotovu <strong>render_cycles_4k.py</strong> skriptu (Nishita Zadar nebo, IOR 1.52 staklo, 256 uzoraka, OpenImageDenoise, AgX).
                    </p>
                    <div className="px-2.5 py-1.5 rounded bg-[#141413] text-[#F6F5F1] font-mono text-[10px] overflow-x-auto">
                      blender --background --python render_cycles_4k.py
                    </div>
                    <button
                      type="button"
                      disabled={cyclesBusy}
                      onClick={() => void handleDownloadBlenderBundle()}
                      className="w-full py-2 rounded-[4px] bg-[#141413] hover:bg-[#2b2a28] text-[#F6F5F1] text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5 text-[#D4522E]" />
                      {cyclesBusy ? 'Izvozim .GLB...' : 'Preuzmi .GLB + Cycles 4K skriptu'}
                    </button>
                  </div>

                  {/* Optional Cloud Cycles GPU Webhook */}
                  <div className="p-3 rounded-[5px] bg-[#F6F5F1] border border-[#141413]/10 space-y-2">
                    <div className="text-[10.5px] font-mono uppercase tracking-[0.06em] font-semibold text-[#141413] flex items-center gap-1.5">
                      <UploadCloud className="w-3.5 h-3.5 text-[#D4522E]" />
                      Cloud GPU Render Server (RunPod / Modal / API)
                    </div>
                    <input
                      type="url"
                      placeholder="https://api.tvoj-gpu-server.com/render-cycles"
                      value={cloudUrl}
                      onChange={(e) => setCloudUrl(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] font-mono text-[11px]"
                    />
                    <input
                      type="password"
                      placeholder="Bearer API ključ (opcionalno)"
                      value={cloudApiKey}
                      onChange={(e) => setCloudApiKey(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-[4px] border border-[#141413]/15 bg-[#FCFBF8] font-mono text-[11px]"
                    />
                    <button
                      type="button"
                      disabled={cyclesBusy || !cloudUrl.trim()}
                      onClick={() => void handleSubmitCloudCycles()}
                      className="w-full py-2 rounded-[4px] border border-[#D4522E] text-[#D4522E] hover:bg-[#D4522E] hover:text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-45"
                    >
                      <Cloud className="w-3.5 h-3.5" />
                      {cyclesBusy ? 'Šaljem scenu na Cloud GPU...' : 'Pošalji scenu na Cloud Cycles 4K'}
                    </button>
                  </div>
                </div>
              )}
                </>
              )}
            </div>

            {/* Sticky Render Action Footer */}
            <div className="p-3.5 border-t border-[#141413]/10 bg-[#F6F5F1] space-y-2">
              {studioTab === 'video_tour' ? (
                <button
                  type="button"
                  onClick={() => void handleStartVideoRecording()}
                  className={`w-full py-2.5 px-4 rounded-[5px] font-display text-xs font-bold tracking-[0.02em] flex items-center justify-center gap-2 transition cursor-pointer shadow-md ${
                    isRecordingVideo
                      ? 'bg-[#C83E2B] hover:bg-[#a93222] text-white'
                      : 'bg-[#D4522E] hover:bg-[#B8421E] text-white'
                  }`}
                >
                  {isRecordingVideo ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current" />
                      Prekini snimanje ({videoProgress?.pct ?? 0}%)
                    </>
                  ) : (
                    <>
                      <Film className="w-3.5 h-3.5" />
                      Snimi {videoCfg.durationSec}s 3D Video ({videoCfg.aspect === 'reels_9_16' ? '9:16 Reels' : '16:9 HD'})
                    </>
                  )}
                </button>
              ) : studioTab === 'gpu_pathtracer' ? (
                <button
                  type="button"
                  onClick={() => void handleStartGpuRender()}
                  className={`w-full py-2.5 px-4 rounded-[5px] font-display text-xs font-bold tracking-[0.02em] flex items-center justify-center gap-2 transition cursor-pointer shadow-md ${
                    isRendering
                      ? 'bg-[#C83E2B] hover:bg-[#a93222] text-white'
                      : 'bg-[#D4522E] hover:bg-[#B8421E] text-white'
                  }`}
                >
                  {isRendering ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current" />
                      Prekini render ({pct}%)
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      Renderiraj {STUDIO_RESOLUTIONS[renderCfg.resolution].id === 'uhd_4k' ? '4K UHD' : STUDIO_RESOLUTIONS[renderCfg.resolution].id === 'qhd_1440p' ? '2K QHD' : 'Full HD'} ({renderCfg.samples}× Path-Trace)
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleDownloadBlenderBundle()}
                  disabled={cyclesBusy}
                  className="w-full py-2.5 px-4 rounded-[5px] bg-[#D4522E] hover:bg-[#B8421E] text-white font-display text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Preuzmi Blender Cycles 4K Paket (.GLB + .PY)
                </button>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};
