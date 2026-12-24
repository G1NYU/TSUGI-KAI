/** Measured logarithmic FFT bands. Level-only native meters are not FFT. */
export const LISTEN_COLUMNS = 40;
export function listenSpectrum(bins: Uint8Array, sampleRate: number, level: number): {bands:number[]; peakHz:number|null} {
  const bands = Array<number>(LISTEN_COLUMNS).fill(0);
  const nyquist = sampleRate / 2;
  if (bins.length < 2 || !Number.isFinite(nyquist) || nyquist < 80 || !Number.isFinite(level) || level <= .012)
    return { bands, peakHz:null };
  const low = 35, high = Math.min(16000,nyquist);
  const hzPerBin = nyquist / bins.length;
  let peak = 0, peakBin = 0;
  for (let column=0;column<LISTEN_COLUMNS;column++) {
    const start = Math.max(1, Math.min(bins.length-1, Math.floor(low*(high/low)**(column/LISTEN_COLUMNS)/hzPerBin)));
    const end = Math.min(bins.length,Math.max(start+1,Math.ceil(low*(high/low)**((column+1)/LISTEN_COLUMNS)/hzPerBin)));
    let max = 0;
    for (let i=start;i<end;i++) {
      const value=bins[i];
      max=Math.max(max,value);
      if (value>peak) { peak=value; peakBin=i; }
    }
    bands[column]=max/255;
  }
  return {bands,peakHz:peak>0?Math.round(peakBin*hzPerBin):null};
}
