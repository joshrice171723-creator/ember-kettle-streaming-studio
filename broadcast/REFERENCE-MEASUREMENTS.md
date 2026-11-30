# Boromar overlay reference measurements

The reference raster is 1661×947 pixels. The OBS canvas is 1280×720 pixels.
The measurements below scale the raster to the OBS canvas. Allow about ±3 pixels.

| Element | Approximate canvas bounds | Shape and finish |
| --- | --- | --- |
| Full scene | x0, y0, 1280×720 | Dark blue-black sky, clouds, and moon. |
| Header | x0, y0, 1280×64 | Brand left, alert plaque centered, game title right. |
| Brand | x22, y12, 145×34 | Cream serif name. Short gold line and teal glow below. |
| Alert plaque | x357, y11, 342×38 | Gold beveled frame, pointed ends, teal heart, restrained glow. |
| Game title | x1035, y20, 245×23 | Small uppercase gold text with a thin gold underline. |
| Game frame | x14, y64, 997×571 | Double gold edge, clipped corners, dark top and bottom strips. |
| Game viewport | x24, y96, 978×487 | Warcraft content inside the frame. Keep its proportions. |
| Avatar area | x1022, y64, 248×188 | Character centered over a dark skyline. |
| Follower goal | x1022, y256, 248×58 | Clipped gold frame, heart, count, and teal progress track. |
| Chat panel | x1022, y326, 248×312 | Shared gold frame, dark textured surface, purple Twitch mark. |
| Tip button | x1071, y591, 168×41 | Clipped gold border, dark teal center, coin mark. |
| Now-playing card | x15, y590, 272×56 | Angled gold frame, dark face, square artwork or music mark. |
| Activity footer | x6, y654, 1267×50 | Shared gold frame, four sections, three teal dividers. |
| Footer sections | 323, 285, 317, 342 pixels | Follower, subscription, cheer, and tip fields. |

The source raster is slightly narrower than 16:9. The normalized measurements use separate horizontal and vertical scales.
Treat the canvas bounds as ±3 pixels. Treat thin borders and glows as visual estimates from the raster.

## Border and light details

| Detail | Approximate canvas measurement | Reference treatment |
| --- | --- | --- |
| Game frame outer edge | 2 px, x14–1011, y64–635 | Bright upper and left edges; darker lower and right edges. |
| Game frame inset edge | 1 px, inset about 5 px | A second gold line inside the outer edge. |
| Game top strip | x24, y96, 978×31 | Deep teal-black fill with a narrow inner highlight. |
| Game lower strip | x24, y581, 978×53 | Deep blue-black fill with a thin gold upper edge. |
| Game corner marks | 10–16 px arms | Short bright strokes and small metal joints at frame corners. |
| Goal inner frame | 1–2 px, inside 248×58 panel | Two gold edge tones, dark inset, clipped corners. |
| Chat inner frame | 1–2 px, inside 248×312 panel | Gold upper edge, darker lower edge, angled corners. |
| Tip button border | 1–2 px, inside 168×41 button | Clipped corners, bright top edge, dark bottom edge. |
| Alert edge | 1–2 px, inside 342×38 plaque | Pointed ends and a brighter top bevel. |
| Footer inner frame | 1 px, inset about 4 px | Thin gold inset around four event sections. |
| Footer separators | x329, x614, x931; 1 px | Three teal lines with restrained vertical glow. |
| Alert glow | centered near x528, y48; about 100×18 | Soft teal glow below the heart and plaque. |
| Goal glow | follows 248×58 panel | Small teal edge light; strongest near the progress track. |
| Panel shadow | about 4–8 px beyond each panel | Soft black shadow; no hard drop shadow. |

## Shared color estimates

| Use | Approximate color |
| --- | --- |
| Deep background | `#02080D` |
| Panel face | `#04151B` |
| Gold shadow | `#684824` |
| Aged gold | `#C69B58` |
| Gold highlight | `#FFE2AA` |
| Cream text | `#FFF1DA` |
| Teal light | `#1BC7B7` |
| Twitch mark | `#9146FF` |

The reference shows 10–16 pixel corner cuts on small panels. The activity footer has larger, softer corner joints.
The teal light stays near the alert heart, progress track, and footer dividers.
The screenshot contains example event names and values. The live scene must show only real event data.
