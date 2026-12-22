"""Export a balanced sample of the 8x8 handwritten digits used by the PCA lesson."""
import numpy as np
from sklearn.datasets import load_digits

from common import CONFIG, quantise, write_asset

CFG = CONFIG["digits"]


def main():
    digits = load_digits()
    random = np.random.default_rng(CFG["seed"])
    picks = np.concatenate([
        random.choice(np.flatnonzero(digits.target == label), CFG["perDigit"], replace=False) for label in range(10)
    ])
    random.shuffle(picks)
    write_asset("digits.json", {
        "side": 8,
        "labels": digits.target[picks].tolist(),
        "images": quantise(digits.data[picks] / 16, 8),
    })


if __name__ == "__main__":
    main()
