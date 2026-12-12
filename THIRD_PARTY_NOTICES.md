# Third-party notices

PlanShift bundles or uses the following open-source packages. Versions are pinned in `package.json` and `package-lock.json`. Full license texts are available in each package under `node_modules/<name>` and from the project URLs below.

## Runtime dependencies (shipped in the app bundle)

| Package | Version | License | Project |
| --- | --- | --- | --- |
| react | 19.3.1 | MIT | https://react.dev |
| react-dom | 19.3.1 | MIT | https://react.dev |
| zod | 4.6.7 | MIT | https://zod.dev |
| dexie | 4.4.7 | Apache-2.0 | https://dexie.org |
| luxon | 3.7.2 | MIT | https://moment.github.io/luxon |
| ical.js | 2.2.1 | MPL-2.0 | https://github.com/kewisch/ical.js |
| workbox-window | 7.4.1 | MIT | https://developer.chrome.com/docs/workbox |

`ical.js` is used unmodified under the Mozilla Public License 2.0. Source is available at the project URL above; no files were modified.

## Build and test tooling (not shipped)

| Package | Version | License |
| --- | --- | --- |
| vite | 7.3.8 | MIT |
| @vitejs/plugin-react | 5.2.0 | MIT |
| vite-plugin-pwa | 1.3.0 | MIT |
| typescript | 5.9.3 | Apache-2.0 |
| vitest | 4.1.12 | MIT |
| @playwright/test | 1.66.0 | Apache-2.0 |
| fake-indexeddb | 6.2.9 | Apache-2.0 |
| @types/luxon | 3.7.6 | MIT |
| @types/node | 24.10.0 | MIT |
| @types/react | 19.3.3 | MIT |
| @types/react-dom | 19.3.0 | MIT |

## Fonts

| Font | Weights bundled | License | Project |
| --- | --- | --- | --- |
| DM Sans | 400, 500, 600, 700 (latin + latin-ext) | SIL OFL 1.1 | https://github.com/googlefonts/dm-fonts |
| Space Grotesk | 500, 600, 700 (latin + latin-ext) | SIL OFL 1.1 | https://github.com/floriankarsten/space-grotesk |

The WOFF2 files in `public/fonts/` are unmodified subsets of the upstream releases, self-hosted so the app works offline. The full OFL 1.1 text and copyright lines are in `public/fonts/OFL.txt`. No other third-party fonts or icon sets are bundled.

## Generated assets

The app icons in `public/icons/` were generated for this project with Python/Pillow (a yellow rounded square, black asterisk mark and coral dot on cream). They are original work released under the project license.

## AI providers

The optional AI gateway calls an OpenAI-compatible chat completions API configured by the operator. The provider is not bundled; its terms and privacy policy apply to requests the operator chooses to send. No provider SDK is included.
