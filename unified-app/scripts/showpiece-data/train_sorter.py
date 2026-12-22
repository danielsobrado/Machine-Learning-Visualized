"""Train the small decoder-only transformer shown in the Transformer lesson to sort letters."""
import math

import torch
from torch import nn
from torch.nn import functional as F

from common import CONFIG, quantise, write_asset

CFG = CONFIG["sorter"]
VOCAB = CFG["alphabet"] + CFG["separator"] + CFG["end"]
LETTERS = len(CFG["alphabet"])
SEPARATOR, END = LETTERS, LETTERS + 1
CONTEXT = CFG["maxLetters"] * 2 + 2


class Block(nn.Module):
    def __init__(self, width, heads, hidden, causal):
        super().__init__()
        self.heads, self.causal = heads, causal
        self.norm1, self.norm2 = nn.LayerNorm(width), nn.LayerNorm(width)
        self.query, self.key, self.value, self.out = (nn.Linear(width, width, bias=False) for _ in range(4))
        self.up, self.down = nn.Linear(width, hidden), nn.Linear(hidden, width)

    def forward(self, x):
        batch, length, width = x.shape
        split = lambda t: t.view(batch, length, self.heads, -1).transpose(1, 2)
        h = self.norm1(x)
        mixed = F.scaled_dot_product_attention(split(self.query(h)), split(self.key(h)), split(self.value(h)), is_causal=self.causal)
        x = x + self.out(mixed.transpose(1, 2).reshape(batch, length, width))
        return x + self.down(F.relu(self.up(self.norm2(x))))


def attention_block(settings, causal):
    return Block(settings["width"], settings["heads"], settings["feedForward"], causal)


class Sorter(nn.Module):
    def __init__(self):
        super().__init__()
        self.token = nn.Embedding(len(VOCAB), CFG["width"])
        self.position = nn.Embedding(CONTEXT, CFG["width"])
        self.blocks = nn.ModuleList(attention_block(CFG, causal=True) for _ in range(CFG["layers"]))
        self.norm = nn.LayerNorm(CFG["width"])
        self.unembed = nn.Linear(CFG["width"], len(VOCAB), bias=False)

    def forward(self, tokens):
        x = self.token(tokens) + self.position(torch.arange(tokens.shape[1]))
        for block in self.blocks:
            x = block(x)
        return self.unembed(self.norm(x))


def make_batch(size):
    count = int(torch.randint(CFG["minLetters"], CFG["maxLetters"] + 1, ()))
    letters = torch.randint(LETTERS, (size, count))
    # Half the rows draw from few letters so repeats are common.
    letters[: size // 2] %= torch.randint(3, LETTERS + 1, (size // 2, 1))
    marks = lambda token: torch.full((size, 1), token)
    return torch.cat([letters, marks(SEPARATOR), letters.sort(1).values, marks(END)], 1), count


@torch.no_grad()
def exact_accuracy(model):
    correct = total = 0
    while total < CFG["evaluationWords"]:
        rows, count = make_batch(250)
        tokens = rows[:, : count + 1]
        for _ in range(count + 1):
            tokens = torch.cat([tokens, model(tokens)[:, -1:].argmax(-1)], 1)
        correct += int((tokens == rows).all(1).sum())
        total += len(rows)
    return correct / total


def main():
    torch.manual_seed(CFG["seed"])
    model = Sorter()
    optimizer = torch.optim.AdamW(model.parameters(), CFG["rate"], weight_decay=CFG["weightDecay"])
    schedule = torch.optim.lr_scheduler.LambdaLR(
        optimizer, lambda step: min(1, step / 300) * 0.5 * (1 + math.cos(math.pi * step / CFG["steps"]))
    )
    for step in range(CFG["steps"]):
        rows, count = make_batch(CFG["batch"])
        logits = model(rows[:, :-1])[:, count:]
        loss = F.cross_entropy(logits.reshape(-1, len(VOCAB)), rows[:, count + 1 :].reshape(-1))
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
        schedule.step()
        if step % 1000 == 0:
            print(step, round(loss.item(), 4), exact_accuracy(model), flush=True)

    accuracy = exact_accuracy(model)
    print("exact accuracy", accuracy)
    write_asset("sorter.json", {
        "vocabulary": VOCAB,
        "width": CFG["width"],
        "heads": CFG["heads"],
        "layers": CFG["layers"],
        "maxLetters": CFG["maxLetters"],
        "accuracy": accuracy,
        "parameters": sum(p.numel() for p in model.parameters()),
        "weights": {name: quantise(p.detach().numpy(), 16) for name, p in model.named_parameters()},
    })


if __name__ == "__main__":
    main()
