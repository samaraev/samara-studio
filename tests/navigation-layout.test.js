// The top navigation bar: a structural guard against the clipping and overlap it used to have.
//
// The old bar had a fixed height (`h-14`) around a single non-wrapping row. On a narrow viewport the
// items could not fit and could not wrap, so they overflowed their own header: clipped at the
// viewport edge and painted over the page. These assertions keep the fix in place.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const shell = readFileSync(new URL("../src/components/shell/AppShell.jsx", import.meta.url), "utf8");
const header = shell.slice(shell.indexOf("<header"), shell.indexOf("</header>"));
const main = shell.slice(shell.indexOf("<main"), shell.indexOf("</main>") + 7);

test("the header is sticky above the page, not layered under it", () => {
  assert.match(header, /sticky top-0/, "the bar stays at the top while the page scrolls");
  assert.match(header, /z-40/, "the bar sits above every page surface");
  assert.match(header, /border-b hairline/, "the bar keeps its separating edge");
});

test("the header has no fixed height, so its own content cannot be clipped", () => {
  assert.doesNotMatch(header, /\bh-14\b/, "a fixed height is what clipped the wrapped items");
  assert.doesNotMatch(header, /overflow-hidden/, "nothing in the bar is hidden from the user");
  assert.match(header, /py-2/, "the bar sizes itself from its content");
});

test("the navigation wraps instead of overflowing", () => {
  assert.match(header, /flex-wrap items-center/, "the bar may use a second row rather than overflow");
  assert.match(header, /order-3 flex w-full flex-wrap/, "the links take their own full-width row on a phone");
  assert.match(header, /sm:w-auto sm:min-w-0 sm:flex-1/, "and share the single row from small screens up");
  assert.doesNotMatch(header, /overflow-x-auto/, "the navigation never needs horizontal scrolling");
  assert.doesNotMatch(header, /whitespace-nowrap/, "labels are never forced onto one line");
});

test("labels collapse before they can collide with the account controls", () => {
  assert.match(header, /hidden lg:inline/, "labels appear only where there is room for them");
  assert.match(header, /order-2 ml-auto flex shrink-0/, "the account controls stay pinned right and never shrink");
  assert.match(header, /order-1 flex shrink-0/, "the wordmark keeps its size");
});

test("page content starts below the bar with its own spacing", () => {
  assert.match(main, /max-w-\[1400px\]/, "content shares the bar's width");
  assert.match(main, /pt-6/, "content is offset on a phone");
  assert.match(main, /sm:pt-8/, "and on a desktop");
  assert.match(main, /w-full/, "content never exceeds the viewport");
});

test("every customer page renders inside the same shell", () => {
  for (const file of ["dashboard", "billing", "jobs", "create", "preferences", "report", "projects.new"]) {
    const source = readFileSync(new URL(`../src/routes/_authed/${file}.jsx`, import.meta.url), "utf8");
    assert.match(source, /<AppShell/, `${file} uses the shared header`);
  }
});