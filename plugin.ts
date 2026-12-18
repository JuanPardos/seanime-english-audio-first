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
    codec_id?: string;
  };
}

interface MkvMergeInfo {
  tracks?: MkvTrack[];
}

function init() {
  console.log("[English Audio First] Plugin loaded");
}

$ui.register((ctx) => {
  const LANG_NAMES: Record<string, string> = {
    eng: "English",
    en: "English",
    jpn: "Japanese",
    ja: "Japanese",
    spa: "Español",
    es: "Español",
    fre: "Français",
    fra: "Français",
    fr: "Français",
    ger: "Deutsch",
    deu: "Deutsch",
    de: "Deutsch",
    ita: "Italiano",
    it: "Italiano",
    por: "Português",
    pt: "Português",
    rus: "Русский",
    ru: "Русский",
    chi: "中文",
    zho: "中文",
    zh: "中文",
    kor: "한국어",
    ko: "한국어",
    und: "Unknown",
  };

  function formatTrackLabel(track: MkvTrack, index: number): string {
    const rawLang = (track.properties?.language || track.properties?.language_ietf || "und").toLowerCase();
    const baseName = LANG_NAMES[rawLang] || rawLang.toUpperCase();
    const trackName = track.properties?.track_name?.trim();
    const langTag = rawLang !== "und" ? ` (${rawLang})` : "";
    const extra = trackName ? ` - ${trackName}` : "";
    return `${baseName}${langTag}${extra} [#${index + 1}]`;
  }

  function isEnglishTrack(track: MkvTrack): boolean {
    const lang = (track.properties?.language || "").toLowerCase();
    const ietf = (track.properties?.language_ietf || "").toLowerCase();
    return lang === "eng" || lang === "en" || ietf === "en" || ietf.startsWith("en-");
  }

  function getMkvTracks(filePath: string): MkvTrack[] {
    const jsonBytes = $os.cmd("mkvmerge", "-J", filePath).output();
    const info: MkvMergeInfo = JSON.parse($toString(jsonBytes));
    return info.tracks || [];
  }

  function setFirstAudioTrack(filePath: string, targetAudioTrackId: number, tracks?: MkvTrack[]): boolean {
    const allTracks = tracks || getMkvTracks(filePath);
    const audioTracks = allTracks.filter((t) => t.type === "audio");
    const targetTrack = audioTracks.find((t) => t.id === targetAudioTrackId);

    if (!targetTrack) {
      throw new Error(`Audio track ${targetAudioTrackId} not found`);
    }

    const firstAudioIsTarget = audioTracks[0].id === targetTrack.id;
    const targetIsDefault = targetTrack.properties?.default_track === true;
    const otherAudioNotDefault = audioTracks
      .filter((t) => t.id !== targetTrack.id)
      .every((t) => t.properties?.default_track !== true);

    if (firstAudioIsTarget && targetIsDefault && otherAudioNotDefault) {
      return false;
    }

    const videoTracks = allTracks.filter((t) => t.type === "video");
    const subTracks = allTracks.filter((t) => t.type === "subtitles");
    const otherTracks = allTracks.filter(
      (t) => t.type !== "video" && t.type !== "audio" && t.type !== "subtitles",
    );
    const otherAudioTracks = audioTracks.filter((t) => t.id !== targetTrack.id);

    const orderedTracks = [
      ...videoTracks,
      targetTrack,
      ...otherAudioTracks,
      ...subTracks,
      ...otherTracks,
    ];
    const trackOrder = orderedTracks.map((t) => `0:${t.id}`).join(",");

    const tmpPath = `${filePath}.tmp_audio.mkv`;
    const args: string[] = [
      "-o",
      tmpPath,
      "--track-order",
      trackOrder,
      "--default-track-flag",
      `${targetTrack.id}:1`,
    ];

    for (const t of otherAudioTracks) {
      args.push("--default-track-flag", `${t.id}:0`);
    }

    args.push(filePath);

    try {
      $os.cmd("mkvmerge", ...args).run();
      $os.rename(tmpPath, filePath);
      return true;
    } catch (err) {
      try {
        $os.remove(tmpPath);
      } catch {
        // Ignore cleanup errors
      }
      throw err;
    }
  }

  function setEnglishFirst(filePath: string): "updated" | "already_ok" | "no_english" {
    const tracks = getMkvTracks(filePath);
    const audioTracks = tracks.filter((t) => t.type === "audio");
    const engTrack = audioTracks.find(isEnglishTrack);

    if (!engTrack) {
      return "no_english";
    }

    const changed = setFirstAudioTrack(filePath, engTrack.id, tracks);
    return changed ? "updated" : "already_ok";
  }

  function extractMkvPath(text: string): string {
    const unixMatch = text.match(/(\/[^\n\r]+?\.mkv)/i);
    if (unixMatch) return unixMatch[1].trim();
    const winMatch = text.match(/([A-Za-z]:\\[^\n\r]+?\.mkv)/i);
    if (winMatch) return winMatch[1].trim();
    return "";
  }

  let isBulkRunning = false;
  let isSwitchingTrack = false;
  let isScanningDom = false;
  let stopObserver: (() => void) | null = null;

  // 1. Anime page bulk button
  const btn = ctx.action.newAnimePageButton({
    label: "Audio EN primero",
    intent: "gray-subtle",
    tooltipText: "Pone la pista de audio en inglés primero y por defecto en todos los .mkv (mkvmerge)",
  });

  btn.onClick(async (event) => {
    if (isBulkRunning) {
      ctx.toast.info("Ya hay un proceso en marcha...");
      return;
    }

    const mediaId = event.media?.id;
    if (!mediaId) {
      ctx.toast.error("No se pudo detectar el anime actual.");
      return;
    }

    isBulkRunning = true;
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
          const result = setEnglishFirst(file.path);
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
      isBulkRunning = false;
      btn.setLoading(false);
      btn.setDisabled(false);
      btn.setLabel("Audio EN primero");
    }
  });

  btn.mount();

  // 2. Mediastream Playback modal audio selector (Direct Play only)
  async function processDialogs(dialogs: any[]) {
    for (const dialog of dialogs) {
      try {
        const dialogText = (await dialog.getText()) || "";
        if (!dialogText.includes("Stream type:")) continue;

        const isDirectPlay = /Stream type:\s*DIRECT\b/i.test(dialogText);
        const existing = await dialog.queryOne("#seanime-directplay-audio-selector");

        if (!isDirectPlay) {
          if (existing) existing.remove();
          dialog.removeAttribute("data-audio-selector-init");
          continue;
        }

        if (existing || (await dialog.getAttribute("data-audio-selector-init")) === "true") {
          continue;
        }
        dialog.setAttribute("data-audio-selector-init", "true");

        let filePath = "";
        const paragraphs = await dialog.query("p");
        let audioCodecP: any = null;

        for (const p of paragraphs) {
          const pText = ((await p.getText()) || "").trim();
          if (!filePath && pText.toLowerCase().endsWith(".mkv")) {
            filePath = pText;
          }
          if (pText.includes("Audio codec:")) {
            audioCodecP = p;
          }
        }

        if (!filePath) {
          filePath = extractMkvPath(dialogText);
        }

        if (!filePath || !filePath.toLowerCase().endsWith(".mkv")) {
          console.log("[English Audio First] Modal DIRECT sin ruta .mkv");
          continue;
        }

        const tracks = getMkvTracks(filePath);
        const audioTracks = tracks.filter((t) => t.type === "audio");
        if (audioTracks.length === 0) continue;

        const row = await ctx.dom.createElement("div");
        row.setAttribute("id", "seanime-directplay-audio-selector");
        row.setAttribute("class", "flex flex-wrap items-center gap-2 pt-2 text-sm");

        const label = await ctx.dom.createElement("span");
        label.setAttribute("class", "font-bold");
        label.setText("Audio track:");

        const select = await ctx.dom.createElement("select");
        select.setAttribute(
          "class",
          "bg-zinc-900 border border-zinc-700 rounded-md px-2.5 py-1 text-xs text-white focus:outline-none focus:border-zinc-500 cursor-pointer disabled:opacity-50",
        );
        if (audioTracks.length <= 1) {
          select.setAttribute("disabled", "true");
        }

        for (let i = 0; i < audioTracks.length; i++) {
          const track = audioTracks[i];
          const opt = await ctx.dom.createElement("option");
          opt.setAttribute("value", String(track.id));
          if (i === 0) {
            opt.setAttribute("selected", "true");
          }
          opt.setText(formatTrackLabel(track, i));
          select.append(opt);
        }

        const status = await ctx.dom.createElement("span");
        status.setAttribute("class", "text-xs text-[--muted]");
        if (audioTracks.length <= 1) {
          status.setText("(única pista)");
        }

        let currentFirstId = audioTracks[0].id;

        select.addEventListener("change", async () => {
          if (isSwitchingTrack) return;
          const rawVal = await select.getProperty("value");
          const selectedId = Number(rawVal);
          if (!selectedId && selectedId !== 0) return;
          if (selectedId === currentFirstId) return;

          isSwitchingTrack = true;
          select.setAttribute("disabled", "true");
          status.setText("Cambiando audio...");

          try {
            setFirstAudioTrack(filePath, selectedId);
            currentFirstId = selectedId;
            status.setText("Listo, recargando...");
            ctx.toast.success("Idioma cambiado. Recargando reproductor...");
            ctx.setTimeout(() => {
              ctx.screen.reload();
            }, 400);
          } catch (err) {
            console.error("[English Audio First] Error cambiando audio:", err);
            status.setText("Error al cambiar");
            ctx.toast.error("No se pudo cambiar la pista de audio.");
            select.removeAttribute("disabled");
          } finally {
            isSwitchingTrack = false;
          }
        });

        row.append(label);
        row.append(select);
        row.append(status);

        if (audioCodecP) {
          audioCodecP.after(row);
        } else {
          dialog.append(row);
        }
        console.log("[English Audio First] Selector inyectado en modal Playback para:", filePath);
      } catch (err) {
        console.error("[English Audio First] Error en modal Playback:", err);
      }
    }
  }

  async function scanPlaybackModal() {
    if (isScanningDom) return;
    isScanningDom = true;
    try {
      const dialogs = await ctx.dom.query("[role='dialog']");
      if (dialogs && dialogs.length > 0) {
        await processDialogs(dialogs);
      }
    } catch (err) {
      console.error("[English Audio First] Error en scanPlaybackModal:", err);
    } finally {
      isScanningDom = false;
    }
  }

  function setupObserver() {
    if (stopObserver) {
      try {
        stopObserver();
      } catch {
        // Ignore stop errors
      }
      stopObserver = null;
    }

    const [stop] = ctx.dom.observe(
      "[role='dialog']",
      async (elements) => {
        await processDialogs(elements);
      },
      { identifyChildren: false },
    );
    stopObserver = stop;
    scanPlaybackModal();
  }

  setupObserver();

  ctx.dom.onReady(() => {
    setupObserver();
  });

  ctx.dom.onMainTabReady(() => {
    setupObserver();
  });

  ctx.setInterval(() => {
    scanPlaybackModal();
  }, 1500);
});
