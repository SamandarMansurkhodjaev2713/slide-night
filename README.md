# Slide Night

![A dark living room, a slide projector on a pile of books, a title card on the screen](docs/media/cover.jpg)

A site for a service that does not exist: you post your old slides, they come home with the files. The page is one evening in front of a projector. Scrolling presses its button: the mount rises, the drum turns a tooth, the next slide falls into the light, the lens hunts for focus, and the whole room takes on the colours of the new picture.

Whoever took these pictures was always a second late. There is nobody in any of them, only what they left.

The company, prices and terms are invented, and the order form sends nothing anywhere.

## Run

```sh
npm ci
npx playwright install chromium webkit
npm run dev       # http://localhost:5107
npm run check     # types, lint, formatting, build, browser tests
```

Node 22 or newer. The Blender scene needs Git LFS.

## What to try

- Step inside slides 2, 4 and 11: a button, or just go on scrolling. Drag to look round.
- Look closely at the last slide. It was taken tonight.
- Put a photo of your own in the gate (slide 8). It lights the room, and it never leaves the browser.
- Put your hand in the beam: move the pointer over the picture.
- Open the magazine and run along the fan.
- Change the language and watch the slide.
- Stay with slide 7 for a while.
- Turn the sound on and step inside again: water under the jetty, birds over the washing, a stove behind the window. All of it is synthesised, nothing is louder than -9 dB, and the page remembers the choice.
- Write the label on the order page, then come back: the evening is yours now, and the first slide says so.

## Structure

| Folder                     | Contents                                                                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/pages`, `src/content` | Templates and texts of all pages, built to plain HTML in English and Russian                                                                |
| `src/gl`                   | The room, the drum, the beam, the gate, the camera, depth of field and grain                                                                |
| `src/motion`               | The mechanism: cam, shutter, ratchet, fall, focus                                                                                           |
| `src/ui`, `src/state`      | The words, the magazine, the language, the form, the price                                                                                  |
| `src/audio`                | The projector and the three places, synthesised                                                                                             |
| `art`                      | Blender script and scene, light baking, slides, still photographs                                                                           |
| `docs`                     | [Direction](docs/DIRECTION.md), [motion](docs/MOTION.md), [critique](docs/CRITIQUE.md), [performance and video memory](docs/PERFORMANCE.md) |

Until the projector is ready a photograph of the same frame hangs in its place and the page already works; `art/stills.mjs` takes them. After retaking any of them run `art/far.mjs`; after changing a film run `art/glow.mjs`. Without WebGL or without JavaScript the page is an article with the same photographs. With reduced motion the slides cross in the dark and nothing else moves.

## Frames

![Twelve slides on a computer](docs/media/desktop.jpg)
![The same evening on a phone](docs/media/phone.jpg)
![The projector from close by](docs/media/projector.jpg)

## Measurements

Not measured on this version yet. The numbers go here together with the next measured release.
