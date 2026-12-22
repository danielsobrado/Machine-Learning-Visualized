"""Train a masked diffusion language model on sentences whose words must agree with each other."""
import random

import torch
from torch import nn
from torch.nn import functional as F

from common import CONFIG, quantise, write_asset
from train_sorter import attention_block

CFG = CONFIG["maskedText"]


def plural(group, index):
    return group["plural"][index] if "plural" in group else group["nouns"][index] + "s"


def third_person(verb):
    return verb + ("es" if verb.endswith(("sh", "ch", "s", "x")) else "s")


def make_sentence(rng):
    group = rng.choice(CFG["subjects"])
    noun = rng.randrange(len(group["nouns"]))
    verb = rng.choice(group["verbs"])
    if rng.random() < 0.5:
        article = rng.choice(["a", "an"])
        start = [article, rng.choice(CFG["one"][article]), group["nouns"][noun], third_person(verb)]
    else:
        start = [rng.choice(CFG["many"]), rng.choice(CFG["adjectives"]), plural(group, noun), verb]
    return (*start, rng.choice(group["prepositions"]), "the", rng.choice(CFG["places"]), rng.choice(group["places"]))


def every_word():
    rng = random.Random(0)
    return sorted({word for _ in range(60000) for word in make_sentence(rng)})


VOCAB = every_word()
MASK = len(VOCAB)
LENGTH = 8


class MaskedModel(nn.Module):
    def __init__(self):
        super().__init__()
        self.token = nn.Embedding(len(VOCAB) + 1, CFG["width"])
        self.position = nn.Embedding(LENGTH, CFG["width"])
        self.blocks = nn.ModuleList(attention_block(CFG, causal=False) for _ in range(CFG["layers"]))
        self.norm = nn.LayerNorm(CFG["width"])
        self.unembed = nn.Linear(CFG["width"], len(VOCAB), bias=False)

    def forward(self, tokens):
        x = self.token(tokens) + self.position(torch.arange(LENGTH))
        for block in self.blocks:
            x = block(x)
        return self.unembed(self.norm(x))


def valid(words):
    first, adjective, noun, verb, preposition, the, place_adjective, place = words
    for group in CFG["subjects"]:
        single, many = group["nouns"], [plural(group, i) for i in range(len(group["nouns"]))]
        one = first in ("a", "an") and adjective in CFG["one"][first] and noun in single and verb in map(third_person, group["verbs"])
        several = first in CFG["many"] and adjective in CFG["adjectives"] and noun in many and verb in group["verbs"]
        rest = preposition in group["prepositions"] and the == "the" and place_adjective in CFG["places"] and place in group["places"]
        if (one or several) and rest:
            return True
    return False


@torch.no_grad()
def generation_validity(model, reveal_steps):
    count = CFG["evaluationSentences"]
    tokens = torch.full((count, LENGTH), MASK)
    for step in range(reveal_steps):
        probabilities = model(tokens).softmax(-1)
        picks = torch.multinomial(probabilities.flatten(0, 1), 1).view(count, LENGTH)
        confidence = probabilities.gather(-1, picks[..., None])[..., 0].masked_fill(tokens != MASK, -1)
        target = round(LENGTH * (step + 1) / reveal_steps) - round(LENGTH * step / reveal_steps)
        chosen = confidence.topk(target, 1).indices
        tokens.scatter_(1, chosen, picks.gather(1, chosen))
    return sum(valid([VOCAB[t] for t in row]) for row in tokens.tolist()) / count


def main():
    torch.manual_seed(CFG["seed"])
    rng = random.Random(CFG["seed"])
    index = {word: i for i, word in enumerate(VOCAB)}
    corpus = torch.tensor([[index[w] for w in make_sentence(rng)] for _ in range(60000)])
    model = MaskedModel()
    optimizer = torch.optim.AdamW(model.parameters(), CFG["rate"])
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, CFG["steps"])
    for step in range(CFG["steps"]):
        clean = corpus[torch.randint(len(corpus), (CFG["batch"],))]
        hidden = torch.rand(clean.shape) < torch.rand(len(clean), 1).clamp(min=0.05)
        logits = model(clean.masked_fill(hidden, MASK))
        loss = F.cross_entropy(logits[hidden], clean[hidden])
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
        schedule.step()
    validity = {str(n): generation_validity(model, n) for n in (1, 2, 4, 8)}
    print("masked text validity", validity, flush=True)
    write_asset("masked-text.json", {
        "vocabulary": VOCAB, "width": CFG["width"], "heads": CFG["heads"], "layers": CFG["layers"], "length": LENGTH,
        "validity": validity,
        "rules": {key: CFG[key] for key in ("one", "many", "adjectives", "places", "subjects")},
        "weights": {name: quantise(p.detach().numpy(), 8) for name, p in model.named_parameters()},
    })


if __name__ == "__main__":
    main()
