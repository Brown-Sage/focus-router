let ctx: AudioContext | null = null;

function tone(
  ac: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
): void {
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'sine';
  osc.frequency.value = freq;
  const start = ac.currentTime + startOffset;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(0.14, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(ac.destination);
  osc.start(start);
  osc.stop(start + duration + 0.05);
}

export type ChimeKind = 'focusEnd' | 'breakEnd';

export function playChime(kind: ChimeKind): void {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    switch (kind) {
      case 'focusEnd':
        tone(ctx, 659.25, 0, 0.16); // E5
        tone(ctx, 880, 0.17, 0.22); // A5
        break;
      case 'breakEnd':
        tone(ctx, 587.33, 0, 0.16); // D5
        tone(ctx, 440, 0.17, 0.24); // A4
        break;
    }
  } catch {
    // audio unavailable; stay silent
  }
}
