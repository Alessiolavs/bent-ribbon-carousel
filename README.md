# Bent ribbon carousel

![bent-ribbon-carousel](preview/bent-ribbon-carousel.jpg)

An endless strip of projects that bends with your speed: **waist in** when you push forward, **waist out** when you pull back. Flat dark ASCII characters (20 %) sit on the lightest parts of each photo, and the top and bottom edges fray into characters. Click a card and an animated transition opens the detail view. A **+** button switches between the ASCII version and a clean version. No libraries: plain JavaScript, CSS, WebGL 2 and canvas.

- Drag, wheel, arrow keys, inertia and a slow autoplay.
- The curve follows the speed through a soft spring.
- ASCII overlay drawn from the image itself; works on videos too.
- Hover a name in the list and its card scrolls to the centre; click or tap it to open the project (3 names per column, up to 15). On phones the whole list shows in 2 columns.
- Frayed edges: near the top and bottom edge the photo turns into characters; the dark parts reach further.
- Animated page transition with characters and a bending mask: 1 Unroll, 2 Wave (default), 3 Resolution. Back or Esc plays it in reverse.
- About page: the same detail view, opened from the **About** link with your portrait.
- **+** button bottom right: choose the ASCII version or the clean version (see below).
- Layouts for desktop, tablet portrait and phones. Text never below 16 px.

## Try it

Serve the folder over http (WebGL refuses images opened as `file://`), for example `npx serve .`, then open `/demo/`.

## Use it

1. Copy `src/bent-ribbon.css`, `src/bent-ribbon.js` and the `src/fonts` folder.
2. Copy the markup from `demo/index.html` (name, list, menu, ribbon, detail, **+** button and cursor).
3. Before the script, list your projects:

```html
<script>
  window.BENT_RIBBON = {
    items: [
      { src: 'media/01.webp', title: 'First project' },
      { src: 'media/02.mp4', poster: 'media/02.jpg', title: 'A video', text: 'Optional text for the detail page' }
    ],
    about: { src: 'media/portrait.webp', title: 'About', text: 'A short bio.' },   // optional
    transition: 2,   // 1 Unroll, 2 Wave, 3 Resolution
    ascii: true,     // start with the ASCII version
    settings: { cell: 4, amount: .27, alpha: .2 },   // optional
    edge: { eIn: 0, eOut: 12, eDark: 1.5, eJit: .3, eBand: .27 }   // optional
  };
</script>
<script src="src/bent-ribbon.js"></script>
```

| Setting | Meaning |
|---|---|
| `cell` | ASCII character size in px |
| `contrast` / `bright` | contrast and brightness used to pick characters |
| `amount` | how much of the lightest area gets characters (0–1) |
| `alpha` | opacity of the characters |
| `bend` | curve strength (× strip height) |
| `sense` | how quickly speed turns into curve |
| `stiff` / `damp` | spring stiffness and damping |
| `auto` | autoplay speed, cards per second |
| `glide` | inertia braking |

| Edge setting | Meaning |
|---|---|
| `eIn` | where the frayed edge starts, in characters inside the edge |
| `eOut` | where it ends, in characters outside the edge |
| `eDark` | how much further the dark parts of the photo reach |
| `eJit` | random grain of the edge |
| `eBand` | width of the band made of characters |

## The + button: ASCII or clean version

The **+** at the bottom right (grey like the name, 24 px) opens a small choice next to it:

- **ASCII**: the full version. Characters on the dark parts of the photos, frayed edges, and characters in the transition and in the detail.
- **No ASCII**: the same page without any characters. Clean photos, the strip still bends with speed, and the transition keeps its curved mask with a clean edge.

Click **+** again (it turns into ×) to close the choice. The active version is black, the other one grey. To start with the clean version, set `ascii: false`. To remove the choice, delete the `.plus` button and the `.opts` block from the markup.

Images are cropped to fill each card. Use images around 1600 px on the long side.

## Font

The default font is **TeX Gyre Heros**, an open-source Helvetica clone, included in `src/fonts/` with its licence (GUST Font License, free to use and embed on the web). No commercial font is used or shipped.

## Credit

MIT licensed. If you use it, please credit the creator in your legal pages (Privacy or Impressum) with a direct link to **https://alessiolavigna.com**, for example:

> Bent ribbon carousel by [Alessio Lavigna](https://alessiolavigna.com)
