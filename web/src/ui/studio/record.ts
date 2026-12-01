// Video export straight from the browser: the finished frames are played in
// real time onto a canvas whose picture (and the move sounds) MediaRecorder
// encodes. MP4 where the browser can (Chrome, Edge, Safari), WebM otherwise.
import { withUpdateHold } from "../../app/updateGate";
import { t } from "../../i18n";


export interface VideoType {
  mime: string;
  ext: "mp4" | "webm";
}

const CANDIDATES: VideoType[] = [
  { mime: "video/mp4;codecs=avc1.640028,mp4a.40.2", ext: "mp4" },
  { mime: "video/mp4;codecs=avc1.4d0028,mp4a.40.2", ext: "mp4" },
  { mime: "video/mp4;codecs=avc1", ext: "mp4" },
  { mime: "video/mp4", ext: "mp4" },
  { mime: "video/webm;codecs=vp9,opus", ext: "webm" },
  { mime: "video/webm;codecs=vp8,opus", ext: "webm" },
  { mime: "video/webm", ext: "webm" },
];

export function videoType(): VideoType | null {
  if (typeof MediaRecorder === "undefined") return null;
  return CANDIDATES.find((c) => MediaRecorder.isTypeSupported(c.mime)) ?? null;
}

export interface RecordJob {
  canvas: HTMLCanvasElement;
  fps: number;
  duration: number;
  /** Paints the frame for video second t. */
  paint: (tk: number) => void;
  audio?: MediaStream | null;
  /** Called once when the clock starts, to start sounds in sync. */
  onStart?: () => void;
  onProgress?: (k: number) => void;
  isCancelled?: () => boolean;
}

/** Records the canvas in real time; a new app version waits until the recording is done. */
export function recordVideo(job: RecordJob): Promise<{ blob: Blob; type: VideoType }> {
  return withUpdateHold("export", () => recordNow(job));
}

async function recordNow(job: RecordJob): Promise<{ blob: Blob; type: VideoType }> {
  const type = videoType();
  if (!type) throw new Error(t("Dieser Browser kann keine Videos aufnehmen. Nimm Chrome, Edge oder Safari."));
  job.paint(0);
  const stream = job.canvas.captureStream(job.fps);
  for (const track of job.audio?.getAudioTracks() ?? []) stream.addTrack(track);
  const pixels = job.canvas.width * job.canvas.height;
  const recorder = new MediaRecorder(stream, {
    mimeType: type.mime,
    // Plenty for crisp moving text: about 16 Mbit/s at 1080x1920 and 30 fps.
    videoBitsPerSecond: Math.round(Math.min(40e6, (pixels * job.fps * 0.26) / 1)),
    audioBitsPerSecond: 160_000,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  const stopped = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));
  recorder.start(500);
  await new Promise<void>((resolve) => {
    const start = performance.now();
    job.onStart?.();
    const tick = () => {
      const tk = (performance.now() - start) / 1000;
      if (job.isCancelled?.()) return resolve();
      job.paint(Math.min(tk, job.duration));
      job.onProgress?.(Math.min(1, tk / job.duration));
      // A short still at the end so players do not cut the last frame.
      if (tk >= job.duration + 0.4) return resolve();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  recorder.stop();
  await stopped;
  stream.getVideoTracks().forEach((tr) => tr.stop());
  const mime = type.mime.split(";")[0];
  return { blob: new Blob(chunks, { type: mime }), type };
}

/**
 * Opens the finished file the way a viewer's player would and checks that it really decodes
 * (right size, a first picture, about the right length). A file that only looks fine to the
 * muxer would otherwise be handed over as "Fertig!" and then fail on someone's phone.
 */
export function verifyPlayable(blob: Blob, width: number, height: number, seconds: number): Promise<boolean> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const v = document.createElement("video");
    v.muted = true;
    v.preload = "auto";
    v.playsInline = true;
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      v.removeAttribute("src");
      v.load();
      URL.revokeObjectURL(url);
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), 10_000);
    v.onerror = () => finish(false);
    v.onloadeddata = () => finish(v.videoWidth === width && v.videoHeight === height && Math.abs(v.duration - seconds) < 1.5);
    v.src = url;
  });
}

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
