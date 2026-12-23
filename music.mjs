// The score: a 32-bar orchestral theme in D major, synthesised live so the offline page needs no audio files.
// It works on any BaseAudioContext, so an OfflineAudioContext can render it for checking levels.
const BEAT = 60 / 76;
const BEATS_PER_BAR = 4;
export const BAR_SECONDS = BEAT * BEATS_PER_BAR;

// Each bar: [bass, inner voices, melody as [note, beats]]. Notes are MIDI numbers; null is a rest.
const DAWN = [
  [38, [57, 62, 66], [[62, 1], [69, 2], [67, 0.5], [66, 0.5]]],
  [37, [57, 61, 64], [[64, 3], [61, 1]]],
  [35, [54, 59, 62], [[62, 1], [66, 1], [71, 2]]],
  [43, [55, 59, 62], [[69, 1], [67, 3]]],
  [42, [57, 62, 66], [[66, 1], [69, 1], [74, 2]]],
  [43, [55, 59, 62], [[73, 0.5], [71, 1.5], [67, 1], [71, 1]]],
  [40, [55, 59, 62], [[67, 1.5], [66, 0.5], [64, 2]]],
  [45, [57, 64, 69], [[62, 2], [61, 1], [64, 1]]],
];
const JOURNEY = [
  [35, [59, 62, 66], [[78, 2], [76, 1], [74, 1]]],
  [43, [59, 62, 67], [[74, 1], [71, 1], [79, 2]]],
  [38, [57, 62, 66], [[78, 1.5], [76, 0.5], [74, 2]]],
  [45, [57, 61, 64], [[73, 1], [76, 1], [81, 2]]],
  [35, [59, 62, 66], [[83, 2], [81, 1], [78, 1]]],
  [43, [59, 62, 67], [[79, 1.5], [78, 0.5], [74, 2]]],
  [40, [59, 64, 67], [[76, 1], [79, 1], [78, 1], [76, 1]]],
  [45, [57, 61, 64], [[76, 2], [73, 1], [69, 1]]],
];
const TRIUMPH = [
  [38, [57, 62, 66], [[74, 1], [81, 2], [79, 0.5], [78, 0.5]]],
  [37, [57, 61, 64], [[76, 3], [73, 1]]],
  [34, [58, 62, 65], [[74, 1], [77, 1], [82, 2]]],
  [36, [55, 60, 64], [[79, 1.5], [77, 0.5], [76, 1], [79, 1]]],
  [42, [57, 62, 66], [[78, 1], [81, 1], [86, 2]]],
  [43, [59, 62, 67], [[85, 0.5], [83, 1.5], [79, 1], [83, 1]]],
  [40, [59, 62, 67], [[79, 1], [78, 0.5], [76, 1.5], [79, 1]]],
  [45, [57, 61, 64], [[76, 2], [73, 1], [76, 1]]],
];
const HORIZON = [
  [38, [57, 62, 66], [[78, 3], [76, 1]]],
  [38, [59, 62, 67], [[74, 2], [71, 2]]],
  [38, [57, 62, 66], [[69, 1], [74, 1], [78, 2]]],
  [38, [59, 62, 67], [[79, 1], [78, 1], [74, 2]]],
  [35, [54, 59, 62], [[78, 1.5], [76, 0.5], [74, 2]]],
  [40, [55, 59, 64], [[71, 1], [76, 1], [79, 2]]],
  [43, [55, 59, 62], [[74, 2], [71, 1], [67, 1]]],
  [45, [57, 64, 69], [[69, 4]]],
];
export const SCORE = [
  ...DAWN.map((bar) => ['dawn', ...bar]),
  ...JOURNEY.map((bar) => ['journey', ...bar]),
  ...TRIUMPH.map((bar) => ['triumph', ...bar]),
  ...HORIZON.map((bar) => ['horizon', ...bar]),
];

// Sustained instruments: oscillator layers as [waveform, detune in cents, pitch ratio, share], then the
// low-pass filter's brightness as a multiple of the note's pitch, and how it swells and fades.
const VOICES = {
  strings: { layers: [['sawtooth', -9, 1, 0.36], ['sawtooth', 1, 1, 0.3], ['sawtooth', 10, 1, 0.34]], bright: 4.2, attack: 0.42, release: 0.85, vibrato: 5, spread: 0.45, wet: 0.5 },
  violins: { layers: [['sawtooth', -8, 1, 0.4], ['sawtooth', 7, 1, 0.4], ['triangle', 0, 0.5, 0.3]], bright: 4.4, attack: 0.14, release: 0.4, vibrato: 11, spread: -0.3, wet: 0.5 },
  basses: { layers: [['sawtooth', -5, 1, 0.45], ['sawtooth', 5, 1, 0.35], ['sine', 0, 1, 0.5]], bright: 5, attack: 0.25, release: 0.6, vibrato: 0, spread: 0.2, wet: 0.3 },
  horn: { layers: [['sawtooth', -3, 1, 0.45], ['triangle', 3, 1, 0.65]], bright: 3, attack: 0.11, release: 0.4, vibrato: 4, spread: 0.25, wet: 0.65, swell: 0.5 },
  brass: { layers: [['sawtooth', -6, 1, 0.5], ['sawtooth', 6, 1, 0.5]], bright: 6, attack: 0.07, release: 0.3, vibrato: 3, spread: -0.15, wet: 0.45, swell: 0.35 },
  flute: { layers: [['sine', 0, 1, 0.8], ['triangle', 4, 1, 0.25], ['sine', 0, 2, 0.12]], bright: 7, attack: 0.09, release: 0.3, vibrato: 12, spread: 0.1, wet: 0.7 },
};
// Vowel resonances of an "ah", as [frequency, Q, level].
const FORMANTS = [[640, 5, 1], [1080, 8, 0.6], [2500, 10, 0.22]];
const REVERB_SECONDS = 3.4;

const pitch = (note) => 440 * 2 ** ((note - 69) / 12);

function noiseBuffer(context, channels, seconds, shape) {
  const buffer = context.createBuffer(channels, Math.ceil(context.sampleRate * seconds), context.sampleRate);
  for (let channel = 0; channel < channels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let index = 0; index < samples.length; index++) samples[index] = (Math.random() * 2 - 1) * shape(index / samples.length);
  }
  return buffer;
}

export class Orchestra {
  constructor(context, destination) {
    this.context = context;
    this.noise = noiseBuffer(context, 1, 2, () => 1);
    this.output = context.createDynamicsCompressor();
    this.output.threshold.value = -16;
    this.output.ratio.value = 3;
    this.output.attack.value = 0.02;
    this.output.release.value = 0.4;
    this.output.connect(destination);
    // A concert hall: one long, darkened reverberation shared by every instrument.
    this.hall = context.createConvolver();
    this.hall.buffer = noiseBuffer(context, 2, REVERB_SECONDS, (at) => (1 - at) ** 3.2);
    const warmth = context.createBiquadFilter();
    warmth.type = 'lowpass';
    warmth.frequency.value = 3600;
    this.hall.connect(warmth);
    warmth.connect(this.output);
  }

  // Routes one note to the stage at its seat, with its share of the hall. Returns the nodes to release afterwards.
  seat(source, pan, wet) {
    const seat = this.context.createStereoPanner();
    const send = this.context.createGain();
    seat.pan.value = pan;
    send.gain.value = wet;
    source.connect(seat);
    seat.connect(this.output);
    seat.connect(send);
    send.connect(this.hall);
    return [source, seat, send];
  }

  oscillator(waveform, frequency, detune, start, end) {
    const oscillator = this.context.createOscillator();
    oscillator.type = waveform;
    oscillator.frequency.value = frequency;
    oscillator.detune.value = detune;
    oscillator.start(start);
    oscillator.stop(end);
    return oscillator;
  }

  sustain(name, note, start, duration, level) {
    const { layers, bright, attack, release, vibrato, spread, wet, swell } = VOICES[name];
    const { context } = this;
    const hz = pitch(note);
    const rise = Math.min(attack, duration * 0.5);
    const end = start + duration + release;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(level, start + rise);
    envelope.gain.setValueAtTime(level, start + Math.max(rise, duration));
    envelope.gain.linearRampToValueAtTime(0, end);
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.5;
    const open = Math.min(9000, hz * bright + 350);
    if (swell) {
      // Brass brightens as it is blown harder, then settles.
      filter.frequency.setValueAtTime(open * swell, start);
      filter.frequency.linearRampToValueAtTime(open, start + rise + 0.1);
      filter.frequency.linearRampToValueAtTime(open * 0.75, start + Math.max(rise + 0.2, duration));
    } else filter.frequency.value = open;
    filter.connect(envelope);
    const nodes = [filter, ...this.seat(envelope, spread, wet)];
    let wobble;
    if (vibrato && duration > BEAT * 0.9) {
      const lfo = this.oscillator('sine', 5.1, 0, start, end);
      wobble = context.createGain();
      wobble.gain.setValueAtTime(0, start);
      wobble.gain.linearRampToValueAtTime(vibrato, start + Math.min(0.9, duration * 0.7));
      lfo.connect(wobble);
      nodes.push(lfo, wobble);
    }
    let last;
    for (const [waveform, detune, ratio, share] of layers) {
      last = this.oscillator(waveform, hz * ratio, detune, start, end);
      const mix = context.createGain();
      mix.gain.value = share;
      wobble?.connect(last.detune);
      last.connect(mix);
      mix.connect(filter);
      nodes.push(last, mix);
    }
    last.onended = () => { for (const node of nodes) node.disconnect(); };
  }

  choir(notes, start, duration, level) {
    const { context } = this;
    const end = start + duration + 0.9;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(level, start + 0.5);
    envelope.gain.setValueAtTime(level, start + duration);
    envelope.gain.linearRampToValueAtTime(0, end);
    const nodes = this.seat(envelope, 0, 0.8);
    const singers = context.createGain();
    nodes.push(singers);
    for (const [frequency, q, share] of FORMANTS) {
      const formant = context.createBiquadFilter();
      const mix = context.createGain();
      formant.type = 'bandpass';
      formant.frequency.value = frequency;
      formant.Q.value = q;
      mix.gain.value = share;
      singers.connect(formant);
      formant.connect(mix);
      mix.connect(envelope);
      nodes.push(formant, mix);
    }
    let last;
    for (const note of notes) {
      for (const detune of [-12, 11]) {
        last = this.oscillator('sawtooth', pitch(note), detune, start, end);
        last.connect(singers);
        nodes.push(last);
      }
    }
    last.onended = () => { for (const node of nodes) node.disconnect(); };
  }

  // Struck and plucked notes: an instant attack that rings away.
  pluck(note, start, ring, level, pan, bright = false) {
    const { context } = this;
    const hz = pitch(note);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(level, start + 0.006);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + ring);
    const nodes = this.seat(envelope, pan, 0.5);
    const body = this.oscillator(bright ? 'sawtooth' : 'triangle', hz, 0, start, start + ring);
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(hz * 6 + 300, start);
    filter.frequency.exponentialRampToValueAtTime(hz * 1.5 + 100, start + ring * 0.6);
    body.connect(filter);
    filter.connect(envelope);
    body.onended = () => { for (const node of [...nodes, body, filter]) node.disconnect(); };
  }

  hiss(type, frequency, start, rise, fall, level, wet) {
    const { context } = this;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const envelope = context.createGain();
    source.buffer = this.noise;
    source.loop = true;
    filter.type = type;
    filter.frequency.value = frequency;
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(level, start + rise);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + rise + fall);
    source.connect(filter);
    filter.connect(envelope);
    const nodes = [source, filter, ...this.seat(envelope, 0, wet)];
    source.start(start);
    source.stop(start + rise + fall);
    source.onended = () => { for (const node of nodes) node.disconnect(); };
  }

  timpani(note, start, level) {
    const { context } = this;
    const hz = pitch(note);
    const drum = this.oscillator('sine', hz, 0, start, start + 1.6);
    drum.frequency.setValueAtTime(hz * 1.35, start);
    drum.frequency.exponentialRampToValueAtTime(hz, start + 0.07);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(level, start + 0.005);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + 1.6);
    drum.connect(envelope);
    const nodes = [drum, ...this.seat(envelope, -0.1, 0.5)];
    drum.onended = () => { for (const node of nodes) node.disconnect(); };
    this.hiss('lowpass', 420, start, 0.004, 0.12, level * 0.5, 0.4);
  }

  roll(note, start, beats, from, to) {
    const strokes = Math.round(beats * 6);
    for (let stroke = 0; stroke < strokes; stroke++) {
      this.timpani(note, start + stroke * BEAT / 6, from + (to - from) * (stroke / strokes) ** 1.5);
    }
  }

  melody(name, notes, start, level, shift = 0) {
    let at = start;
    for (const [note, beats] of notes) {
      const duration = beats * BEAT;
      if (note !== null) this.sustain(name, note + shift, at, duration * 0.96, level);
      at += duration;
    }
  }

  playBar(index, start) {
    const position = index % SCORE.length;
    const [section, bass, chord, tune] = SCORE[position];
    const bar = position % 8;
    const triumph = section === 'triumph';
    const pad = { dawn: 0.026, journey: 0.040, triumph: 0.040, horizon: 0.027 }[section];
    for (const note of chord) this.sustain('strings', note, start, BAR_SECONDS, pad);
    this.sustain('basses', bass, start, BAR_SECONDS, triumph ? 0.085 : 0.06);
    if (section === 'dawn') {
      this.melody('horn', tune, start, 0.085);
      if (bar >= 4) this.harp(bass, chord, start, 0.03);
      if (bar === 7) this.roll(45, start + BEAT * 2, 2, 0.02, 0.09);
    } else if (section === 'journey') {
      this.melody('violins', tune, start, 0.09);
      this.harp(bass, chord, start, 0.045);
      if (bar >= 4) {
        this.sustain('horn', chord[0], start, BAR_SECONDS * 0.95, 0.05);
        this.sustain('horn', chord[2], start, BAR_SECONDS * 0.95, 0.04);
        this.choir(chord, start, BAR_SECONDS, 0.035);
      }
      if (bar === 7) {
        this.roll(45, start, 4, 0.03, 0.19);
        this.hiss('highpass', 5200, start + BEAT, BEAT * 3, 1.8, 0.035, 0.5);
      }
    } else if (triumph) {
      // Trumpets carry the opening theme with violins above and horns below.
      this.melody('brass', tune, start, 0.062);
      this.melody('violins', tune, start, 0.045);
      this.melody('horn', tune, start, 0.05, -12);
      for (const note of chord) this.sustain('brass', note - (note > 62 ? 12 : 0), start, BAR_SECONDS * 0.92, 0.026);
      this.choir([...chord, chord[1] + 12], start, BAR_SECONDS, 0.055);
      for (let step = 0; step < 8; step++) {
        this.pluck(step % 4 === 3 ? bass + 19 : bass + 12, start + step * BEAT / 2, 0.34, step % 2 ? 0.05 : 0.08, 0.3, true);
      }
      this.timpani(bass, start, 0.24);
      this.timpani(bass, start + BEAT * 2.5, 0.1);
      this.timpani(bass, start + BEAT * 3, 0.16);
      if (bar === 0 || bar === 4) this.hiss('highpass', 4200, start, 0.012, 2.6, 0.05, 0.5);
      if (bar === 7) this.roll(45, start + BEAT * 2, 2, 0.08, 0.2);
    } else {
      if (bar === 0) this.timpani(bass, start, 0.2);
      this.melody('flute', tune, start, 0.075);
      this.harp(bass, chord, start, 0.04);
      if (bar >= 4) this.sustain('horn', chord[1], start, BAR_SECONDS * 0.95, 0.045);
    }
  }

  // Rolling eighth notes up through the chord and back.
  harp(bass, chord, start, level) {
    const [low, middle, high] = chord;
    [bass + 12, low, middle, high, low + 12, high, middle, low].forEach((note, step) => {
      this.pluck(note, start + step * BEAT / 2, 1.7, level * (step ? 0.85 : 1.15), -0.45);
    });
  }
}
