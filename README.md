# Tracebrief

Turn a private Playwright trace into an offline HTML failure report or a Markdown comment for a GitHub issue. Open a ZIP locally, choose the evidence a maintainer needs, edit sensitive values and preview exactly what you will share.

[中文使用指南](README.zh-CN.md)

## Try the checkout failure

1. Open [index.html](index.html) on GitHub, choose **Download raw file**, then open the downloaded file in desktop Chrome. Everything the editor needs is inside that file.
2. Click **Try checkout demo**. A recorded test submits an order to a fictional store. The server returns HTTP 503 and the confirmation message times out.
3. The inspector opens on the failed wait. Select **Error message**. Expand **Page text** and choose the checkout error. In **Network**, select the POST request and choose **Status** and **URL path**.
4. Click **Review export**. Download **Offline HTML** for the complete report, including approved crops. Choose **GitHub Markdown** for text you can paste into an issue.

The [example report](examples/report.html) shows one possible result. Download it to view the rendered report. The [example trace](examples/checkout.zip) is a real Playwright Chromium recording with fictional data and machine-specific stacks removed.

![Reviewing selected fields of a failed checkout request in Tracebrief](examples/editor.png)

## Use your own recording

Record a test using Playwright's tracing option, then open its trace ZIP in Tracebrief.

```sh
npx playwright test --trace on
```

Selecting a step includes its displayed method name and outcome. A checkbox next to a field includes that field and its parent step. You can edit each checked value, including URLs embedded in messages and identifiers in path segments. Unchecking the step clears its optional evidence. Network fields can be selected independently. Opening another trace or closing the editor clears the in-memory draft.

**Screenshot regions.** On a browser action, click **Inspect recorded frame** to view the latest available frame from the same page at or before the step end. Its age is shown in milliseconds. Drag a rectangle or enter its pixel coordinates and click **Include this crop**. The HTML contains a newly encoded PNG of that rectangle. Markdown points readers to the HTML when a crop is present.

## What crosses the export boundary

| Source material | What the report can contain |
| --- | --- |
| Actions | Selected step method and outcome. Optional recorded title, duration, selector, error message and individual page-text fragments. |
| Network | Individually chosen method, status and URL pathname. Protocol, host, query, fragment, headers, cookies and bodies are excluded by the reader. |
| Images | Pixels inside each accepted rectangle, rasterized into a new PNG. |
| Author input | The report title, context and edits visible in the recipient preview. |
| Trace metadata | ZIP filename, source files, attachments, stacks, console and raw DOM are excluded from report construction. |

Review the actual text and image pixels in **Export preview**. Selected text can contain private values. The report renderer receives only the current selection. HTML uses escaped text and a restrictive content security policy. Markdown wraps evidence in literal code blocks. The app loads local bytes in browser memory, uses no analytics or remote fonts, and requires no server or account.

## Compatibility and limits

Tested with desktop Chrome and Playwright **1.57.0** (trace schema **8**), using both the library tracing API and a Playwright Test failure containing runner and browser streams. Other schema versions are best effort. Multiple streams are listed separately on the timeline, so a runner assertion and its underlying browser action may both appear.

The editor reads action events, HAR-style network events, main-frame snapshot text and screencast images. It lists up to 80 text fragments per snapshot and displays up to 1,600 characters per imported string. It does not replay a page or create a ZIP for Playwright Trace Viewer. Captures without snapshots or screencast data still support whatever actions and requests were recorded.

Archive limits are 128 MiB compressed, 32 MiB per event stream, 96 MiB total event-stream data, 200,000 events and 30,000 archive entries. Individual frame files are limited to 8 MiB. Large traces may pause the tab during parsing.

## Develop and test

The distributable is checked in. To rebuild after editing `src/`, run:

```sh
python3 scripts/build.py
```

Browser regression tests use Node.js 20+ and Playwright as a development dependency:

```sh
npm install
npx playwright install chromium
npm test
```

Set `CHROME_PATH` to use an installed Chrome executable. The runner integration check uses a second recorded fixture under `tests/fixtures/`, with sources and machine-specific metadata removed. Set `RUNNER_TRACE` to exercise your own equivalent failing `toHaveText` trace. The default tests open the built HTML directly from disk and cover import, explicit selection, DOM references, network exclusions, pixel cropping, byte-identical preview/downloads, multiple streams, malformed ZIP recovery and zero outgoing HTTP requests.

Use `npm run demo` to record a fresh checkout fixture and rebuild the editor. Test data is served through Playwright's local request routing. The checked-in fixture can be used without installing any dependencies.

The original project code uses the [MIT license](LICENSE). The vendored JSZip distribution includes its own [license notice](vendor/JSZip-LICENSE.md).
