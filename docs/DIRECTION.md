# Direction

**Feeling.** An evening at somebody's relatives, twenty minutes in. The room is dark, the fan is running, and everybody has just gone to the kitchen.

**Law.** One lamp. Everything visible is lit by whatever slide is in the gate. Change the slide and the room changes colour: walls, rug, the edge of a cup.

**Idea.** Whoever held the camera was always a second late. No slide shows a person, only what they left: shoes on a jetty, a shadow behind a sheet, a splash. The room is the same: slippers, warm coffee, half a bowl of popcorn, a cushion with a cat-sized dent. The visitor puts the family together, then puts in a slide of their own.

**Main scene.** A click. The mount rises, the screen goes black, the drum turns one tooth, the next mount drops, the lens hunts for focus, and the room takes on a new colour.

## Storyboard, desktop

| #   | Slide         | Where we sit                     | What happens                                             |
| --- | ------------- | -------------------------------- | -------------------------------------------------------- |
| 1   | Title card    | Behind the projector             | The lamp warms up, the lens finds the title              |
| 2   | Lake          | Behind the sofa                  | The beam crosses the frame on the right                  |
| 3   | Dive          | On the rug, behind the cushion   | The dent is still there; red wool leads out of the frame |
| 4   | Washing       | In front of the screen           | A line between fifty years ago and today                 |
| 5   | Tent          | Inside the projector             | The mount falls past the lens, picture on its head       |
| 6   | Picnic        | Beside the screen                | How the box travels                                      |
| 7   | Cat           | In the hall, through the doorway | A tail walks along the bottom of the picture             |
| 8   | Empty gate    | In front of the screen           | The visitor's own photo goes up                          |
| 9   | Price         | Low, by the sofa                 | The sum is the slide                                     |
| 10  | Question mark | At the screen, looking back      | The empty sofa asks the questions                        |
| 11  | Snow          | Behind the projector again       | A slide from the wrong box                               |
| 12  | Tonight       | Standing up                      | This room, this hour; then somebody finds the switch     |

## Stepping into a slide

One slide jams. The mount hangs in the gate, the lamp keeps burning, and the picture has time to become a place: the camera walks up to the screen, through it, and stands where whoever took it stood. There is wind, there is snow in the air, the window is lit, and there is nobody there either. Then the cam lets go, a click, and it is the dark room again.

- **Snow.** Eleven metres over crunching snow to the lit window. The stove is still warm.
- **Washing.** Somebody's shadow waves on a sheet. We walk through the sheet, and there is only the meadow.
- **Lake.** To the end of the jetty, past the shoes, towards the two heads in the sun.

Only the slides that have been rendered in depth do this. A flat photograph with a false zoom would say that memory is a trick; it is not used. Until the projector is ready the step is a cut between two photographs, one of the room and one from inside.

The twelfth slide is this room. It is photographed from the hall in the black between two slides, with the hour in its corner and the last picture still on the wall. If the visitor has put in a photo, that is the one on the wall.

## Opening, magazine, language

- **Opening.** The room is there from the first paint, as a photograph: the lamp warms, the title is on the wall. As soon as the projector has been carried in, it takes over at the same frame, somebody's fingers touch the lens, and from then on the dust moves. There was a longer opening, from inside the vents. It was good once, and it made everybody wait in the dark.
- **Magazine.** The twelve slides leave the drum in slot order and stand over the open gate like a hand of cards, lit from behind. Pointing at a name lifts its slide; pointing at a slide marks its name.
- **Language.** The slide comes out, turns over and goes back in. While it is out the room is dark, and that is when the words change.

## Phone

The screen itself stands upright, 1.1 by 1.65 m, and fills the top two thirds. One swipe is one slide. Words sit under the picture, one thought to a screen. The camera positions are separate from the desktop ones (`src/gl/shots.ts`, `TALL`).

## Decisions

- **Real time, baked light.** The camera moves and the light depends on the visitor's own photo, so still renders are out. The light is baked as a basis: six maps of what each sixth of the screen does to the room, one of the floor lamp, one of the window, one of the light leaking from the projector. The shader multiplies them by the average colours of the slide.
- **WebGL 2 through `WebGLRenderer`.** The WebGPU path adds nothing to this scene and its fallback is a second renderer to test.
- **The camera only cuts in the dark.** The mechanism already blacks out the room between slides; it is the best cut there is.
- **The lens is off-centre.** A slide in a round tray stands square to the light only at nine or three o'clock, so that is where the lens is.
- **The cat is not here.** An early version slept on the rug and never looked alive. The dent it left, the wool it chased and one shadow in the beam say more, and they are the idea of the whole site.
- **Native scroll.** The page is as long as twelve slides; passing the middle of one is a click. Nothing traps the wheel.
- **Type.** Chango and Seymour One for anything that could have been cut out of coloured paper in 1976, Overpass for everything that has to be read.
- **Without WebGL** the page is an article with photographs of the same twelve moments.
