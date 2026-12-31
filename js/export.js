import { paintCanvas, toSvg } from "./paint.js";
import { toCsv } from "./data.js";

const SIZE = { width: 1600, height: 900 };
const VIDEO = { width: 1280, height: 720, seconds: 6, intro: 1.8 };

export const videoType = () => {
  if (typeof MediaRecorder === "undefined" || !HTMLCanvasElement.prototype.captureStream) return null;
  const type = ["video/webm;codecs=vp9", "video/webm", "video/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
  return type ? { type, extension: type.includes("mp4") ? "mp4" : "webm" } : null;
};

const save = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};

const canvasOf = (width, height) => Object.assign(document.createElement("canvas"), { width, height });

const record = async (shot, video, onProgress) => {
  const canvas = canvasOf(VIDEO.width, VIDEO.height);
  const g = canvas.getContext("2d");
  const paint = (seconds) => {
    const turn = Math.sin((seconds / VIDEO.seconds) * Math.PI * 2) * 0.42;
    const scene = shot.build({ ...VIDEO, intro: Math.min(1, seconds / VIDEO.intro), turn });
    paintCanvas(g, scene, canvas.width / scene.width, shot.ground);
  };
  paint(0);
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
  try {
    await new Promise((resolve, reject) => {
      const step = () => {
        try {
          const seconds = (performance.now() - start) / 1000;
          paint(Math.min(seconds, VIDEO.seconds));
          onProgress(Math.max(0, Math.ceil(VIDEO.seconds - seconds)));
          if (seconds < VIDEO.seconds) requestAnimationFrame(step);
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
  const name = shot.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "bloody-chart";
  if (kind === "png") {
    const canvas = canvasOf(SIZE.width * 2, SIZE.height * 2);
    const scene = shot.build(SIZE);
    paintCanvas(canvas.getContext("2d"), scene, canvas.width / scene.width, shot.ground);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("The browser could not make the picture.");
    save(blob, `${name}.png`);
  }
  if (kind === "svg") save(new Blob([toSvg(shot.build(SIZE), shot.ground, shot.title)], { type: "image/svg+xml" }), `${name}.svg`);
  if (kind === "csv") save(new Blob(["\ufeff", toCsv(shot.data)], { type: "text/csv" }), `${name}.csv`);
  if (kind === "json") {
    const { labels, series } = shot.data;
    save(new Blob([JSON.stringify({ title: shot.title, chart: shot.chart, labels, series }, null, 2)], { type: "application/json" }), `${name}.json`);
  }
  if (kind === "video") {
    const video = videoType();
    if (!video) throw new Error("This browser cannot record video.");
    save(await record(shot, video, onProgress), `${name}.${video.extension}`);
  }
};

