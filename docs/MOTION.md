# Motion

One law: **a cam, gravity and a spring.** Nothing on this site eases for the sake of it.

| Moment        | Physics                                                                                                                 | Time                                                |
| ------------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Mount up      | A cam: sine-squared lift, 62 mm                                                                                         | 100 ms                                              |
| Shutter       | Closes as the mount leaves; about 200 ms without a picture                                                              | 50 ms                                               |
| Drum          | A ratchet: fast, with one small bounce on the tooth                                                                     | 120 ms a tooth                                      |
| Far away      | The drum is wound on by hand while we stand over it, a tick a tooth                                                     | 360 ms, +20 ms a slot up to six, then a cut         |
| In the dark   | Light goes round inside the housing: the drum's teeth cross the room                                                    | while the shutter is closed                         |
| Mount down    | Free fall from 62 mm: t = sqrt(2h/g)                                                                                    | 100 ms                                              |
| Mount settles | Decays by a factor e every 110 ms                                                                                       | about 300 ms                                        |
| Focus         | Damped spring, 820 s^-2 and 27 s^-1: runs past once and is there                                                        | sharp within 250 ms                                 |
| Film pops     | 2.3 s in the heat and the film bows; the lens follows it                                                                | 100 ms                                              |
| Lamp          | CSS on the photograph: the filament dips once on its way up                                                             | 700 ms, on the first page only                      |
| Room lamp     | Exponential, faster on than off                                                                                         | 80 ms on, 125 ms off                                |
| Opening       | The photograph is on the page from the first paint. The projector takes over at the same frame, a hand touches the lens | 350 ms, whenever it is ready                        |
| Fan           | Critically damped, can be turned round halfway; slides leave 40 ms apart                                                | about 700 ms open, 450 ms shut                      |
| Names in it   | Each mount drops on its own; the last one is back in the drum first                                                     | readable from 140 ms, all by 330 ms, gone in 170 ms |
| Words         | They fall with their slide and knock once                                                                               | 112 ms down, 340 ms to rest                         |
| Order page    | The mount that was pressed becomes the address label as the room dims                                                   | 420 ms, the old room gone in 720 ms                 |
| Slide over    | Half a turn about its own axis, out of the gate                                                                         | 510 ms, the words and the slide together            |
| Stepping in   | The cam jams 0.52 s and lets go; then one critically damped walk                                                        | about 3 s in, 1.7 s back                            |
| Buttons       | The mount hangs 7 px into the slot, then falls through it                                                               | 112 ms, the same fall                               |

**Stepping into a slide.** The picture is not zoomed. From where the photographer stood, every layer of the place projects onto the screen exactly as the flat slide does, so nothing jumps when the slide is swapped for the place. The first 40 % of the way the layers slide back along their own sight lines to their real distances, the rest is walking, and only then does anything move against anything else. Scrolling back is the same road the other way. Half way through a wall is nowhere to stop, so that step is taken whole: scrolling past it lets go of the wall, scrolling on walks further in.

**Before the projector.** Each photograph is taken a quarter wider and taller than any window and is pinned by the point the lens looks at, so in every window it shows the frame the projector would. The page scrolls, the words change, everything that can be seen can be pressed: the lamp has a second photograph of every slide, the line on the washing cuts between two of them, the magazine has its drum and its fan, and one can step inside (up to the cloth in half a second, through it, and there we are). A copy of every photograph the size of a stamp travels inside the page (`art/far.mjs`), so whichever slide one turns to is on the wall at once, out of focus, and comes into focus when its photograph is here. When the room is ready the canvas fades in over it at the slide where the visitor is. If the graphics card is lost the photograph comes back; if a film is still in the post its small copy goes up at once with the lens let out, and is pulled sharp when the film arrives.

**Scrolling.** The page belongs to the hand: nothing snaps, nothing is scrolled for the visitor, nothing swallows the wheel. Everything on the screen is pinned, so any position of the page is a finished picture. When the menu or a key asks for another slide the page jumps underneath, and what is seen is one slide going up and another coming down, however far apart they are.

The picture moves **down** when the mount goes **up**, because the lens turns it over.

Between clicks only the dust moves, and the loop drops to 24 frames a second. With reduced motion there is no mechanism at all: the light fades down on one slide and up on the next (200 ms each way), the camera and the dust stand still, and the loop stops completely.
