import { turnOffset } from "../live2d-work/preview/registration.mjs";

const landmarks = {
  "-45": { nose: [463, 495], lip: [532, 533], bridge: [505, 445] },
  "45": { nose: [873, 495], lip: [803, 533], bridge: [831, 445] },
};
for (const [key, points] of Object.entries(landmarks)) {
  const angle = Number(key), direction = Math.sign(angle);
  const projected = {};
  for (const [name, [x, y]] of Object.entries(points)) {
    const [dx, dy] = turnOffset(true, angle, 0, x, y);
    projected[name] = { source: [x, y], offset: [dx, dy], halfway: [x + .5 * dx, y + .5 * dy] };
  }
  const reach = points => direction * (points.nose[0] - points.lip[0]);
  console.log(JSON.stringify({ angle, projected,
    noseAheadOfLip: { authoredArtPixels: reach(Object.fromEntries(Object.entries(projected).map(([name, item]) => [name, item.source]))),
      halfwayArtPixels: reach(Object.fromEntries(Object.entries(projected).map(([name, item]) => [name, item.halfway]))) } }));
}
