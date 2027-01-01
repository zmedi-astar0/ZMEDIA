// قسم الأخبار الخارجية وأماكن الإعلانات. مستقل عن منشورات الموقع.
import supabaseConfig from "./supabase-config.js";

const REMOTE = "https://raw.githubusercontent.com/zmedi-astar0/ZMEDIA/main/data/external-news.json";
const webUrl = (value) => /^https?:\/\//i.test(String(value || "")) ? String(value) : "";

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}

function card(item) {
  const link = { href: webUrl(item.url), target: "_blank", rel: "noopener noreferrer" };
  const image = webUrl(item.image) && el("img", { className: "news-cover", src: item.image, alt: "", loading: "lazy" });
  if (image) image.onerror = () => image.parentElement.remove();
  const date = item.date ? new Date(item.date).toLocaleDateString("ar-EG", { dateStyle: "medium" }) : "";
  return el("article", { className: "card" },
    image && el("div", { className: "img" }, image),
    el("div", { className: "bd" },
      el("div", { className: "article-meta" }, el("time", { textContent: date }),
        el("span", { className: "source-badge", textContent: item.source })),
      el("h3", { textContent: item.title }),
      el("p", { className: "post-excerpt", textContent: item.summary }),
      el("small", { textContent: [item.author && `بقلم: ${item.author}`, item.license].filter(Boolean).join(" · ") }),
      el("a", { ...link, className: "btn ghost external-source-link", textContent: "اقرأ في المصدر" })));
}

async function readNews() {
  for (const url of [REMOTE, "data/external-news.json"]) {
    try {
      const response = await fetch(url, { cache: "no-cache" });
      if (!response.ok) continue;
      const data = await response.json();
      if (data.items?.length) return data.items;
    } catch {}
  }
  return [];
}

async function showNews() {
  const items = await readNews();
  if (!items.length) return;
  let shown = 0;
  const grid = document.querySelector("#feed-grid");
  const more = document.querySelector("#feed-more");
  const next = () => {
    grid.append(...items.slice(shown, shown += 9).map(card));
    more.hidden = shown >= items.length;
  };
  more.onclick = next;
  next();
  document.querySelector("#feed").hidden = false;
}

async function showAds() {
  const response = await fetch(`${supabaseConfig.url}/rest/v1/wm_ads?select=slot,image_url,link_url,title&is_active=eq.true`, {
    headers: { apikey: supabaseConfig.publishableKey },
  });
  if (!response.ok) return;
  for (const ad of await response.json()) {
    const slot = document.querySelector(`[data-ad-slot="${CSS.escape(ad.slot)}"]`);
    if (!slot || !webUrl(ad.image_url) || !webUrl(ad.link_url)) continue;
    slot.append(el("a", { href: ad.link_url, target: "_blank", rel: "noopener sponsored" },
      el("small", { textContent: "إعلان" }),
      el("img", { src: ad.image_url, alt: ad.title || "إعلان", loading: "lazy" })));
    slot.hidden = false;
  }
}

showNews();
showAds().catch(() => {});
