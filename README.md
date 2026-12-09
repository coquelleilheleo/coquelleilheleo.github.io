# Léo Coquelle Ilhe · e-Portfolio

Electrical engineering apprentice (3EA) at ENSEEIHT, Toulouse, and apprentice at RTE.

Live site: https://coquelleilheleo.github.io

Six tabs, following the ENSEEIHT FISA framework: Welcome, Projects, Career, Mobility, Passions, Civic Engagement.

The site is one page, `index.html`. The CV and cover letter are built from `career/cv.html` and `career/cover-letter.html`.

## 3D map

The interconnector map (Mobility) is written in `src/scenes.js`, with the map outlines in `src/europe.json` (Natural Earth, via world-atlas 2.0.2). It is bundled with three.js 0.187.0 into `js/scenes.js`, which the page loads as a module. To rebuild after editing:

```
npm i --no-save three@0.187.0 esbuild@0.25.0
npx esbuild src/scenes.js --bundle --minify --format=esm --target=es2019 --legal-comments=eof --outfile=js/scenes.js
```
