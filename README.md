# HTML to Webflow

![HTML markup turns into a nested element tree and a styled card](docs/converter.svg)

A Webflow Designer extension that turns a pasted HTML fragment or a dropped file into editable canvas elements. It reads the document body, maps supported styles and appends the result under the selected element.

[Example card](examples/card.html) · [Converter source](src/App.tsx) · [Designer API](https://developers.webflow.com/designer/reference/introduction)

## Try a small import

Use Node.js 22, npm and a Webflow workspace where you can test a Designer extension. Start with a blank page or a duplicate. Each import **adds elements** to the selection.

```sh
npm ci
npm run dev
```

The development script starts the Webflow extension server and the webpack watcher. Copy the development URL from the terminal into the Designer's Apps panel and open the extension there.

1. Select **Body** on the canvas.
2. Drop [card.html](examples/card.html) into the text area or paste its contents.
3. Choose **Compile Structural Layout**. In the Navigator, look for a section containing a label, a heading and a paragraph.
4. Change the heading in Designer to check that it is editable. Undo the import before running it again if you want only one copy.

## What carries over

| Source | How the importer treats it |
| --- | --- |
| HTML | Walks the body tree and creates Webflow DOM elements and text nodes |
| CSS | Reads embedded styles and inline background images. Supports simple class, tag and two-level descendant rules |
| Utilities | Maps a subset of Tailwind layout, spacing and color classes |
| Complex styling | Filters media queries and several animation properties. Complex selectors and responsive behavior need manual review |

Bring required CSS into the HTML before importing. Review links, image paths and breakpoints in Designer. The extension builds layout and does not reproduce a page's JavaScript behavior.

## Build

```sh
npm run build-webpack
npm run build
```

The first command compiles the React and TypeScript entry point into [public/](public/). The second repeats the production compilation and packages the extension with the Webflow CLI. Edit [src/App.tsx](src/App.tsx) and [src/index.tsx](src/index.tsx) instead of the generated bundle. [webflow.json](webflow.json) selects the public directory and API version.
