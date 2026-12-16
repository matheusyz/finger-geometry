import { useCallback, useEffect, useRef, useState } from "react";
import type { HandLandmarker } from "@mediapipe/tasks-vision";
import {
  BookmarkPlus,
  Camera,
  Check,
  Copy,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Maximize2,
  Monitor,
  Pause,
  Play,
  Trash2,
} from "lucide-react";
import {
  analyzePointsLocally,
  EMPTY_ANALYSIS,
  extractExtendedFingertips,
  PointSmoother,
} from "./geometryMath";
import { createHandLandmarker, drawGeometryOverlay } from "./geometryRenderer";
import type {
  LandmarkPoint,
  SavedMeasurement,
  ShapeAnalysisResult,
  VideoSourceMode,
} from "./types";

const UI_SYNC_INTERVAL_MS = 50;

function formatElapsed(totalSeconds: number): string {
  const m = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const s = String(totalSeconds % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export default function App() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const smootherRef = useRef<PointSmoother>(new PointSmoother(0.4));
  const lastUiSyncRef = useRef<number>(0);
  const sessionStartRef = useRef<number>(Date.now());

  const [modelStatus, setModelStatus] = useState<"loading" | "ready" | "error">("loading");
  const [modelError, setModelError] = useState<string | null>(null);
  const [sourceMode, setSourceMode] = useState<VideoSourceMode>("webcam");
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [streamActive, setStreamActive] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [mirrorWebcam, setMirrorWebcam] = useState(true);

  const [analysis, setAnalysis] = useState<ShapeAnalysisResult>(EMPTY_ANALYSIS);
  const [saved, setSaved] = useState<SavedMeasurement[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setModelStatus("loading");
    createHandLandmarker()
      .then((lm) => {
        if (cancelled) {
          lm.close();
          return;
        }
        landmarkerRef.current = lm;
        setModelStatus("ready");
      })
      .catch((err) => {
        if (!cancelled) {
          setModelStatus("error");
          setModelError(err instanceof Error ? err.message : "Erro ao carregar MediaPipe.");
        }
      });

    return () => {
      cancelled = true;
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
    };
  }, []);

  const loadCameras = useCallback(async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter((d) => d.kind === "videoinput");
      setVideoDevices(cams);
      if (cams.length > 0 && !selectedDeviceId) {
        setSelectedDeviceId(cams[0].deviceId);
      }
    } catch {
      return;
    }
  }, [selectedDeviceId]);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setStreamActive(false);
  }, []);

  const startWebcam = useCallback(
    async (deviceId?: string) => {
      stopStream();
      setStreamError(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            deviceId: deviceId ? { exact: deviceId } : undefined,
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 60 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setSourceMode("webcam");
        setStreamActive(true);
        await loadCameras();
      } catch (err) {
        setStreamError(err instanceof Error ? err.message : "Permissão de câmera negada.");
      }
    },
    [loadCameras, stopStream]
  );

  const startScreenCapture = useCallback(async () => {
    stopStream();
    setStreamError(null);
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 60 } },
        audio: false,
      });
      stream.getVideoTracks()[0].addEventListener("ended", () => {
        setStreamActive(false);
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setSourceMode("screen");
      setStreamActive(true);
    } catch (err) {
      setStreamError(err instanceof Error ? err.message : "Captura de tela cancelada.");
    }
  }, [stopStream]);

  useEffect(() => {
    startWebcam();
    return () => stopStream();
  }, []);

  useEffect(() => {
    if (!streamActive || modelStatus !== "ready") return;

    const loop = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const landmarker = landmarkerRef.current;

      if (video && canvas && landmarker && video.readyState >= 2 && !isPaused) {
        const vw = video.videoWidth || 1280;
        const vh = video.videoHeight || 720;
        if (canvas.width !== vw || canvas.height !== vh) {
          canvas.width = vw;
          canvas.height = vh;
        }

        const nowMs = performance.now();
        const detection = landmarker.detectForVideo(video, nowMs);
        const hands: LandmarkPoint[][] = (detection.landmarks ?? []).map((hand) =>
          hand.map((p) => ({ x: p.x, y: p.y, z: p.z }))
        );

        const rawTips = extractExtendedFingertips(hands, vw, vh);
        const smoothTips = smootherRef.current.smooth(rawTips);
        const liveAnalysis = analyzePointsLocally(smoothTips, vw, vh);

        const ctx = canvas.getContext("2d");
        if (ctx) {
          drawGeometryOverlay(
            ctx,
            hands,
            liveAnalysis,
            vw,
            vh,
            sourceMode === "webcam" && mirrorWebcam,
            showSkeleton
          );
        }

        if (nowMs - lastUiSyncRef.current >= UI_SYNC_INTERVAL_MS) {
          lastUiSyncRef.current = nowMs;
          setAnalysis(liveAnalysis);
        }
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPaused, mirrorWebcam, modelStatus, showSkeleton, sourceMode, streamActive]);

  const saveCurrentMeasurement = () => {
    if (analysis.vertexCount < 3) return;
    const anglesSummary = analysis.vertices
      .map((v) => `${v.label}:${v.angleDegrees.toFixed(1)}°`)
      .join("  ");
    const secs = Math.floor((Date.now() - sessionStartRef.current) / 1000);

    setSaved((prev) => [
      {
        id: crypto.randomUUID(),
        timestamp: formatElapsed(secs),
        shapeName: analysis.shapeName,
        anglesSummary,
        vertexCount: analysis.vertexCount,
      },
      ...prev,
    ]);
  };

  const copyReport = async () => {
    const lines = saved.map(
      (s) => `[${s.timestamp}] ${s.shapeName} | ${s.anglesSummary}`
    );
    if (analysis.vertexCount >= 3) {
      const currentAngles = analysis.vertices
        .map((v) => `${v.label}:${v.angleDegrees.toFixed(1)}°`)
        .join("  ");
      lines.unshift(`[ATUAL] ${analysis.shapeName} | ${currentAngles}`);
    }
    if (lines.length === 0) return;

    await navigator.clipboard.writeText(lines.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const toggleFullscreen = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      el.requestFullscreen().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "SELECT" || tag === "INPUT" || tag === "TEXTAREA") return;

      if (e.code === "Space") {
        e.preventDefault();
        setIsPaused((p) => !p);
      } else if (e.key.toLowerCase() === "s") {
        saveCurrentMeasurement();
      } else if (e.key.toLowerCase() === "f") {
        toggleFullscreen();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [analysis, toggleFullscreen]);

  return (
    <div className="shell">
      <section className="left-pane">
        <div className="stage" ref={stageRef}>
          <video
            ref={videoRef}
            className={`video-el ${sourceMode === "screen" ? "contain" : ""} ${
              sourceMode === "webcam" && mirrorWebcam ? "mirrored" : ""
            }`}
            playsInline
            muted
          />
          <canvas ref={canvasRef} className="overlay-canvas" />

          {(!streamActive || modelStatus !== "ready") && (
            <div className="empty-state">
              {modelStatus === "loading" && <p>Carregando rastreamento...</p>}
              {modelStatus === "error" && <p style={{ color: "#f87171" }}>{modelError}</p>}
              {streamError && <p>{streamError}</p>}
              {!streamActive && (
                <div className="strip-group">
                  <button className="btn solid" onClick={() => startWebcam()}>
                    <Camera size={13} /> Câmera
                  </button>
                  <button className="btn bordered" onClick={startScreenCapture}>
                    <Monitor size={13} /> Tela
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="control-strip">
          <div className="strip-group">
            <span className="brand-mono">finger.geo</span>
            <span className="sep" />
            <select
              className="cam-select"
              value={sourceMode === "screen" ? "__screen__" : selectedDeviceId}
              onChange={(e) => {
                if (e.target.value === "__screen__") {
                  startScreenCapture();
                } else {
                  setSelectedDeviceId(e.target.value);
                  startWebcam(e.target.value);
                }
              }}
            >
              {videoDevices.length === 0 ? (
                <option value="">Câmera integrada</option>
              ) : (
                videoDevices.map((cam, idx) => (
                  <option key={cam.deviceId} value={cam.deviceId}>
                    {cam.label || `Câmera ${idx + 1}`}
                  </option>
                ))
              )}
              <option value="__screen__">Capturar tela...</option>
            </select>

            <button
              className={`btn icon ${sourceMode === "screen" && streamActive ? "active" : ""}`}
              onClick={startScreenCapture}
              title="Capturar tela"
            >
              <Monitor size={13} />
            </button>
          </div>

          <div className="strip-group">
            <button
              className={`btn icon ${showSkeleton ? "active" : ""}`}
              onClick={() => setShowSkeleton((s) => !s)}
              title="Wireframe da mão"
            >
              {showSkeleton ? <Eye size={13} /> : <EyeOff size={13} />}
            </button>

            {sourceMode === "webcam" && (
              <button
                className={`btn icon ${mirrorWebcam ? "active" : ""}`}
                onClick={() => setMirrorWebcam((m) => !m)}
                title="Espelhar"
              >
                <FlipHorizontal2 size={13} />
              </button>
            )}

            <button className="btn icon" onClick={toggleFullscreen} title="Tela cheia">
              <Maximize2 size={13} />
            </button>

            <span className="sep" />

            <button
              className={`btn ${isPaused ? "solid" : "bordered"}`}
              onClick={() => setIsPaused((p) => !p)}
            >
              {isPaused ? <Play size={12} /> : <Pause size={12} />}
              {isPaused ? "Retomar" : "Pausar"}
            </button>
          </div>
        </div>
      </section>

      <aside className="inspector">
        <div className="inspector-section">
          <span className="section-key">
            <span>Forma</span>
            <span>{analysis.vertexCount}v</span>
          </span>
          <div className="shape-title">{analysis.shapeName}</div>
          <div className="shape-meta">
            {analysis.interiorAngleSumDegrees > 0
              ? `Σ ${analysis.interiorAngleSumDegrees.toFixed(1)}° · ${analysis.perimeterPx.toFixed(0)} px`
              : analysis.description}
          </div>
        </div>

        <div className="inspector-section">
          <span className="section-key">
            <span>Ângulos</span>
            <span>DEG</span>
          </span>

          {analysis.vertices.length >= 3 ? (
            <div className="kv-table">
              {analysis.vertices.map((v) => (
                <div key={v.label} className="kv-row">
                  <span className="kv-k">∠{v.label}</span>
                  <span className={`kv-v ${v.isRightAngle ? "right" : ""}`}>
                    {v.angleDegrees.toFixed(1)}°
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="hint">Estenda 3 ou mais dedos para medir.</p>
          )}
        </div>

        <div className="inspector-section">
          <span className="section-key">Métricas</span>
          <div className="kv-table">
            <div className="kv-row">
              <span className="kv-k">Perímetro</span>
              <span className="kv-v">{analysis.perimeterPx.toFixed(0)} px</span>
            </div>
            <div className="kv-row">
              <span className="kv-k">Área</span>
              <span className="kv-v">
                {analysis.areaPx2 >= 1000
                  ? `${(analysis.areaPx2 / 1000).toFixed(1)}k px²`
                  : `${analysis.areaPx2.toFixed(0)} px²`}
              </span>
            </div>
          </div>
        </div>

        <div className="inspector-scroll">
          <span className="section-key">
            <span>Registros ({saved.length})</span>
            {saved.length > 0 && (
              <button
                className="btn icon"
                style={{ width: 20, height: 20 }}
                onClick={() => setSaved([])}
                title="Limpar"
              >
                <Trash2 size={11} />
              </button>
            )}
          </span>

          {saved.length === 0 ? (
            <p className="hint">Sem registros salvos.</p>
          ) : (
            saved.map((item) => (
              <div key={item.id} className="saved-row">
                <div className="saved-top">
                  <span>{item.shapeName}</span>
                  <span className="saved-time">{item.timestamp}</span>
                </div>
                <span className="saved-angles">{item.anglesSummary}</span>
              </div>
            ))
          )}
        </div>

        <div className="inspector-footer">
          <button
            className="btn bordered"
            onClick={saveCurrentMeasurement}
            disabled={analysis.vertexCount < 3}
          >
            <BookmarkPlus size={12} /> Salvar
          </button>

          <button
            className="btn"
            onClick={copyReport}
            disabled={saved.length === 0 && analysis.vertexCount < 3}
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            {copied ? "Copiado" : "Copiar"}
          </button>
        </div>
      </aside>
    </div>
  );
}
