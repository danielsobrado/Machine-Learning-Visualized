import React, { useState } from 'react';
import {
  hashingCollisions,
  lengthEffects,
  negationCollision,
  ngramSparsity,
  vocabularyLeakage,
} from './bagOfWordsModel';

const pct = (value, digits = 1) => `${(value * 100).toFixed(digits)}%`;

function Row({ label, children }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 py-2 text-sm last:border-0">
      <span className="text-slate-600">{label}</span>
      <span className="font-mono font-semibold text-slate-950">{children}</span>
    </div>
  );
}

export default function BowAuditLab() {
  const [buckets, setBuckets] = useState(262144);
  const negation = negationCollision();
  const length = lengthEffects(100);
  const sparsity = ngramSparsity(7);
  const hashing = hashingCollisions(50000, buckets);
  const leakage = vocabularyLeakage();
  const [revealed, setRevealed] = useState(false);

  return (
    <div className="p-4 md:p-6">
      <section className="mx-auto max-w-6xl rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Representation audit</div>
        <h2 className="mt-1 text-2xl font-bold text-slate-950">Collisions, length and leakage are priced in</h2>
        <p className="mt-2 max-w-4xl text-sm text-slate-700">
          Exact small examples plus one seeded synthetic corpus (tokens drawn independently from a Zipf law
          over 2,000 words; real text repeats phrases, so held-out n-gram novelty here is an upper bound).
        </p>

        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <article className="rounded-lg border border-slate-200 p-4">
            <h3 className="font-bold text-slate-950">Negation collides, then gets deleted</h3>
            <p className="mt-2 text-sm text-slate-600">
              “{negation.first}” vs “{negation.second}”.
            </p>
            <Row label="Unigram cosine"> {negation.unigramCosine.toFixed(2)} (identical vectors)</Row>
            <Row label="Bigram cosine">{negation.bigramCosine.toFixed(2)} (no shared pair)</Row>
            <Row label="After removing stop words “not”, “very”">
              “not good” → “{negation.strippedNegation}”
            </Row>
            <p className="mt-2 text-sm text-slate-600">
              Stop-word lists often contain “not”. Removing it does not clean the text; it deletes the
              negation and makes the review identical to “good” ({negation.strippedCollision ? 'collision: yes' : 'no'}).
            </p>
          </article>

          <article className="rounded-lg border border-slate-200 p-4">
            <h3 className="font-bold text-slate-950">Length is a direction, repetition saturates</h3>
            <Row label="Document duplicated: cosine">{length.cosine.toFixed(2)}</Row>
            <Row label="Document duplicated: euclidean distance">
              {length.euclidean.toFixed(2)} = original norm {length.baseNorm.toFixed(2)}
            </Row>
            <Row label="Word repeated 100× vs 1×, raw count ratio">{length.rawRatio}×</Row>
            <Row label="Same, sublinear tf 1 + ln(count)">{length.sublinearRatio.toFixed(2)}×</Row>
            <p className="mt-2 text-sm text-slate-600">
              Raw counts make a copy of a document look far away in euclidean space and identical in
              cosine space. Normalisation is a modelling choice, not bookkeeping.
            </p>
          </article>

          <article className="rounded-lg border border-slate-200 p-4">
            <h3 className="font-bold text-slate-950">N-grams buy order with sparsity</h3>
            <Row label="Distinct unigrams / bigrams / trigrams">
              {sparsity.unigram.distinct.toLocaleString()} / {sparsity.bigram.distinct.toLocaleString()} / {sparsity.trigram.distinct.toLocaleString()}
            </Row>
            <Row label="Seen exactly once in training">
              {pct(sparsity.unigram.singletonShare, 0)} / {pct(sparsity.bigram.singletonShare, 0)} / {pct(sparsity.trigram.singletonShare, 0)}
            </Row>
            <Row label="Held-out tokens never seen in training">
              {pct(sparsity.unigram.heldOutUnseenShare)} / {pct(sparsity.bigram.heldOutUnseenShare)} / {pct(sparsity.trigram.heldOutUnseenShare)}
            </Row>
            <p className="mt-2 text-sm text-slate-600">
              Most bigram columns fire once and most held-out bigrams have no column at all. The order
              signal is real; so is the price.
            </p>
          </article>

          <article className="rounded-lg border border-slate-200 p-4">
            <h3 className="font-bold text-slate-950">Hashing collides on schedule</h3>
            <div className="mt-2 flex gap-2">
              {[16384, 65536, 262144, 1048576].map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setBuckets(option)}
                  className={`rounded-md px-2 py-1 text-sm font-medium ${buckets === option ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`}
                >
                  2^{Math.log2(option)}
                </button>
              ))}
            </div>
            <Row label="50,000 terms into buckets">{buckets.toLocaleString()}</Row>
            <Row label="Expected terms sharing a bucket">
              {Math.round(hashing.collidingTerms).toLocaleString()} ({pct(hashing.collidingShare)})
            </Row>
            <Row label="Chance a given term shares its bucket">{pct(hashing.shareProbability)}</Row>
            <p className="mt-2 text-sm text-slate-600">
              Collisions merge unrelated words into one column with one weight. Signed hashing keeps the
              inner product unbiased; it does not unmerge the words.
            </p>
          </article>
        </div>

        <article className="mt-4 rounded-lg border border-slate-200 p-4">
          <h3 className="font-bold text-slate-950">Vocabulary leakage hides the OOV rate</h3>
          <Row label="Held-out unseen-token share, vocabulary fit on training only">{pct(leakage.honestOovShare)}</Row>
          <Row label="Same, vocabulary fit on training + test">{pct(leakage.leakyOovShare)} by construction</Row>
          <Row label="idf of a term in 10 of 1,000 training docs">{leakage.honestIdf.toFixed(2)}</Row>
          <Row label="Same term after leaking 1,000 test docs (100 contain it)">{leakage.leakyIdf.toFixed(2)}</Row>
          <p className="mt-2 text-sm text-slate-600">
            Fitting the vocabulary or idf on all documents does not just peek at test words; it reports a
            deployment OOV rate of zero that will not survive the first new document.
          </p>
        </article>

        <div className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-700">
          <strong className="text-slate-950">Check:</strong> a hashing vectoriser with 2^18 buckets holds
          50,000 terms. Roughly how many terms share a bucket with another term — near zero, hundreds, or thousands?
          <button
            type="button"
            onClick={() => setRevealed(true)}
            className="ml-3 rounded-md bg-slate-900 px-2 py-1 font-medium text-white"
          >
            Reveal
          </button>
          {revealed && (
            <span className="ml-3">
              Thousands: about {Math.round(hashingCollisions(50000, 262144).collidingTerms).toLocaleString()} terms
              ({pct(hashingCollisions(50000, 262144).collidingShare)}), and any given term has a{' '}
              {pct(hashingCollisions(50000, 262144).shareProbability)} chance of sharing.
            </span>
          )}
        </div>
      </section>
    </div>
  );
}
