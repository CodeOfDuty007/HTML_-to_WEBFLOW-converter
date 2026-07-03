# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A Webflow Designer Extension (built on `@webflow/webflow-cli`) that lets a user paste or drag-and-drop a raw `.html` file into a panel UI and have it compiled into live Webflow canvas elements — DOM nodes, tags, attributes, and generated Style classes — inside the currently selected element in the Webflow Designer.

## Commands

- `npm run dev` — installs deps, then runs the Webflow extension dev server and webpack in watch mode concurrently (`concurrently "webflow extension serve" "npm run watch-webpack"`). Serves `public/` and prints a Development URL to paste into Webflow Designer's Apps panel.
- `npm run build` — production webpack build followed by `webflow extension bundle`, producing `bundle.zip` in the repo root for distribution/upload to the Webflow Marketplace.
- `npm run watch-webpack` / `npm run build-webpack` — webpack only (development watch / production build), output goes to `public/bundle.js`.
- `npm run lint` — ESLint over the whole repo (flat config in `eslint.config.mjs`, mirrored by the legacy `.eslintrc` also present).

There is no test suite and no typecheck script; `tsc` type errors surface only via `ts-loader` during a webpack build.

## Architecture

Everything lives in a single component: `src/App.tsx`. `src/index.tsx` just mounts `<App />` into `#root` in `public/index.html`. There is no routing, no state management library, no backend — the whole extension is one React component that talks directly to the injected `webflow` global (typed as `any`; real types come from `@webflow/designer-extension-typings` but aren't imported here).

`App.tsx` implements an HTML → Webflow AST → live-canvas compiler in four stages, run in this order inside `handleConvert`:

1. **CSS extraction (`extractAndParseCSS`)** — regex-based (not a real CSS parser) extraction from the raw HTML string:
   - CSS custom properties (`--var: value`) into `cssVars`.
   - Tailwind-style JSON-ish color tokens (`"name": "#hex"`) into `tailwindColors`.
   - `<style>` tag contents, with `@media` blocks and comments stripped, parsed into `customBlocks` keyed by bare selector (only simple tag/class selectors are captured; anything with a space, `:`, or `*` is dropped). A hardcoded `UNSUPPORTED_PROPS` list (`animation`, `transition`, `will-change`, `content`, `pointer-events`, etc.) is filtered out because Webflow's Style API rejects them. `var(--x)` references are resolved against `cssVars`.

2. **Tailwind translation (`getLayoutStyles`)** — a large if-chain mapping a subset of Tailwind utility class names (flex/grid, spacing scale `p-*`/`m-*`/`gap-*` at 4px per unit, sizing, position, border, text size, tracking, etc.) to inline CSS property/value pairs. This is intentionally partial — only classes actually seen in target imports are covered. Extend it here when new Tailwind classes need support.

3. **AST building (`parseHTMLToAST`)** — parses the HTML string via `DOMParser` and walks it into a plain-object tree (`{ type: 'element'|'text', tag, classes, attributes, children }`). `FORBIDDEN_TAGS` (script, style, svg and svg children, iframe) are dropped entirely. Empty, class-less, attribute-less `div`s collapse to `null` and are pruned.

4. **Live construction (`handleConvert` → `constructTree`)** — recursively builds the AST directly onto the currently `webflow.getSelectedElement()`-selected canvas node:
   - Appends a live DOM element (`webflow.elementPresets.DOM`) to the parent *before* configuring it (the API requires the node to exist in the tree first — see the `SURGICAL FIX` comment; this ordering fixed a crash and should not be reverted casually).
   - Sets the tag, then attributes (skipping `style`/`class`, upgrading `http://` to `https://`).
   - Merges CSS from three sources in priority order: tag-level `customBlocks[tag]`, then per-class `customBlocks['.class']` + Tailwind-translated styles, then Tailwind color-utility classes (`bg-*`/`text-*`/`border-*`) resolved via `tailwindColors`.
   - If any CSS resulted, joins the node's original class names into one combined "master class" name (truncated to 55 chars), reuses an existing Webflow style of that name via `webflow.getStyleByName` or creates one via `webflow.createStyle`, and applies each property with `style.setProperty` (individual property failures are caught and logged, not fatal).
   - Recurses into children; text nodes become a child `span` with `setTextContent`.

Because this all runs against the live Webflow Designer API, most of `constructTree` is unavoidably sequential `await`-per-node/per-property — this is deliberate, not an oversight, since Webflow's extension API requires elements to be inserted before they can be mutated.

## Config notes

- `webflow.json` — Webflow CLI config: `publicDir` is `public`, `apiVersion` "2".
- `tsconfig.json` targets ES2017, JSX via `react-jsx`, output dir `public` (though webpack, not `tsc`, is what actually emits `public/bundle.js`).
- Both `.eslintrc` (legacy) and `eslint.config.mjs` (flat config) exist with equivalent rules; the flat config is what actually runs under ESLint 9. Notable rules: `no-explicit-any` and `explicit-function-return-type` are off (the `webflow` global and AST nodes are `any` throughout by design), but `no-floating-promises`/`no-misused-promises`/`require-await` are enforced.
- `public/bundle.js` and `public/bundle.js.LICENSE.txt` are build output, not source — edit `src/App.tsx`, not the bundle.
