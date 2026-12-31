import assert from 'node:assert/strict';
import test from 'node:test';
import {
  beamDecode, buildSpeechLab, burstCapture, collapsePath, ctcLogProbability,
  formantSeparation, greedyDecode, melSpectrogram, plantedRepeatEmissions,
  stft, synthesize, synthesizeTone, tokenBudget, vowelAccuracy, wordErrorRate,
} from './speechAudioModel.js';

test('a known tone peaks at its own STFT bin and nearest mel band', () => {
  const { frames, binHz } = stft(synthesizeTone(1000), { windowMs: 25, hopMs: 10 });
  const power = frames[5].power;
  const peakBin = power.indexOf(Math.max(...power));
  assert.equal(binHz, 31.25);
  assert.equal(peakBin * binHz, 1000);
  const mel = melSpectrogram(synthesizeTone(1000), {});
  const row = mel.logMel[5];
  const peakMelHz = mel.melCentresHz[row.indexOf(Math.max(...row))];
  assert.ok(Math.abs(peakMelHz - 1000) < 150, `mel centre ${peakMelHz}`);
});

test('synthesis is seeded and segment ground truth tiles the waveform', () => {
  const a = synthesize({});
  const b = synthesize({});
  assert.deepEqual(a.samples, b.samples);
  assert.equal(a.durationMs, 1130);
  assert.equal(a.segments.map((s) => s.label).join(''), 'aituae');
  assert.equal(a.samples.length, Math.round(1.13 * 16000));
});

test('token budget arithmetic: Whisper front end and alternatives', () => {
  const whisper = tokenBudget({});
  assert.equal(whisper.samples, 480000);
  assert.equal(whisper.frames, 3000);
  assert.equal(whisper.melValues, 240000);
  assert.equal(whisper.tokens, 1500);
  assert.equal(whisper.tokensPerSecond, 50);
  assert.equal(whisper.attentionEntries, 2250000);
  // Halving tokens quarters attention entries.
  const noDown = tokenBudget({ downsample: 1 });
  assert.equal(noDown.attentionEntries, 4 * whisper.attentionEntries);
  // A 128k context at 50 tokens/s holds about 42.7 minutes of audio.
  assert.ok(Math.abs(whisper.minutesInContext(128000) - 42.667) < 0.01);
});

test('window length trades frequency resolution against time smear', () => {
  const short = formantSeparation({ windowMs: 5 });
  const standard = formantSeparation({ windowMs: 25 });
  assert.equal(short.frequencyResolutionHz, 200);
  assert.equal(standard.frequencyResolutionHz, 40);
  // 300/420 Hz tones merge at 5 ms (valley at peak level), resolve at 25 ms.
  assert.ok(short.valleyRatio > 0.9, `short valley ${short.valleyRatio}`);
  assert.ok(standard.valleyRatio < 0.3, `standard valley ${standard.valleyRatio}`);
});

test('a large hop steps over the short burst segment', () => {
  const fine = burstCapture({ hopMs: 10 });
  const coarse = burstCapture({ hopMs: 40 });
  assert.equal(fine.framesInside, 3);
  assert.equal(coarse.framesInside, 1);
  // Peak burst frame loses about a decade of power to smearing.
  assert.ok(fine.burstPeakLogEnergy - coarse.burstPeakLogEnergy > 0.8);
});

test('CTC collapse merges repeats unless a blank separates them', () => {
  assert.equal(collapsePath([1, 1, 1], ['l', 'o']), 'l');
  assert.equal(collapsePath([1, 1, 0, 1], ['l', 'o']), 'll');
  assert.equal(collapsePath([0, 1, 2, 2, 0, 2], ['l', 'o']), 'loo');
  assert.equal(collapsePath([0, 0, 0], ['l', 'o']), '');
});

test('CTC forward DP matches brute-force path enumeration', () => {
  const alphabet = ['a', 'b'];
  const emissions = [
    [0.2, 0.5, 0.3], [0.4, 0.4, 0.2], [0.1, 0.3, 0.6], [0.5, 0.25, 0.25],
  ];
  const brute = {};
  const walk = (t, path, p) => {
    if (t === emissions.length) {
      const key = collapsePath(path, alphabet);
      brute[key] = (brute[key] ?? 0) + p;
      return;
    }
    emissions[t].forEach((prob, symbol) => walk(t + 1, [...path, symbol], p * prob));
  };
  walk(0, [], 1);
  for (const target of ['', 'a', 'aa', 'ab', 'ba', 'b', 'aba']) {
    const dp = Math.exp(ctcLogProbability(emissions, alphabet, target));
    assert.ok(Math.abs(dp - (brute[target] ?? 0)) < 1e-12, `${target}: ${dp} vs ${brute[target]}`);
  }
  // All transcript probabilities sum to one.
  const total = Object.values(brute).reduce((s, v) => s + v, 0);
  assert.ok(Math.abs(total - 1) < 1e-12);
});

test('greedy CTC drops the planted repeat that beam search keeps', () => {
  const { alphabet, emissions } = plantedRepeatEmissions();
  const greedy = greedyDecode(emissions, alphabet);
  assert.equal(greedy.transcript, 'l');
  const beam = beamDecode(emissions, alphabet, 8);
  assert.equal(beam.best.transcript, 'll');
  assert.ok(Math.abs(beam.best.probability - 0.383) < 0.01, `beam ${beam.best.probability}`);
  const single = Math.exp(ctcLogProbability(emissions, alphabet, 'l'));
  const double = Math.exp(ctcLogProbability(emissions, alphabet, 'll'));
  assert.ok(Math.abs(single - 0.098) < 0.01, `single ${single}`);
  assert.ok(Math.abs(double - beam.best.probability) < 0.005);
  assert.ok(double > 3 * single);
});

test('WER counts substitutions, deletions, insertions and can exceed 100%', () => {
  const sub = wordErrorRate('the cat sat'.split(' '), 'the dog sat'.split(' '));
  assert.deepEqual([sub.substitutions, sub.deletions, sub.insertions], [1, 0, 0]);
  assert.ok(Math.abs(sub.wer - 1 / 3) < 1e-12);
  const hallucinated = wordErrorRate(['thank', 'you'], ['thank', 'you', 'for', 'watching', 'please', 'subscribe']);
  assert.equal(hallucinated.insertions, 4);
  assert.equal(hallucinated.wer, 2);
  const empty = wordErrorRate('speech is hard'.split(' '), []);
  assert.equal(empty.deletions, 3);
  assert.equal(empty.wer, 1);
  const perfect = wordErrorRate(['a', 'b'], ['a', 'b']);
  assert.equal(perfect.wer, 0);
});

test('noise degrades measured vowel template accuracy', () => {
  assert.equal(vowelAccuracy({ snrDb: Infinity }).accuracy, 1);
  assert.equal(vowelAccuracy({ snrDb: 10 }).accuracy, 1);
  const zero = vowelAccuracy({ snrDb: 0 });
  const negative = vowelAccuracy({ snrDb: -5 });
  assert.ok(zero.accuracy < 1 && zero.accuracy > negative.accuracy,
    `0dB ${zero.accuracy} -5dB ${negative.accuracy}`);
  assert.ok(Math.abs(negative.accuracy - 0.733) < 0.01);
});

test('lab aggregates pin the headline numbers', () => {
  const lab = buildSpeechLab();
  assert.equal(lab.whisper.tokensPerSecond, 50);
  assert.equal(lab.ctc.greedy.transcript, 'l');
  assert.equal(lab.ctc.beamBest.transcript, 'll');
  assert.equal(lab.werExamples[1].wer, 2);
  assert.equal(lab.tone.peakHz, 1000);
});
