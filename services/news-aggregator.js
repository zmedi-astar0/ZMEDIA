import Parser from "rss-parser";

const USER_AGENT = "ZMEDIA-NewsAggregator/1.0";
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_FEED_BYTES = 5 * 1024 * 1024;
const SUMMARY_LIMIT = 300;
const PLACEHOLDER_IMAGE = "og-image.jpg";

const htmlEntities = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  nbsp: " ",
  quot: '"',
};

export function cleanText(value, limit = SUMMARY_LIMIT) {
  let text = String(value ?? "");
  for (let pass = 0; pass < 2; pass += 1) {
    text = text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (_match, entity) => {
      if (entity[0] === "#") {
        const codePoint = entity[1].toLowerCase() === "x"
          ? Number.parseInt(entity.slice(2), 16)
          : Number.parseInt(entity.slice(1), 10);
        return Number.isFinite(codePoint) && codePoint > 0 && codePoint <= 0x10ffff
          ? String.fromCodePoint(codePoint)
          : " ";
      }
      return htmlEntities[entity.toLowerCase()] ?? " ";
    });
  }
  return text
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function safeHttpUrl(value, baseUrl) {
  try {
    const url = new URL(String(value ?? "").trim(), baseUrl);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

function candidateImageUrl(value, baseUrl) {
  if (typeof value === "string") return safeHttpUrl(value, baseUrl);
  if (!value || typeof value !== "object") return null;
  return safeHttpUrl(value.url || value.href || value.$?.url || value.$?.href, baseUrl);
}

function looksLikeImageUrl(url) {
  return /\.(?:avif|gif|jpe?g|png|webp|svg)(?:[?#]|$)/i.test(url);
}

export function extractImage(item, baseUrl) {
  const enclosure = Array.isArray(item.enclosure) ? item.enclosure : [item.enclosure];
  for (const candidate of enclosure) {
    const type = String(candidate?.type || "").toLowerCase();
    const image = candidateImageUrl(candidate, baseUrl);
    if (image && (type.startsWith("image/") || looksLikeImageUrl(image))) return image;
  }

  for (const key of ["media:content", "mediaContent"]) {
    const candidates = Array.isArray(item[key]) ? item[key] : [item[key]];
    for (const candidate of candidates) {
      const type = String(candidate?.type || candidate?.$?.type || "").toLowerCase();
      const medium = String(candidate?.medium || candidate?.$?.medium || "").toLowerCase();
      const image = candidateImageUrl(candidate, baseUrl);
      if (image && !type.startsWith("audio/") && !type.startsWith("video/")
        && medium !== "video" && (type.startsWith("image/") || medium === "image" || looksLikeImageUrl(image))) return image;
    }
  }

  for (const key of ["media:thumbnail", "mediaThumbnail"]) {
    const candidates = Array.isArray(item[key]) ? item[key] : [item[key]];
    for (const candidate of candidates) {
      const image = candidateImageUrl(candidate, baseUrl);
      if (image) return image;
    }
  }

  const encodedContent = String(item.contentEncoded || item.content || "");
  const metaImage = encodedContent.match(
    /<meta\b(?=[^>]*\bproperty\s*=\s*["']og:image["'])(?=[^>]*\bcontent\s*=\s*["']([^"']+)["'])[^>]*>/i,
  );
  return candidateImageUrl(metaImage?.[1], baseUrl) || PLACEHOLDER_IMAGE;
}

function articleFromEntry(item, feed, categories, now) {
  const title = cleanText(item.title, 240);
  const sourceUrl = safeHttpUrl(item.link || item.guid);
  if (!title || !sourceUrl) return null;

  const summary = cleanText(
    item.contentSnippet || item.summary || item.description || item.content || item.itunes?.summary,
  );
  const feedCategory = cleanText(feed.category, 80) || "World";
  const category = categories.find((row) =>
    row.name_en?.toLowerCase() === feedCategory.toLowerCase()
    || row.name_ar === feedCategory
    || String(row.id) === feedCategory,
  ) || categories[0];
  if (!category) throw new Error("No news categories are configured.");

  const parsedDate = Date.parse(item.isoDate || item.pubDate || "");
  const publishedAt = Number.isFinite(parsedDate) ? new Date(parsedDate).toISOString() : now().toISOString();
  const imageUrl = extractImage(item, sourceUrl);
  return {
    title,
    source_url: sourceUrl,
    summary,
    body: summary,
    image_url: imageUrl,
    published_at: publishedAt,
    source_name: cleanText(feed.source_name, 120),
    category: feedCategory,
    category_id: category.id,
    author_name: cleanText(feed.source_name, 120),
    source: cleanText(feed.source_name, 120),
    status: "published",
    is_external: true,
  };
}

async function readLimitedResponse(response) {
  if (!response.ok) throw new Error(`Feed request failed with HTTP ${response.status}.`);
  const declaredSize = Number(response.headers.get("content-length"));
  if (declaredSize > MAX_FEED_BYTES) throw new Error("Feed response exceeds the 5 MB limit.");

  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_FEED_BYTES) throw new Error("Feed response exceeds the 5 MB limit.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function fetchActiveFeeds(client, {
  fetchImpl = fetch,
  parser = new Parser({
    customFields: {
      item: [
        ["media:content", "media:content", { keepArray: true }],
        ["media:thumbnail", "media:thumbnail", { keepArray: true }],
        ["content:encoded", "contentEncoded"],
      ],
    },
  }),
  now = () => new Date(),
  logger = console,
} = {}) {
  const { data: feeds, error: feedsError } = await client
    .from("wm_external_feeds")
    .select("*")
    .eq("is_active", true);
  if (feedsError) throw feedsError;

  const { data: categories, error: categoriesError } = await client
    .from("wm_categories")
    .select("id,name_ar,name_en")
    .order("position");
  if (categoriesError) throw categoriesError;

  const results = [];
  for (const feed of feeds || []) {
    try {
      const url = safeHttpUrl(feed.url);
      if (!url) throw new Error("Feed URL must use HTTP or HTTPS.");
      const response = await fetchImpl(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml" },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        redirect: "error",
      });
      const xml = await readLimitedResponse(response);
      const parsed = await parser.parseString(xml);
      const rows = (parsed.items || [])
        .map((item) => articleFromEntry(item, feed, categories || [], now))
        .filter(Boolean);

      if (rows.length) {
        const { error } = await client
          .from("wm_news_articles")
          .upsert(rows, { onConflict: "source_url", ignoreDuplicates: true });
        if (error) throw error;
      }
      const fetchedAt = now().toISOString();
      const { error: updateError } = await client
        .from("wm_external_feeds")
        .update({ last_fetched_at: fetchedAt, last_error: null })
        .eq("id", feed.id);
      if (updateError) throw updateError;
      results.push({ feed: feed.name, processed: rows.length, error: null });
    } catch (error) {
      const message = cleanText(error?.message || error, 500) || "Unknown feed error.";
      logger.error(`External feed "${feed.name}" failed: ${message}`);
      const { error: updateError } = await client
        .from("wm_external_feeds")
        .update({ last_fetched_at: now().toISOString(), last_error: message })
        .eq("id", feed.id);
      if (updateError) logger.error(`Could not update feed "${feed.name}" error state: ${updateError.message}`);
      results.push({ feed: feed.name, processed: 0, error: message });
    }
  }
  return results;
}
