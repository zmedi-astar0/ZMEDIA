import test from "node:test";
import assert from "node:assert/strict";
import { cleanText, extractImage, fetchActiveFeeds } from "../services/news-aggregator.js";

test("cleans markup and bounds external summaries", () => {
  assert.equal(cleanText("<p>Hello &amp; <b>world</b></p><script>bad()</script>"), "Hello & world");
  assert.equal(cleanText("&amp;lt;script&amp;gt;bad()&amp;lt;/script&amp;gt;"), "");
  assert.equal(cleanText("x".repeat(400)).length, 300);
});

test("extracts media URLs safely and uses a placeholder otherwise", () => {
  assert.equal(extractImage({ "media:content": [{ $: { url: "https://cdn.example/image.jpg" } }] }), "https://cdn.example/image.jpg");
  assert.equal(extractImage({ contentEncoded: '<meta property="og:image" content="https://cdn.example/og.png">' }), "https://cdn.example/og.png");
  assert.equal(extractImage({ contentEncoded: '<meta property="og:image" content="/og.png">' }, "https://news.example/story"), "https://news.example/og.png");
  assert.equal(extractImage({ enclosure: { url: "https://cdn.example/image.jpg" } }), "https://cdn.example/image.jpg");
  assert.equal(extractImage({ enclosure: { url: "https://cdn.example/track.mp3", type: "audio/mpeg" } }), "og-image.jpg");
  assert.equal(extractImage({ enclosure: { url: "javascript:alert(1)", type: "image/jpeg" } }), "og-image.jpg");
});

test("imports feed entries as short external articles and records per-feed errors", async () => {
  const state = {
    feeds: [
      { id: "ok", name: "Good feed", source_name: "Example", url: "https://feeds.example/rss", category: "World", is_active: true },
      { id: "bad", name: "Broken feed", source_name: "Broken", url: "https://feeds.example/bad", category: "World", is_active: true },
    ],
    articleRows: [],
    updates: [],
  };
  const client = {
    from(table) {
      return {
        select() {
          return {
            eq: async () => ({ data: state.feeds, error: null }),
            order: async () => ({ data: [{ id: 1, name_en: "World", name_ar: "عالمي" }], error: null }),
          };
        },
        upsert(rows, options) {
          state.articleRows.push({ rows, options });
          return Promise.resolve({ error: null });
        },
        update(row) {
          return { eq: async (_column, id) => { state.updates.push({ table, id, row }); return { error: null }; } };
        },
      };
    },
  };
  const fetchImpl = async (url, options) => {
    assert.equal(options.headers["User-Agent"], "ZMEDIA-NewsAggregator/1.0");
    if (url.endsWith("/bad")) return new Response("not xml", { status: 200 });
    const xml = `<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>Example</title><item><title>News &amp; updates</title><link>https://news.example/story</link><description>&lt;p&gt;Short summary&lt;/p&gt;</description><pubDate>Fri, 26 Dec 2025 10:00:00 GMT</pubDate><enclosure url="https://cdn.example/story.png" type="image/png"/></item><item><title>More news</title><link>https://news.example/more</link><media:content url="https://cdn.example/more.png" medium="image"/></item></channel></rss>`;
    return new Response(xml, { status: 200, headers: { "content-length": String(xml.length) } });
  };
  const results = await fetchActiveFeeds(client, {
    fetchImpl,
    now: () => new Date("2025-12-26T12:00:00.000Z"),
    logger: { error() {} },
  });

  assert.equal(state.articleRows.length, 1);
  const article = state.articleRows[0].rows[0];
  assert.equal(article.title, "News & updates");
  assert.equal(article.summary, "Short summary");
  assert.equal(article.body, "Short summary");
  assert.equal(article.is_external, true);
  assert.equal(article.image_url, "https://cdn.example/story.png");
  assert.equal(state.articleRows[0].rows[1].image_url, "https://cdn.example/more.png");
  assert.equal(state.articleRows[0].options.onConflict, "source_url");
  assert.equal(state.articleRows[0].options.ignoreDuplicates, true);
  assert.equal(results[0].error, null);
  assert.match(results[1].error, /Non-whitespace before first tag/);
  assert.match(state.updates.find((update) => update.id === "bad").row.last_error, /Non-whitespace before first tag/);
});
