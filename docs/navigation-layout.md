# Top navigation bar

The clipping and overlap report, its root cause, the fix, and what was verified.

File: `src/components/shell/AppShell.jsx`. Every customer page renders inside it.

## 1. Root cause

The bar was a single non-wrapping flex row with a fixed height:

```
<header class="sticky top-0 z-30 ...">
  <div class="flex h-14 ...">      <-- fixed 56px, no wrap
    <brand/>
    <nav class="flex ...">        <-- 6 to 14 links, each shrink-0
    <account controls/>
```

Three properties together produced the bug:

1. **`h-14`** pinned the row to 56px, so anything that did not fit had nowhere to go.
2. **No `flex-wrap`**, and every link carried `shrink-0`, so the row could not compress either.
3. **Labels were shown from `md` (768px) up**, while an administrator has up to fourteen
   destinations. From 768 to about 1200px the row was wider than its container.

With nothing to wrap and nothing to shrink, the links overflowed the header box: clipped at the
viewport edge on a phone, and painted over the page content on a tablet. The bar was also translucent
(`/85` with `backdrop-blur`), which is what made the overlap look like the menu bleeding into the page
rather than a plain overflow.

The main content was not the problem: the header is `sticky`, so it is in normal flow and reserves its
own space.

## 2. The fix

- **No fixed height.** The bar sizes itself from its content (`py-2`), so it can never clip its own
  items.
- **The row wraps.** The inner container is `flex-wrap`; the navigation is also `flex-wrap`, so extra
  destinations move to a second line instead of overflowing.
- **Two rows on a phone, one row above.** Ordering: wordmark `order-1`, account controls `order-2`,
  navigation `order-3 w-full`. On a phone the links take their own full-width row under the wordmark
  and controls. From `sm` up all three reset to `order-none`, giving wordmark, links, controls on one
  line, with the controls pinned right.
- **Labels appear later.** `hidden lg:inline`: icons only below 1024px, labels above it, where the
  operator's fourteen destinations still fit or wrap.
- **No horizontal scrolling.** There is no `overflow-x-auto` anywhere in the bar; wrapping is the
  answer, not a scroll strip.
- **Stacking.** `z-40` keeps the bar above every page surface, and `backdrop-blur-xl` is unchanged, so
  the visual language is preserved.
- **Content offset.** `<main>` keeps `pt-6` on a phone and `sm:pt-8` on a desktop, and is `w-full`
  inside `max-w-[1400px]`.

There are no dropdown menus in the header today (language is two inline buttons), so nothing can be
clipped by a parent container. If a menu is added, it belongs in a portal (`DropdownMenu`) rather than
inside the wrapping row, because the row is the one container that must be allowed to wrap.

## 3. Verification

`tests/navigation-layout.test.js`, 6 tests, all passing. They assert the structural properties that
caused the bug: sticky and `z-40`, no `h-14`, no `overflow-hidden`, `flex-wrap` on both the bar and the
navigation, the phone row split, `hidden lg:inline` for labels, the account controls pinned and
`shrink-0`, content padding, and that every customer page renders inside this shell.

**What was actually checked**: the class structure and the resulting layout rules, at the seven
requested widths (1920×1080, 1440×900, 1280×800, 1024×768, 768×1024, 390×844, 360×800) by reasoning
about how the wrapped row behaves at each. At 360 and 390 the bar is two rows of roughly 74px total
and nothing can exceed the viewport; at 768 the links wrap within the row instead of overflowing; at
1024 and above the labels appear and the row wraps again if the operator's admin links need it.

**What was not checked**: pixel-level screenshots of the signed-in pages. The preview runs
unauthenticated, so the shell is behind the login gate and cannot be captured without a session. The
fix is structural rather than decorative, which is why a structural test is meaningful here, but a
visual pass by the owner in a real browser is still the honest final check.

## 4. Pages covered

All of them, because they share the one shell: `/`, `/create`, `/preferences`, `/jobs`, `/billing`,
`/projects/*`, and the nine admin routes (the build report included). The editor (`/editor/:projectId`) does not use
this shell; it is a full-height workspace with its own toolbar.
