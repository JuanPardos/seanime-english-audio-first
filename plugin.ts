/// <reference path="core.d.ts" />
/// <reference path="app.d.ts" />
/// <reference path="plugin.d.ts" />
/// <reference path="system.d.ts" />

interface MkvTrack {
  id: number;
  type: "video" | "audio" | "subtitles" | string;
  properties?: {
    language?: string;
    language_ietf?: string;
    default_track?: boolean;
    track_name?: string;
  };
}

interface MkvMergeInfo {
  tracks?: MkvTrack[];
}

function isEnglishTrack(track: MkvTrack): boolean {
  const lang = (track.properties?.language || "").toLowerCase();
  const ietf = (track.properties?.language_ietf || "").toLowerCase();
  return lang === "eng" || lang === "en" || ietf === "en" || ietf.startsWith("en-");
}

function processMkvFile(filePath: string): "updated" | "already_ok" | "no_english" {
  const jsonBytes = $os.cmd("mkvmerge", "-J", filePath).output();
  const info: MkvMergeInfo = JSON.parse($toString(jsonBytes));
  const tracks = info.tracks || [];

  const audioTracks = tracks.filter((t) => t.type === "audio");
  if (audioTracks.length === 0) {
    return "no_english";
  }

  const engTrack = audioTracks.find(isEnglishTrack);
  if (!engTrack) {
    return "no_english";
  }

  const firstAudioIsEng = audioTracks[0].id === engTrack.id;
  const engIsDefault = engTrack.properties?.default_track === true;
  const otherAudioNotDefault = audioTracks
    .filter((t) => t.id !== engTrack.id)
    .every((t) => t.properties?.default_track !== true);

  if (firstAudioIsEng && engIsDefault && otherAudioNotDefault) {
    return "already_ok";
  }

  const videoTracks = tracks.filter((t) => t.type === "video");
  const subTracks = tracks.filter((t) => t.type === "subtitles");
  const otherTracks = tracks.filter(
    (t) => t.type !== "video" && t.type !== "audio" && t.type !== "subtitles",
  );
  const otherAudioTracks = audioTracks.filter((t) => t.id !== engTrack.id);

  const orderedTracks = [
    ...videoTracks,
    engTrack,
    ...otherAudioTracks,
    ...subTracks,
    ...otherTracks,
  ];
  const trackOrder = orderedTracks.map((t) => `0:${t.id}`).join(",");

  const args: string[] = [
    "-o",
    `${filePath}.tmp_en.mkv`,
    "--track-order",
    trackOrder,
    "--default-track-flag",
    `${engTrack.id}:1`,
  ];

  for (const t of otherAudioTracks) {
    args.push("--default-track-flag", `${t.id}:0`);
  }

  args.push(filePath);

  const tmpPath = `${filePath}.tmp_en.mkv`;
  try {
    $os.cmd("mkvmerge", ...args).run();
    $os.rename(tmpPath, filePath);
    return "updated";
  } catch (err) {
    try {
      $os.remove(tmpPath);
    } catch {
      // Ignore cleanup errors if temp file was not created
    }
    throw err;
  }
}

function init() {
  console.log("[English Audio First] Plugin loaded");
}

$ui.register((ctx) => {
  let isRunning = false;

  const btn = ctx.action.newAnimePageButton({
    label: "Audio EN primero",
    intent: "gray-subtle",
    tooltipText: "Pone la pista de audio en inglés primero y por defecto en todos los .mkv (mkvmerge)",
  });

  btn.onClick(async (event) => {
    if (isRunning) {
      ctx.toast.info("Ya hay un proceso en marcha...");
      return;
    }

    const mediaId = event.media?.id;
    if (!mediaId) {
      ctx.toast.error("No se pudo detectar el anime actual.");
      return;
    }

    isRunning = true;
    btn.setLoading(true);
    btn.setDisabled(true);
    btn.setLabel("Procesando audio...");

    try {
      const entry = await ctx.anime.getAnimeEntry(mediaId);
      const mkvFiles = (entry?.localFiles || []).filter(
        (f) => f.path && f.path.toLowerCase().endsWith(".mkv"),
      );

      if (mkvFiles.length === 0) {
        ctx.toast.warning("No se encontraron archivos .mkv para este anime.");
        return;
      }

      ctx.toast.info(`Analizando ${mkvFiles.length} archivo(s) .mkv...`);

      let updated = 0;
      let alreadyOk = 0;
      let noEnglish = 0;
      let failed = 0;

      for (let i = 0; i < mkvFiles.length; i++) {
        const file = mkvFiles[i];
        btn.setLabel(`Audio EN (${i + 1}/${mkvFiles.length})...`);
        try {
          const result = processMkvFile(file.path);
          if (result === "updated") updated++;
          else if (result === "already_ok") alreadyOk++;
          else noEnglish++;
        } catch (err) {
          failed++;
          console.error(`[English Audio First] Error en ${file.path}:`, err);
        }
      }

      const summary = `Actualizados: ${updated} | Ya en EN: ${alreadyOk} | Sin EN: ${noEnglish}` +
        (failed > 0 ? ` | Errores: ${failed}` : "");

      if (failed > 0 && updated === 0) {
        ctx.toast.error(summary);
      } else {
        ctx.toast.success(summary);
      }
    } catch (err) {
      console.error("[English Audio First] Error general:", err);
      ctx.toast.error("Error al procesar los archivos del anime.");
    } finally {
      isRunning = false;
      btn.setLoading(false);
      btn.setDisabled(false);
      btn.setLabel("Audio EN primero");
    }
  });

  btn.mount();
});
