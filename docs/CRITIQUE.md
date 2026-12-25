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
| Accessibility | The remote control belongs to no landmark                                | It is navigation, and says so                                                                        |

## Round 9. Whose hand is on the page

| Role        | Bad                                                                           | Changed                                                                                                      |
| ----------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Motion      | On a phone the page snaps to every slide and stops there whether asked or not | No snapping anywhere. Every position is a finished picture, so there is nothing to snap to                   |
| Motion      | An arrow key flies through the walk of a deep slide on its way to the next    | The page jumps under the picture; one slide goes up, another comes down                                      |
| Direction   | One can stop half way through the wall, on a caption that says "outside"      | That step is taken whole, forwards and back                                                                  |
| Motion      | A quick fling flashes the words of every slide it passes                      | Words leave with the light and come down with the slide that stays                                           |
| Frontend    | The address bar of a phone slides away and the picture is squashed            | The picture is as tall as the window can get, and is measured there                                          |
| Interaction | Header buttons only get an underline; open questions look like closed ones    | A filament under the word that stays lit while the thing is on; a small slide that is turned upright and lit |
| Interaction | On a phone a pressed button keeps its hover after the finger has gone         | Hovering belongs to a mouse only                                                                             |
| Motion      | The last name in the magazine can be read after 600 ms                        | After 330 ms; and the names go back up into the drum instead of vanishing                                    |
| Motion      | Between the slide and the order page there is a blank                         | The light goes out, and the mount that was pressed grows into the address label                              |
| Sound       | Switched off inside a slide, the wind goes on                                 | One gain for everything; the choice is remembered, nothing is louder than -9 dB                              |
| Sound       | The places only hiss                                                          | Water laps and the boat knocks, birds and a filling sheet, a stove behind the window and snow off a branch   |

## Round 10. What is there to look at in the dark

| Role          | Bad                                                                                                            | Changed                                                                                                                                      |
| ------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Art direction | Between two slides there are 360 ms of black, and black is not a picture                                       | 200 ms, and not black: the light goes round inside the housing and the teeth of the drum cross the wall and the cloth                        |
| Motion        | A far jump through the magazine is half a second of nothing                                                    | We stay over the drum, the fan folds back, somebody winds it on tooth by tooth; then the light comes back and we are in front of the picture |
| Motion        | On a change of language the words turn over twice, and for two frames the new ones stand there before the turn | One turn, the slide's own. The words change when they stand edge on and cannot be read                                                       |
| Direction     | On the way to the order page the room goes black before the box is there                                       | The room stays, goes orange and out like a lamp, and the next one is already lit behind it                                                   |
| Frontend      | The last picture of the evening could be taken from above the drum, if it was asked for from the magazine      | It is always taken from the hall                                                                                                             |
| Reader        | For one frame the names in the magazine lie on top of the words of the page                                    | The words come back when the names have gone                                                                                                 |
| Motion        | On the way through the wall the sky is black for one frame                                                     | The camera knows which of the two worlds it is in before it draws                                                                            |

## Round 11. The other visitors

| Role          | Bad                                                                                   | Changed                                                                                                                                       |
| ------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend      | A browser without a graphics card works for minutes on a frame, with words on black   | A small task before anything is fetched: a card does it in a few milliseconds, a processor does not, and then the page is photographs at once |
| Art direction | That page is a column of pictures with captions under them: another site              | The photographs fill the window and the words stand where they stand in front of the projector                                                |
| Design        | On a tablet held upright the shade behind the words ends in the middle of the picture | It goes from edge to edge; the words are larger, the label is two columns wide and its button is on the first screen                          |
| Reliability   | One picture that does not arrive takes the whole room with it                         | Everything is asked for once more before anybody gives up                                                                                     |
| Shaders       | A single wrong number in the light can grow into a black square                       | Powers and roots never see a negative, and the last pass throws away what is not a number                                                     |
| Performance   | Making a JPEG of the visitor's photograph for a page nobody sees costs a frame        | Only made for the page that shows it                                                                                                          |

## Round 12. A stranger with a telephone

| Role          | Bad                                                                                 | Changed                                                                                                                |
| ------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Reader        | Four seconds of black with a title and a button, longer on a phone. It looks broken | A photograph of the same frame from the first paint; the projector takes over without a seam                           |
| Reader        | Whoever scrolls before the room is ready scrolls through black                      | Every slide has its photograph, the nearest are fetched first, the old one stays until the new one is here             |
| Projectionist | On a phone the screen stays dark while a film of 150 KB is in the post              | Small copies of all seven are in memory before the lamp is lit; one goes up at once, out of focus, and is pulled sharp |
| Photography   | A slide is soft for almost a second after the page has stopped                      | A stiffer spring: sharp within a quarter of a second                                                                   |
| Interaction   | The pictures in the fan are black for the first three seconds                       | They are drawn as soon as the room is up, or when the fan is asked for                                                 |
| Interaction   | On a phone there is no remote control, no light switch and no sound                 | Four keys under the thumb                                                                                              |
| Interaction   | "Previous slide" on the first slide does nothing and says nothing                   | The key is down and grey, and says so to a screen reader                                                               |
| Interaction   | The sound button answers after 655 ms                                               | The word changes at once, the speaker wakes up a frame later                                                           |
| Frontend      | After a change of language the tab looks for its icon in the wrong folder           | Its address is made absolute before the page changes its own                                                           |
| Frontend      | In Safari a wheel turned while the magazine opens rolls the page behind it          | The magazine keeps the wheel to itself                                                                                 |
| Reliability   | If the graphics card is lost the page turns into another page and jumps             | The photograph of the same slide comes back, and the projector returns if the card does                                |

## Round 13. Everything that can be seen can be pressed

| Role        | Bad                                                                                         | Changed                                                                                                          |
| ----------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Frontend    | For two thirds of a second after a change of language "Send me a box" leads out of the site | Every address is written out in full before the page changes its own; a test looks at all of them on every frame |
| Interaction | The language answers only when the other page has arrived                                   | The words begin to turn on the press; the other page is already here                                             |
| Interaction | Ten seconds without a light switch, without the line on the washing, without a way in       | All three work on photographs, and the projector finds them the way they were left                               |
| Interaction | The magazine opens on black while the room is on its way                                    | A photograph of the drum and its fan                                                                             |
| Interaction | On a short phone the names lie on top of the fan and the way out is below the edge          | The names turn under the fan, the way out stays                                                                  |
| Writing     | "Jump in!", but there is nowhere to jump and nothing says how to leave                      | The way back at once, then what can be done here: look around                                                    |
| Design      | On a phone two titles stand on the edge of the picture                                      | The shade begins above the first line                                                                            |
| Interaction | Pressing the name of the site on its first slide does nothing                               | The slide is taken out and put back                                                                              |
| Performance | The room is fetched together with the first photograph, and every film after it             | The photograph first, then the room, then only the films next door                                               |
| Writing     | On a slow machine the line about the sheet is read while we still stand in front of it      | The words wait for the walk, not for a clock                                                                     |
| Layout      | At 150 % zoom the names lie on the fan and the lamp is gone from the header                 | One column of names, the whole header                                                                            |

## Round 14. An outside critic, and the impatient guest on the published site

| Role        | Bad                                                                                                                                                                                 | Changed                                                                                                                                                                                                            |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Frontend    | For fourteen seconds the words speak of the washing, the price and the end, and the wall still says "Slide Night": the room takes the whole wire and the photographs wait behind it | Every photograph travels inside the page the size of a stamp, so a slide is on the wall at once and comes into focus later; the room is asked for at low priority; a test jumps to all twelve with the network cut |
| Interaction | The label is written, and the name on the wall is cut off by the label                                                                                                              | The old heading goes, the label moves aside, the name fills the screen                                                                                                                                             |
| Art         | On the jetty the rod breaks at its foot and the shoes are black smears                                                                                                              | A shorter walk with a smaller hole: we stop before the photograph runs out of itself                                                                                                                               |
| Product     | The first screen does not say what is being sold                                                                                                                                    | "We scan them and send them home with the files"                                                                                                                                                                   |
| Design      | A mistake in one field pushes the other one down                                                                                                                                    | The line for a mistake is there from the beginning                                                                                                                                                                 |
| Design      | An empty square looks ticked                                                                                                                                                        | It is drawn here: white, with a brown edge, blue with a tick                                                                                                                                                       |
| Design      | On a phone the form shows through the name of the site                                                                                                                              | The header goes up together with the label                                                                                                                                                                         |
| Writing     | "We need an email" to somebody who has just typed one                                                                                                                               | A wrong address has its own answer                                                                                                                                                                                 |
| Writing     | "Lights on" is something to do and "Sound off" is how things are                                                                                                                    | Both are something to do                                                                                                                                                                                           |
| Interaction | Nothing says that the names in the magazine go on                                                                                                                                   | A key that turns them, until the last one is up                                                                                                                                                                    |
| Interaction | Before the projector a press on the picture does nothing                                                                                                                            | It is the same door as the button                                                                                                                                                                                  |
| Interaction | From the order page the magazine still opens on black in Safari                                                                                                                     | Its photograph is asked for right after the first one                                                                                                                                                              |
| Performance | Four frames in a scroll through the evening are late, the worst of them fifty milliseconds: the page asks the graphics card what colour a slide is and waits for the answer         | The light of every film is worked out beforehand (`art/glow.mjs`); on a fast screen the picture gives up a little sharpness before it gives up smoothness                                                          |
| Performance | On a phone the opening has one frame of a quarter of a second: the drum, its captions and the fan are made in one go                                                                | Made one piece at a time, with a pause after each                                                                                                                                                                  |
| Interaction | In Safari a wheel turned while the magazine is opening rolls the page behind it                                                                                                     | The page keeps its place until the dialog has the wheel                                                                                                                                                            |
| Layout      | At 320 px the magazine sets its names in two columns, as on a phone lying on its side, and cuts them off                                                                            | One column on anything upright; a test reads every name at seven sizes                                                                                                                                             |
| Layout      | At 320 px the name of the site breaks in two beside the menu                                                                                                                        | One line, one dense header                                                                                                                                                                                         |
