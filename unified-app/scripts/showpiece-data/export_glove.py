"""Export a themed slice of GloVe with a 3D neighbourhood map. Usage: export_glove.py glove-wiki-gigaword-100.gz"""
import gzip
import sys

import numpy as np
from sklearn.manifold import TSNE

from common import CONFIG, quantise, write_asset

CFG = CONFIG["glove"]


def main(source):
    group_names = list(CFG["groups"])
    wanted = {word: index for index, name in enumerate(group_names) for word in CFG["groups"][name].split()}
    found = {}
    with gzip.open(source, "rt", encoding="utf-8") as lines:
        for line in lines:
            word, _, rest = line.partition(" ")
            if word in wanted and word not in found:
                found[word] = np.fromstring(rest, sep=" ", dtype=np.float32)
            if len(found) == len(wanted):
                break
    missing = sorted(set(wanted) - set(found))
    if missing:
        raise SystemExit(f"missing words: {missing}")

    words = list(wanted)
    vectors = np.stack([found[word] for word in words])
    vectors /= np.linalg.norm(vectors, axis=1, keepdims=True)
    layout = TSNE(3, perplexity=CFG["perplexity"], metric="cosine", init="random", random_state=CFG["seed"]).fit_transform(vectors)
    layout -= layout.mean(0)
    layout /= np.percentile(np.linalg.norm(layout, axis=1), 97)
    write_asset("glove.json", {
        "words": words,
        "groups": group_names,
        "groupOf": [wanted[word] for word in words],
        "vectors": quantise(vectors, 8),
        "layout": quantise(layout, 16),
    })


if __name__ == "__main__":
    main(sys.argv[1])
