# NitWaveHDR
Client-side SDR to HDR converter. https://github.com/settjm17/NitWaveHDR

## Run
No dependencies and no build step: `python3 -m http.server 8000`, then open http://localhost:8000.
Production: upload these files as they are to any static host.

## Changes
- HDR view displays the actual encoded Ultra HDR JPEG (or HDR PNG) instead of only an SDR-range canvas.
- Preview and export share one encoder function. Export-dialog preview now frames before processing, like export.
- Fixed oversized blur background in small previews; Ctrl/Cmd shortcuts no longer trigger view keys.
- Removed the Clear/Tinted slider. Added GitHub and Buy Me a Coffee links and `styles/console.css`.

## Limitations
- True HDR needs an HDR display and a browser that renders gain maps or PQ PNG; others show the SDR rendition.
- Preview is processed at up to 1200 px, so fine detail can differ from full-size export.
- EXR and Radiance cannot be shown by browsers; their preview uses Ultra HDR JPEG.
- Proof EV, diagnostic views, and the export-dialog preview are SDR-range canvas renderings.
