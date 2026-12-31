import { modelCsv } from "./data.js";

const SECONDS = 6;

export const videoType = () => {
  if (typeof MediaRecorder === "undefined" || !HTMLCanvasElement.prototype.captureStream) return null;
  const type = ["video/webm;codecs=vp9", "video/webm", "video/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
  return type ? { type, extension: type.includes("mp4") ? "mp4" : "webm" } : null;
};

const save = (blob, name) => {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};

const canvasOf = (width, height) => Object.assign(document.createElement("canvas"), { width, height });

const record = async (shot, video, onProgress) => {
  const canvas = canvasOf(1280, 720);
  const g = canvas.getContext("2d");
  shot.paint(g, 1280, 0, 0);
  const stream = canvas.captureStream(60);
  const recorder = new MediaRecorder(stream, { mimeType: video.type, videoBitsPerSecond: 12000000 });
  const parts = [];
  recorder.ondataavailable = (event) => event.data.size && parts.push(event.data);
  const stopped = new Promise((resolve, reject) => {
    recorder.onstop = resolve;
    recorder.onerror = () => reject(new Error("The browser stopped the recording."));
  });
  recorder.start();
  const start = performance.now();
  let before = start;
  try {
    await new Promise((resolve, reject) => {
      const step = () => {
        try {
          const now = performance.now();
          const seconds = (now - start) / 1000;
          shot.paint(g, 1280, Math.min(1, seconds / 1.6), now - before);
          before = now;
          onProgress(Math.max(0, Math.ceil(SECONDS - seconds)));
          if (seconds < SECONDS) requestAnimationFrame(step);
          else resolve();
        } catch (error) {
          reject(error);
        }
      };
      requestAnimationFrame(step);
    });
  } finally {
    if (recorder.state !== "inactive") recorder.stop();
  }
  await stopped;
  stream.getTracks().forEach((track) => track.stop());
  return new Blob(parts, { type: video.type });
};

export const exportAs = async (kind, shot, onProgress) => {
  const name = shot.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "bloody-flow";
  if (kind === "png") {
    const canvas = canvasOf(3200, 1800);
    shot.paint(canvas.getContext("2d"), 3200, 1, 0);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("The browser could not make the picture.");
    save(blob, `${name}.png`);
  }
  if (kind === "svg") save(new Blob([shot.svg()], { type: "image/svg+xml" }), `${name}.svg`);
  if (kind === "csv") save(new Blob(["\ufeff", modelCsv(shot.model)], { type: "text/csv" }), `${name}.csv`);
  if (kind === "json") {
    const { nodes, links, periods } = shot.model;
    const named = links.map((l) => ({ from: nodes[l.from].name, to: nodes[l.to].name, values: l.values }));
    save(new Blob([JSON.stringify({ title: shot.title, periods, links: named }, null, 2)], { type: "application/json" }), `${name}.json`);
  }
  if (kind === "video") {
    const video = videoType();
    if (!video) throw new Error("This browser cannot record video.");
    save(await record(shot, video, onProgress), `${name}.${video.extension}`);
  }
};
