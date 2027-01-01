import test from "node:test";
import assert from "node:assert/strict";
import { toItem } from "../scripts/build-feed.js";

test("maps a feed entry with author and inline image", () => {
  const item = toItem({ title: "خبر", link: "https://news.example/a", creator: "كاتب",
    contentEncoded: '<img src="https://cdn.example/a.jpg">', isoDate: "2026-12-30T10:00:00Z" }, { source: "مصدر" });
  assert.equal(item.image, "https://cdn.example/a.jpg");
  assert.equal(item.author, "كاتب");
  assert.equal(toItem({ title: "x", link: "javascript:alert(1)" }, {}), null);
});
