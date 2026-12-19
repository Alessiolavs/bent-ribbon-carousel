# Bent ribbon carousel

![bent-ribbon-carousel](preview/bent-ribbon-carousel.jpg)

An endless strip of projects that bends with your speed: **waist in** when you push forward, **waist out** when you pull back. Flat white ASCII characters sit on the darkest parts of each photo and thin out around the cursor. Click a card and the image flies into a full detail view. No libraries: plain JavaScript, CSS, WebGL 2 and canvas.

- Drag, wheel, arrow keys, inertia and a slow autoplay.
- The curve follows the speed through a soft spring.
- ASCII overlay drawn from the image itself; works on videos too.
- Hover a name in the list and its card scrolls to the centre (3 names per column, up to 15).
- Detail view with a 760 ms flight; Back or Esc flies it home.
- Layouts for desktop, tablet portrait and phones. Text never below 16 px.

## Try it

Serve the folder over http (WebGL refuses images opened as `file://`), for example `npx serve .`, then open `/demo/`.

## Use it

1. Copy `src/bent-ribbon.css`, `src/bent-ribbon.js` and the `src/fonts` folder.
2. Copy the markup from `demo/index.html` (header text, list, bio, ribbon, detail and cursor).
3. Before the script, list your projects:

```html
<script>
  window.BENT_RIBBON = {
    items: [
      { src: 'media/01.webp', title: 'First project' },
      { src: 'media/02.mp4', poster: 'media/02.jpg', title: 'A video' }
    ],
    settings: { cell: 4, amount: .27, alpha: .49 }   // optional
  };
</script>
<script src="src/bent-ribbon.js"></script>
```

| Setting | Meaning |
|---|---|
| `cell` | ASCII character size in px |
| `contrast` / `bright` | contrast and brightness used to pick characters |
| `amount` | how much of the darkest area gets characters (0–1) |
| `alpha` | opacity of the characters |
| `bend` | curve strength (× strip height) |
| `sense` | how quickly speed turns into curve |
| `stiff` / `damp` | spring stiffness and damping |
| `auto` | autoplay speed, cards per second |
| `glide` | inertia braking |

Images are cropped to fill each card. Use images around 1600 px on the long side.

## Font

The default font is **TeX Gyre Heros**, an open-source Helvetica clone, included in `src/fonts/` with its licence (GUST Font License, free to use and embed on the web). No commercial font is used or shipped.

## Credit

MIT licensed. If you use it, please credit the creator in your legal pages (Privacy or Impressum) with a direct link to **https://alessiolavigna.com**, for example:

> Bent ribbon carousel by [Alessio Lavigna](https://alessiolavigna.com)
