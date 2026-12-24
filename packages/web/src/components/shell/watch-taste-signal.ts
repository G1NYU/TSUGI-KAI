export type TasteSignal = 'standby' | 'ready' | 'asking' | 'answer';

export function tasteSignalColor(signal: TasteSignal, phosphor=false) {
  if(phosphor)return {standby:'#59f584',ready:'#76ff9a',asking:'#33ff66',answer:'#b8ffca'}[signal];
  return {standby:'#8ea5c6',ready:'#adc8eb',asking:'#7db6ff',answer:'#d5e5fc'}[signal];
}
