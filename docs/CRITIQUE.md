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
