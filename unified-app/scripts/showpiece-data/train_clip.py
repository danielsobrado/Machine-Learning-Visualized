"""Train image and word encoders into one 3D sphere and record how the pairs line up."""
import numpy as np
import torch
from sklearn.datasets import load_digits
from torch import nn
from torch.nn import functional as F

from common import CONFIG, quantise, write_asset

CFG = CONFIG["clip"]
WORDS = CONFIG["words"]


class WordEncoder(nn.Module):
    def __init__(self):
        super().__init__()
        self.letters = nn.Embedding(27, CFG["letters"])
        self.net = nn.Sequential(nn.Linear(CFG["letters"] * 5, CFG["hidden"]), nn.ReLU(), nn.Linear(CFG["hidden"], 3))
        self.register_buffer("tokens", torch.tensor([[ord(c) - 96 for c in word] + [0] * (5 - len(word)) for word in WORDS]))

    def forward(self):
        return F.normalize(self.net(self.letters(self.tokens).flatten(1)), dim=1)


def main():
    torch.manual_seed(CFG["seed"])
    digits = load_digits()
    images = torch.tensor(digits.data / 16, dtype=torch.float32)
    labels = torch.tensor(digits.target)
    shown = np.random.default_rng(CFG["seed"]).choice(len(images), CFG["images"], replace=False)
    image_encoder = nn.Sequential(nn.Linear(64, CFG["hidden"]), nn.ReLU(), nn.Linear(CFG["hidden"], 3))
    word_encoder = WordEncoder()
    optimizer = torch.optim.Adam([*image_encoder.parameters(), *word_encoder.parameters()], CFG["rate"])
    # Early training moves fastest, so record it more densely.
    record = {int(round((i / (CFG["snapshots"] - 1)) ** 2.2 * CFG["steps"])) for i in range(CFG["snapshots"])}
    picture_path, word_path, accuracy, steps = [], [], [], []
    for step in range(CFG["steps"] + 1):
        if step in record:
            with torch.no_grad():
                pictures, words = F.normalize(image_encoder(images), dim=1), word_encoder()
                accuracy.append(round(float(((pictures @ words.T).argmax(1) == labels).float().mean()), 4))
                picture_path.append(pictures[shown].numpy())
                word_path.append(words.numpy())
                steps.append(step)
        rows = torch.randint(len(images), (CFG["batch"],))
        logits = F.normalize(image_encoder(images[rows]), dim=1) @ word_encoder()[labels[rows]].T / CFG["temperature"]
        same = (labels[rows][:, None] == labels[rows][None]).float()
        targets = same / same.sum(1, keepdim=True)
        loss = (F.cross_entropy(logits, targets) + F.cross_entropy(logits.T, targets)) / 2
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
    print("clip accuracy", accuracy[0], accuracy[-1], flush=True)
    write_asset("clip.json", {
        "words": WORDS,
        "labels": digits.target[shown].tolist(),
        "steps": steps,
        "accuracy": accuracy,
        "images": quantise(images[shown].numpy(), 8),
        "picturePath": quantise(np.stack(picture_path), 8),
        "wordPath": quantise(np.stack(word_path), 8),
    })


if __name__ == "__main__":
    main()
