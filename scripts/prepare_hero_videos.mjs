import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { VIDEO_GROUPS } from "../src/lib/heroCampaign.js";

const run = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = path.join(ROOT, ".cache", "hero");
const VERSION_FILE = path.join(ROOT, "src", "lib", "heroVideos.js");
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const CLIP_SECONDS = 20;
const MAX_BYTES = 2_500_000;
const ATTEMPTS = [
  ["25", "880k"],
  ["27", "760k"],
  ["29", "640k"],
];
const mb = (bytes) => `${(bytes / 1e6).toFixed(2)} MB`;

const argv = process.argv.slice(2);
const option = (name, fallback) => {
  const hit = argv.find((arg) => arg.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const only = option("only", "").split(",").filter(Boolean);
const shouldUpload = !argv.includes("--no-upload");

function slots() {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "data", "catalog.json"), "utf8"));
  return VIDEO_GROUPS.flatMap((group, g) =>
    group.map((slug, i) => {
      const product = catalog.find((p) => p.slug === slug);
      const key = `w${g}-${i + 1}`;
      if (!product) throw new Error(`${key}: "${slug}" fora do catálogo ativo`);
      if (!product.video_url) throw new Error(`${key}: "${slug}" sem video_url`);
      return { key, object: `hero/${key}.mp4`, slug, url: product.video_url };
    }),
  ).filter((slot) => !only.length || only.includes(slot.key));
}

async function download(slot, force) {
  const file = path.join(CACHE, "src", `${slot.key}.mp4`);
  if (!force && fs.existsSync(file)) return file;
  const response = await fetch(slot.url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(180000) });
  if (!response.ok) throw new Error(`${slot.key}: download HTTP ${response.status}`);
  await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(file));
  return file;
}

const probe = async (file, entries) =>
  JSON.parse((await run("ffprobe", ["-v", "error", "-show_entries", entries, "-of", "json", file])).stdout);

const hasFastStart = (file) => {
  const data = fs.readFileSync(file);
  const moov = data.indexOf("moov");
  return moov !== -1 && (data.indexOf("mdat") === -1 || moov < data.indexOf("mdat"));
};

async function inspect(slot, file) {
  if (!hasFastStart(file)) throw new Error(`${slot.key}: moov depois de mdat`);
  const info = await probe(file, "format=duration:stream=codec_type,codec_name,width,height");
  const video = info.streams.find((stream) => stream.codec_type === "video");
  if (video.codec_name !== "h264" || video.height > 720 || Number(info.format.duration) > CLIP_SECONDS + 0.5) {
    throw new Error(`${slot.key}: clipe fora do padrão (${JSON.stringify(video)} ${info.format.duration}s)`);
  }
  return { file, bytes: fs.statSync(file).size, seconds: Number(info.format.duration), size: `${video.width}x${video.height}`, audio: info.streams.some((stream) => stream.codec_type === "audio") };
}

async function transcode(slot, source) {
  const file = path.join(CACHE, "out", `${slot.key}.mp4`);
  let settings;
  let bytes;
  for (settings of ATTEMPTS) {
    const [crf, maxrate] = settings;
    await run("ffmpeg", [
      "-y",
      "-loglevel",
      "error",
      "-i",
      source,
      "-t",
      String(CLIP_SECONDS),
      "-map",
      "0:v:0",
      "-map",
      "0:a:0?",
      "-vf",
      "scale=-2:'trunc(min(720,ih)/2)*2',fps=fps='min(source_fps,30)'",
      "-c:v",
      "libx264",
      "-profile:v",
      "high",
      "-preset",
      "slow",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      crf,
      "-maxrate",
      maxrate,
      "-bufsize",
      `${Number(maxrate.slice(0, -1)) * 2}k`,
      "-c:a",
      "aac",
      "-b:a",
      "64k",
      "-movflags",
      "+faststart",
      "-map_metadata",
      "-1",
      file,
    ]);
    bytes = fs.statSync(file).size;
    if (bytes <= MAX_BYTES) break;
  }
  if (bytes > MAX_BYTES) throw new Error(`${slot.key}: clipe com ${mb(bytes)} acima do limite de ${mb(MAX_BYTES)}`);
  return inspect(slot, file);
}

async function upload(slot, file) {
  const config = fs.readFileSync(path.join(ROOT, "wrangler.toml"), "utf8");
  const bucket = /\[\[r2_buckets\]\][\s\S]*?binding\s*=\s*"MEDIA"[\s\S]*?bucket_name\s*=\s*"([^"]+)"/.exec(config)?.[1];
  if (!bucket) throw new Error("binding MEDIA não encontrado em wrangler.toml");
  if (!process.env.CLOUDFLARE_API_TOKEN) throw new Error("CLOUDFLARE_API_TOKEN ausente");
  await run("npx", ["wrangler", "r2", "object", "put", `${bucket}/${slot.object}`, "--file", file, "--content-type", "video/mp4", "--remote"], {
    cwd: ROOT,
    env: { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" },
    maxBuffer: 1 << 24,
  });
}

function writeVersion() {
  const keys = VIDEO_GROUPS.flatMap((group, g) => group.map((_, i) => `w${g}-${i + 1}`));
  const digests = keys.map((key) => {
    const file = path.join(CACHE, "out", `${key}.mp4`);
    if (!fs.existsSync(file)) throw new Error(`clipe ${key} ausente: rode o script sem --only`);
    return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
  });
  const version = createHash("sha256").update(digests.join("")).digest("hex").slice(0, 8);
  fs.writeFileSync(VERSION_FILE, `export const HERO_VIDEO_VERSION = "${version}";\n`);
  return version;
}

async function main() {
  fs.mkdirSync(path.join(CACHE, "src"), { recursive: true });
  fs.mkdirSync(path.join(CACHE, "out"), { recursive: true });
  const force = argv.includes("--force");
  for (const slot of slots()) {
    const source = path.join(CACHE, "src", `${slot.key}.mp4`);
    const clipFile = path.join(CACHE, "out", `${slot.key}.mp4`);
    if (force || !fs.existsSync(clipFile)) {
      await download(slot, force);
      await transcode(slot, source);
    }
    const clip = await inspect(slot, clipFile);
    const sourceSeconds = Number((await probe(source, "format=duration")).format.duration);
    if (shouldUpload) await upload(slot, clip.file);
    console.log(`${slot.key}  fonte ${sourceSeconds.toFixed(1)}s → clipe ${clip.seconds.toFixed(1)}s ${clip.size} ${mb(clip.bytes)}${clip.audio ? "" : " sem áudio"} ${shouldUpload ? "upload ok" : "sem upload"}`);
  }
  if (shouldUpload) console.log(`versão dos vídeos: ${writeVersion()}`);
  else console.log("arquivos prontos em .cache/hero/out (use sem --no-upload para enviar ao R2)");
}

main().catch((error) => {
  console.error(`ERRO: ${error.message.slice(0, 600)}`);
  process.exit(1);
});
