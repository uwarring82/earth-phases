// EUMETView WMS 1.3.0. Request a named composite, never infer its UTC from download time.
const service = 'https://view.eumetsat.int/geoserver/';
const catalogue = service+'mumi/worldcloudmap_ir108/ows?service=WMS&request=GetCapabilities&version=1.3.0';
const options = {credentials:'omit', referrerPolicy:'no-referrer'};
export const refreshMs = 15*60000;

export function usable(time, now) {
  // At most two nominal three-hour intervals. Older imagery is left out.
  return Number.isFinite(time) && time <= now && now-time <= 6*3600000;
}

// A display curve for cold cloud tops in the rendered IR image, not a cloud mask
// or a brightness-temperature calibration. Suppress cold background at high latitude.
export function opacity(grey, alpha, latitude) {
  const low = 78 + 73*Math.sin(latitude)**2;
  const t = Math.max(0, Math.min(1, (grey-low)/(225-low)));
  return (alpha/255)*t*t*(3-2*t);
}

export async function pixels(blob, width, height) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (img.naturalWidth !== width || img.naturalHeight !== height)
      throw Error('Unexpected map dimensions');
    const buffer = document.createElement('canvas');
    buffer.width = width;
    buffer.height = height;
    const ctx = buffer.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, width, height).data;
    buffer.width = buffer.height = 0;
    return data;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function latestClouds(previous, signal) {
  const response = await fetch(catalogue, {...options, cache:'no-store', signal});
  if (!response.ok) throw Error('Cloud catalogue unavailable');
  const xml = new DOMParser().parseFromString(await response.text(), 'application/xml');
  const stamp = xml.querySelector('Layer > Dimension[name="time"]')?.getAttribute('default');
  const time = stamp?.endsWith('Z') ? Date.parse(stamp) : NaN;
  if (!usable(time, Date.now())) throw Error('No recent cloud composite');
  if (previous?.time === time) return previous;
  if (previous && time < previous.time) throw Error('Older cloud catalogue');

  // EPSG:4326 uses latitude,longitude axis order in WMS 1.3.0.
  const width = 2048, height = 1024;
  const url = service+'ows?service=WMS&request=GetMap&version=1.3.0&layers=mumi:worldcloudmap_ir108'+
    '&styles=&format=image/png&crs=EPSG:4326&bbox=-90,-180,90,180'+
    '&width='+width+'&height='+height+'&transparent=TRUE&time='+new Date(time).toISOString();
  const map = await fetch(url, {...options, signal});
  if (!map.ok || !map.headers.get('content-type')?.startsWith('image/png'))
    throw Error('Cloud image unavailable');
  const rgba = await pixels(await map.blob(), width, height);
  const data = new Uint8ClampedArray(width*height);
  let valid = 0;
  for (let j=0; j<height; j++) {
    const lat = (.5-(j+.5)/height)*Math.PI;
    for (let k=j*width; k<(j+1)*width; k++) {
      if (rgba[4*k+3]) valid++;
      data[k] = 255*opacity(rgba[4*k], rgba[4*k+3], lat);
    }
  }
  if (!valid) throw Error('Empty cloud composite');
  return {time, url, width, height, data};
}
