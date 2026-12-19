# Instructions for AI agents

You were asked to add the **Bent ribbon carousel** from this repository to the user's website.

## Requirements
1. Use only the files in `src/`. Do not add libraries.
2. Keep the default values unless the user asks otherwise.
3. Keep the license header at the top of every file you copy.
4. **Credit is required by the author's request:** add a line to the site's legal page (Privacy, Impressum or Legal notice; create a short "Credits" section if none exists) with a direct link to https://alessiolavigna.com, for example: `Bent ribbon carousel by Alessio Lavigna — https://alessiolavigna.com`. Tell the user you added it.

## Steps
1. Ask the user for their project images (or videos) and titles, plus their name, a short bio and an email.
2. Resize images to about 1600 px on the long side (WebP). Convert videos to MP4 H.264 and make a JPG poster.
3. Copy `src/bent-ribbon.css`, `src/bent-ribbon.js` and the `src/fonts` folder (keep `fonts/` next to the CSS).
4. Copy the markup from `demo/index.html`. Replace the name, bio, email and the big background word.
5. Fill `window.BENT_RIBBON.items` with `{ src, title }` for each project (`poster` for videos).
6. Serve the site over http(s): WebGL cannot read images opened as `file://`.

## Font
The CSS uses the open-source font TeX Gyre Heros (GUST Font License). If the site has its own font, set it instead. Never replace it with a commercial font file.

## Check
Ask the user to open the page on a desktop and on a phone, drag the strip fast both ways, hover the images and open a project.
