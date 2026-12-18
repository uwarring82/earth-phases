// Run offline with node tools/test_live_render.mjs. No browser or downloaded maps.
import assert from 'node:assert/strict';
import {render, sample} from '../docs/live-render.mjs';
import {opacity, usable} from '../docs/live-clouds.mjs';

const now = Date.UTC(2027, 0, 1);
const cutoff = now - 6*3600000;
for (const time of [cutoff, now - 1, now]) assert.ok(usable(time, now));
for (const time of [cutoff - 1, now + 1, null, NaN, Infinity]) assert.ok(!usable(time, now));
assert.equal(opacity(255, 0, 0), 0);
assert.equal(opacity(255, 255, 0), 1);
assert.ok(opacity(150, 255, 0) > opacity(150, 255, Math.PI/2));

// One channel, northern row first. The seam lies halfway between end columns.
const tiny = {width:4, height:2, data:[10, 20, 30, 40, 50, 60, 70, 80]};
for (const [u, v, value] of [[0,0,25], [1,0,25], [0,1,65], [1,1,65],
                             [.125,0,10], [.875,1,80], [.25,.5,35]]) {
  const result = [NaN];
  sample(tiny, u, v, result);
  assert.equal(result[0], value);
}

const size = 161;
const blank = {width:1, height:1, data:[16,16,16,0]};
const frame = {pole:[0,1,0], prime:[0,0,1], light:[0,0,1],
               moon:[0,0,-380000], sunDistance:150000000};
function draw(camera, surface, clouds, gold) {
  const image = {width:size, height:size, data:new Uint8ClampedArray(size*size*4)};
  render(camera, image, surface, clouds, gold);
  return new Uint32Array(image.data.buffer); // whole-pixel equality only
}

// Independent equirectangular fiducials at 30° N, 30° E. Day and cloud
// textures have different resolutions, as in the actual viewer.
function marker(scale, channels) {
  const width = 360*scale, height = 180*scale;
  const data = new Uint8Array(width*height*channels);
  for (let j=55*scale; j<65*scale; j++)
    for (let i=205*scale; i<215*scale; i++)
      data[(j*width+i)*channels] = 255;
  return {width, height, data};
}
const land = marker(1,4), cloud = marker(2,1);
const black = {width:1, height:1, data:[0,0,0,0]};
const offset = Math.sqrt(3)/4; // cos(30°) sin(30°)
for (const gold of [false,true]) {
  const base = draw(frame, black, null, gold);
  for (const [pole, x, y] of [[[0,1,0], offset, .5], [[1,0,0], .5, -offset]]) {
    for (const [surface, weather] of [[land,null], [black,cloud]]) {
      const pixels = draw({...frame,pole}, surface, weather, gold);
      const index = Math.floor((1-y)*size/2)*size + Math.floor((1+x)*size/2);
      assert.notEqual(pixels[index], base[index], 'Expected Earth-fixed landmark');
      assert.equal(pixels[pixels.length-1-index], base[pixels.length-1-index]);
      // Rotating the prime meridian 90° hides the landmark on the far side.
      assert.deepEqual(draw({...frame,prime:[1,0,0]}, surface, weather, gold), base);
    }
  }

  // A change in the surface albedo identifies pixels receiving sunlight.
  // Allow for the narrow twilight transition and pixel sampling at the limb.
  const bright = {width:1, height:1, data:[200,200,200,0]};
  for (const light of [[1,0,0],[0,.8,-.6],[0,-.8,.6]]) {
    const darkMap = draw({...frame,light}, blank, null, gold);
    const brightMap = draw({...frame,light}, bright, null, gold);
    let disk = 0, lit = 0;
    for (let k=0; k<darkMap.length; k++) {
      const x = (2*(k%size)+1)/size-1, y = 1-(2*Math.floor(k/size)+1)/size;
      const z2 = 1-x*x-y*y;
      if (z2 <= 0) {
        assert.equal(brightMap[k], 0);
        continue;
      }
      const incidence = x*light[0] + y*light[1] + Math.sqrt(z2)*light[2];
      const changed = darkMap[k] !== brightMap[k];
      if (Math.abs(incidence) > .03) assert.equal(changed, incidence > 0);
      if (changed) lit++;
      disk++;
    }
    assert.ok(Math.abs(lit/disk - (1+light[2])/2) < .016);
  }
}
console.log('Live rendering passed map alignment, seam, pole, illumination and cloud-age checks.');
