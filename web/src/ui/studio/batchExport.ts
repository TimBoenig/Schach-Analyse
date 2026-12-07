// Exports a project to an MP4 without opening it in the editor: the same fast
// path as the export button (frames as fast as the device paints them, generated
// music mixed offline), used to export the whole week of the video plan in one go.
// Browsers without the fast encoder return null; those videos are exported one by
// one in the editor (real-time recording).
import { canExportFast, exportFast } from "./fastExport";
import { generateMusic, planMusic } from "./musicGen";
import { FORMAT_SIZE, type StudioProject } from "./model";
import { verifyPlayable } from "./record";
import { StudioStage } from "./stage";
import { loadSfxFiles } from "./sfx";
import { soundBuffer } from "./soundLibrary";
import { compile } from "./timeline";

const RATE = 44100;

/** `song`: the decoded own song for a project with music "file"; a library song (video.soundId) is loaded here. Without a song the generated beat plays. */
export async function exportProjectFile(project: StudioProject, onProgress?: (k: number) => void, isCancelled?: () => boolean, song?: AudioBuffer | null, voice?: AudioBuffer | null): Promise<Blob | null> {
  const [w, h] = FORMAT_SIZE[project.video.format];
  if (!(await canExportFast(w, h, project.video.fps, true))) return null;
  const timeline = compile(project);
  const canvas = document.createElement("canvas");
  const stage = new StudioStage(canvas);
  try {
    await stage.load();
    stage.setSize(w, h);
    const v = project.video;
    // A song from the sound library is read from the store here, so a whole week exports with its songs.
    if (!song && v.music === "file" && v.soundId) song = await soundBuffer(v.soundId);
    // A voice is mixed in when it is handed in (the fast lesson dialog); plan videos use the generated beat unless a song is handed in.
    const music = v.music === "file" && !song ? "generated" : v.music;
    let musicGen: AudioBuffer | null = null;
    const plan = planMusic(project, timeline, RATE);
    if (music === "generated") {
      const g = await generateMusic(plan);
      musicGen = new AudioBuffer({ length: g.left.length, numberOfChannels: 2, sampleRate: RATE });
      musicGen.copyToChannel(g.left as Float32Array<ArrayBuffer>, 0);
      musicGen.copyToChannel(g.right as Float32Array<ArrayBuffer>, 1);
    }
    const blob = await exportFast({
      canvas,
      fps: v.fps,
      duration: timeline.total,
      paint: (tk) => stage.paint(timeline, project, tk),
      timeline,
      mix: { music, musicVolume: v.musicVolume, musicFile: music === "file" ? (song ?? null) : null, musicStart: v.musicStart, musicGen, musicGenLoop: plan.loop, voice: voice ?? null, voiceVolume: v.voiceVolume, effects: v.sound, master: v.volume, files: await loadSfxFiles(project, (d) => new OfflineAudioContext(1, 1, RATE).decodeAudioData(d)) },
      onProgress,
      isCancelled,
    });
    if (!blob) return null;
    return (await verifyPlayable(blob, w, h, timeline.total)) ? blob : null;
  } finally {
    stage.destroy();
  }
}
