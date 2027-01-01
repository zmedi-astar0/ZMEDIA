// يجيب الأخبار من المصادر المكتوبة في data/feeds.json ويحفظها في data/external-news.json
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import Parser from "rss-parser";
import { cleanText, extractImage } from "../services/news-aggregator.js";

const PER_FEED = 20;
const parser = new Parser({
  customFields: { item: [
    ["media:content", "media:content", { keepArray: true }],
    ["media:thumbnail", "media:thumbnail", { keepArray: true }],
    ["content:encoded", "contentEncoded"],
  ] },
});
const webUrl = (value) => /^https?:\/\//i.test(String(value || "")) ? String(value) : "";

export function toItem(entry, feed) {
  const title = cleanText(entry.title, 240);
  const url = webUrl(entry.link);
  if (!title || !url) return null;
  const image = extractImage(entry, url);
  const inline = String(entry.contentEncoded || "").match(/<img\b[^>]*?\ssrc\s*=\s*["'](https?:\/\/[^"']+)["']/i)?.[1];
  const date = Date.parse(entry.isoDate || entry.pubDate || "");
  return {
    title,
    url,
    summary: cleanText(entry.contentSnippet || entry.summary || entry.content, 300),
    image: webUrl(image) || (inline || "").replace(/&amp;|&#038;/g, "&"),
    author: cleanText(entry.creator || entry.author, 120),
    source: feed.source,
    license: feed.license || "",
    date: Number.isFinite(date) ? new Date(date).toISOString() : null,
  };
}

async function main() {
  const feeds = JSON.parse(await readFile("data/feeds.json", "utf8"));
  const items = [];
  for (const feed of feeds) {
    try {
      let response;
      for (let attempt = 1; ; attempt += 1) {
        try {
          response = await fetch(feed.url, {
            headers: { "User-Agent": "ZMEDIA-NewsAggregator/1.0" },
            signal: AbortSignal.timeout(30_000),
          });
          break;
        } catch (error) {
          if (attempt === 3) throw error;
          await new Promise((resolve) => setTimeout(resolve, 10_000));
        }
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const parsed = await parser.parseString(await response.text());
      const rows = (parsed.items || []).map((entry) => toItem(entry, feed)).filter(Boolean).slice(0, PER_FEED);
      console.log(`${feed.source}: ${rows.length}`);
      items.push(...rows);
    } catch (error) {
      console.error(`${feed.source}: ${error.message} ${error.cause?.code || error.cause?.message || ""}`);
    }
  }
  // لو كل المصادر وقعت، سيب آخر أخبار محفوظة زي ما هي
  if (!items.length) { process.exitCode = 1; return; }
  items.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  let previous = null;
  try { previous = JSON.parse(await readFile("data/external-news.json", "utf8")); } catch {}
  if (JSON.stringify(previous?.items) === JSON.stringify(items)) return;
  await writeFile("data/external-news.json", JSON.stringify({ updated_at: new Date().toISOString(), items }, null, 1) + "\n");
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) await main();
