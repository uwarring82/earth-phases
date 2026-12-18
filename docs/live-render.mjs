// Orthographic disk in the calendar's image basis. Surface and weather share
// one Greenwich meridian. The satellite never determines the camera or light.
import {cross} from './live-geometry.mjs';
import {eclipseAt} from './live-shadow.mjs';
import {pixels} from './live-clouds.mjs';

export async function surfaceMaps() {
  const width = 3072, height = 1536;
  async function load(name) {
    const response = await fetch(new URL('./assets/live/'+name+'.webp', import.meta.url));
    if (!response.ok) throw Error('Surface texture unavailable');
    return pixels(await response.blob(), width, height);
  }
  const [data, night] = await Promise.all([load('daymap'), load('nightmap')]);
  // Use the fourth byte for city lights to keep the surface to one lookup.
  for (let i=0; i<data.length; i+=4) data[i+3] = night[i];
  return {width, height, data};
}

// Sample pixel centres with longitude wrap and latitude clamping, including
// the antimeridian and poles. Reuse the result array throughout the frame.
export function sample(map, u, v, result) {
  const {width, height, data} = map;
  const x = u*width-.5, y = Math.max(0,Math.min(height-1,v*height-.5));
  const i = Math.floor(x), j = Math.floor(y);
  const dx = x-i, dy = y-j;
  const n = result.length;
  const a = (j*width+(i<0 ? width-1 : i))*n;
  const b = (j*width+(i+1===width ? 0 : i+1))*n;
  const row = j===height-1 ? 0 : width*n;
  for (let k=0; k<n; k++) {
    result[k] = (1-dy)*((1-dx)*data[a+k]+dx*data[b+k]) +
      dy*((1-dx)*data[a+row+k]+dx*data[b+row+k]);
  }
}

const clamp = t => Math.max(0, Math.min(1,t));

export function render(frame, image, surface, clouds, gold) {
  const {width:size, data} = image;
  const {light, pole, prime} = frame;
  const east = cross(pole, prime);
  const eclipse = eclipseAt(frame);
  const ground = [0,0,0,0], weather = [0];
  const r = size/2;
  for (let j=0; j<size; j++) {
    const y = 1-(j+.5)/r;
    for (let i=0; i<size; i++) {
      const x = (i+.5)/r-1;
      const z2 = 1-x*x-y*y;
      if (z2<=0) continue;
      const z = Math.sqrt(z2);
      const longitude = Math.atan2(x*east[0]+y*east[1]+z*east[2], x*prime[0]+y*prime[1]+z*prime[2]);
      const latitude = Math.asin(Math.max(-1,Math.min(1,x*pole[0]+y*pole[1]+z*pole[2])));
      const u = .5+longitude/(2*Math.PI), v = .5-latitude/Math.PI;
      sample(surface, u, v, ground);
      if (clouds) sample(clouds, u, v, weather);
      const cloud = weather[0]/255;
      const mu = x*light[0]+y*light[1]+z*light[2];
      // Soften the day/night edge symmetrically about the geometric terminator.
      const day = clamp(.5+mu*24);
      const lit = day*(.25+.75*Math.cbrt(Math.max(0,mu)))*(eclipse ? eclipse(x,y,z) : 1);
      const ocean = clamp((ground[2]-ground[0])/48);
      const rim = (1-z)**5;
      const city = clamp((ground[3]-12)/185)**.76*(1-day)*(1-.75*cloud);
      const night = (1-day)*(1+rim*.8);
      const mist = (1-day)*cloud;
      const k = (j*size+i)*4;
      if (gold) {
        // Silver at the left of the print, gold at the right. Deep marine night
        // and warm pinpoints are independent of this dayside pigment gradient.
        const foil = clamp(.51+.84*x-.30*y);
        const land = (ground[0]+ground[1]+ground[2])/765;
        const ink = (.44+.62*land)*(1-.77*ocean);
        const tone = lit*((1-cloud)*ink+cloud*1.14+.24*rim);
        const sea = (1-cloud)*ocean*lit;
        data[k]   = tone*(221+40*foil)+sea*2 +night*3 +mist*24+city*340;
        data[k+1] = tone*(231-38*foil)+sea*28+night*17+mist*37+city*246;
        data[k+2] = tone*(249-153*foil)+sea*70+night*34+mist*51+city*122;
      } else {
        const base = (1-cloud)*lit, sky = cloud*lit, haze = rim*day;
        data[k]   = ground[0]*base*1.06       +sky*255+haze*42 +night*4 +mist*22+city*300;
        data[k+1] = (ground[1]*1.13+20*ocean)*base+sky*263+haze*95 +night*11+mist*27+city*218;
        data[k+2] = (ground[2]*1.13+37*ocean)*base+sky*274+haze*158+night*23+mist*35+city*116;
      }
      data[k+3] = 255;
    }
  }
}
