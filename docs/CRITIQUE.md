# Critique

Written against the project's own frames, round by round. "Returned" means the work went back.

## Round 1. The room alone

| Seen                                     | Verdict  | Done                                                                                                         |
| ---------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------ |
| Black rectangles on the wallpaper        | returned | The light maps were upside down: glTF counts V from the top.                                                 |
| The projector is blurred, dark and small | returned | Aperture from f/1.4 to what a photographer would use at one metre, camera moved to the projector's shoulder. |
| Grain forms a grid                       | returned | The old hash repeated.                                                                                       |
| Inside the gate everything is flat       | returned | Light now comes through the window of the mount and round its edges; the cardboard has a lit rim.            |

## Round 2. Twelve slides with words

| Seen                                                      | Verdict  | Done                                                       |
| --------------------------------------------------------- | -------- | ---------------------------------------------------------- |
| Words lie on the picture in three scenes                  | returned | Lens shift moves the screen aside, the words get the wall. |
| The camera stands inside the beam, the lower third is fog | returned | Two seats moved out of it.                                 |
| First and eleventh slides show the same view              | returned | The first now looks past the projector, from the left.     |
| The dive: an armchair covers half the frame               | returned | Down on the rug, screen above.                             |

## Round 3. Opening, magazine, language

| Role                       | Verdict                                                                                                                           |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Creative and art direction | Accepted: vents glow, a coloured blur on the wall, somebody's fingers on the lens. The last frame is the first frame of the page. |
| Motion                     | Accepted: the fan leaves the drum in slot order and can be turned round halfway.                                                  |
| WebGL and shaders          | **Returned**: the vents are neon tubes, the alloy deck looks like concrete, the enamel is hammered.                               |
| Modelling and photography  | **Returned**: no screws, no seam in the housing, no numbers on the drum, no writing at the switches, empty picture frames.        |
| UX and type                | **Returned**: during the opening the title lay over the line below it.                                                            |
| Product design             | Accepted: what it is, the price of a box and the button are readable before the lamp is warm.                                     |
| Psychology                 | Accepted: one thought a slide; any key, touch or wheel ends the opening.                                                          |
| Writing                    | Accepted, with "Рус" and "Eng" spelled out.                                                                                       |
| Sound                      | Accepted: off until asked; fan, cam, cardboard on steel.                                                                          |
| Frontend and performance   | **Returned**: 135 ms freeze when the magazine opened, 240 ms in the opening.                                                      |
| Accessibility              | Accepted: focus stays on the language link and the change is announced.                                                           |

The cat on the rug was returned too. It read as a striped cushion, so it is a cushion now, with the dent still in it.

## Round 4. The first release, seen from outside

| Role          | Bad                                                                  | Changed                                                                                            |
| ------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| UX and type   | Body text and header are small next to the headings on a wide screen | Body 20 px, header 18 px, notes 17 px from 1100 px up; columns widened to keep the same line count |
| Art direction | "There and back" and "Everybody's in" lie on the slide               | The lens shift moves the picture out from under them                                               |
| Photography   | "Questions": a dark green throw fills half the frame                 | A new seat by the screen, looking back along the beam at the projector and the empty sofa          |
| Modelling     | The throw is plasticine: waves from a sine, wavy edges               | A cloth simulation, dropped over the back of the sofa; knotted fringe follows the last row         |
| Modelling     | A dark patch in the bottom of the carton looks like a hole           | The cushion of the stool came up through the cardboard; stool lowered, carton raised               |

## Round 5. Into the slide, on stand-in layers

| Role        | Bad                                                                       | Changed                                                                           |
| ----------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| WebGL       | Behind the screen there was nothing at all: the layers did not compile    | The wall's depth needs the projection matrix in the fragment stage; declared      |
| Motion      | The walk was over before anyone knew they were walking                    | Half the speed: about three seconds in, half that on the way back                 |
| Photography | The walk ends with a nose against the window, the roof and the trees gone | It ends five metres in, where the house, the trees and the snow still move apart  |
| UX and type | Cream words on snow                                                       | A shade at our own feet, under the words only                                     |
| Direction   | The last slide was a white rectangle                                      | It is this room, photographed in the dark between two slides, with the hour on it |

## Round 6. Into the slide, on real layers

| Role          | Bad                                                                      | Changed                                                                                                    |
| ------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Frontend      | One frame after the button, everything on the screen slides down         | The page no longer scrolls smoothly under pinned layers; it jumps, and only the walk is seen               |
| Photography   | The sky is black between the trees                                       | It stood beyond the far plane; it hangs at 75 m now, too far to notice six steps                           |
| Modelling     | Door and window break into shards                                        | The lamplight layer fought the wall for depth; light lies on top now, glass is as flat as its wall         |
| Lighting      | The snow by the door is warm, a step nearer it is blue, with a hard edge | Lamps were added to a finished picture, the page adds light to light: the layer is converted before export |
| Direction     | The last two seconds show the same house a little bigger                 | The walk goes all the way to the window, on pieces rendered fourteen times closer                          |
| Sound         | Eleven metres of snow in silence                                         | A crunch for every step, planks on the jetty, grass under the washing                                      |
| Direction     | The washing: we walked past the shadow                                   | We walk through the sheet she stands behind. Nobody is there                                               |
| Accessibility | The pressed button disappears and takes the focus with it                | The focus waits on "Back to the room", and returns                                                         |

## Round 7. The same walk, frame by frame

| Role        | Bad                                                               | Changed                                                                                           |
| ----------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Art         | A bright line crosses the door and the lake breaks at the horizon | The far edge of a layer borrowed its depth from the near edge; the blur no longer wraps round     |
| Frontend    | For three frames the flat pink slide shows through the sky        | The sky was cut off by the far wall of the room; it is held inside while we are still in the room |
| Art         | The orchard behind the sheet is torn like wet paper               | Every tree had its own guess of a depth; now a row of the picture is one distance                 |
| Modelling   | A black slot under the house                                      | The close piece of snow covered the bottom log; it ends where the wall stands on it               |
| Photography | On the arm of the sofa the velvet draws rings, like wood          | The rib was thinner than a pixel; it fades out before it can lie                                  |
| Product     | The way in is a small grey button                                 | It is red, like the key that brings the next slide, and the picture itself can be pressed         |
| Writing     | "Nobody behind the sheet" is said before we get there             | The words wait until we are through                                                               |
| Lighting    | The room with the questions is almost black                       | The slide in the gate is a lighter teal and the exposure is up by a third                         |
| Type        | Small print is pale                                               | The same cream as the text, one step larger                                                       |

## Round 8. The tests get their turn

| Role          | Bad                                                                      | Changed                                                                                              |
| ------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Accessibility | After the magazine closes the focus is lost                              | The header was still hidden when the browser gave the focus back; it is given again once it is there |
| Accessibility | The skip link stands outside every landmark                              | It lives in the header                                                                               |
| Frontend      | 226 ms of the opening on a phone is spent shrinking pictures             | Half-size copies are made once, at the desk, and the phone loads only those                          |
| Frontend      | The page stops for 80 ms while the driver is asked about a shader        | It is asked only in development                                                                      |
| Frontend      | The colour of a slide is read back from six million pixels               | It is read from the small copy that is in the magazine anyway                                        |
| Modelling     | A second light hangs under the lamp of the house, a gap between two logs | The close piece of the wall is rendered again                                                        |
| Accessibility | The remote control belongs to no landmark                                  | It is navigation, and says so                                                                        |
