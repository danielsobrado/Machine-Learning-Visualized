"""Train a miniature SD3-style model: joint text-image attention, adaLN conditioning, rectified flow."""
import copy
import math

import torch
from sklearn.datasets import load_digits
from torch import nn
from torch.nn import functional as F

from common import CONFIG, quantise, write_asset

CFG = CONFIG["diffusionTransformer"]
WORDS = CONFIG["words"]
LETTERS, SIDE = 5, 8
GRID = SIDE // CFG["patch"]
PROMPTS = torch.tensor([[ord(c) - 96 for c in word] + [0] * (LETTERS - len(word)) for word in WORDS] + [[0] * LETTERS])
EMPTY = len(WORDS)


def patchify(images):
    p = CFG["patch"]
    return images.view(-1, GRID, p, GRID, p).transpose(2, 3).reshape(len(images), GRID * GRID, p * p)


def unpatchify(patches):
    p = CFG["patch"]
    return patches.view(-1, GRID, GRID, p, p).transpose(2, 3).reshape(len(patches), SIDE * SIDE)


class Stream(nn.Module):
    """One modality's private weights inside a joint block."""

    def __init__(self):
        super().__init__()
        width = CFG["width"]
        self.qkv, self.out = nn.Linear(width, width * 3), nn.Linear(width, width)
        self.up, self.down = nn.Linear(width, CFG["feedForward"]), nn.Linear(CFG["feedForward"], width)
        self.modulation = nn.Linear(width, width * 6)
        nn.init.zeros_(self.modulation.weight)
        nn.init.zeros_(self.modulation.bias)


class JointBlock(nn.Module):
    def __init__(self):
        super().__init__()
        self.text, self.image = Stream(), Stream()

    def forward(self, text, image, condition):
        width, heads = CFG["width"], CFG["heads"]
        settings, parts = [], []
        for stream, x in ((self.text, text), (self.image, image)):
            shift1, scale1, gate1, shift2, scale2, gate2 = stream.modulation(condition)[:, None].chunk(6, -1)
            settings.append((gate1, shift2, scale2, gate2))
            parts.append(stream.qkv(F.layer_norm(x, (width,)) * (1 + scale1) + shift1))
        q, k, v = (t.view(len(t), -1, heads, width // heads).transpose(1, 2) for t in torch.cat(parts, 1).chunk(3, -1))
        mixed = F.scaled_dot_product_attention(q, k, v).transpose(1, 2).flatten(2)
        results = []
        for stream, x, mix, (gate1, shift2, scale2, gate2) in zip(
            (self.text, self.image), (text, image), mixed.split([text.shape[1], image.shape[1]], 1), settings
        ):
            x = x + gate1 * stream.out(mix)
            h = F.layer_norm(x, (width,)) * (1 + scale2) + shift2
            results.append(x + gate2 * stream.down(F.gelu(stream.up(h), approximate="tanh")))
        return results


class MiniSd3(nn.Module):
    def __init__(self):
        super().__init__()
        width, pixels = CFG["width"], CFG["patch"] ** 2
        self.letter, self.letter_position = nn.Embedding(27, width), nn.Parameter(torch.randn(LETTERS, width) * 0.1)
        self.patch, self.patch_position = nn.Linear(pixels, width), nn.Parameter(torch.randn(GRID * GRID, width) * 0.1)
        self.time1, self.time2 = nn.Linear(width, width), nn.Linear(width, width)
        self.pooled = nn.Linear(width, width)
        self.blocks = nn.ModuleList(JointBlock() for _ in range(CFG["layers"]))
        self.final_modulation, self.final = nn.Linear(width, width * 2), nn.Linear(width, pixels)

    def forward(self, patches, time, tokens):
        width = CFG["width"]
        text = self.letter(tokens) + self.letter_position
        image = self.patch(patches) + self.patch_position
        waves = torch.exp(-math.log(1000) * torch.arange(width // 2) / (width // 2)) * time[:, None] * 100
        condition = self.time2(F.silu(self.time1(torch.cat([waves.cos(), waves.sin()], 1)))) + self.pooled(text.mean(1))
        condition = F.silu(condition)
        for block in self.blocks:
            text, image = block(text, image, condition)
        shift, scale = self.final_modulation(condition)[:, None].chunk(2, -1)
        return self.final(F.layer_norm(image, (width,)) * (1 + scale) + shift)


@torch.no_grad()
def sample(model, labels, steps, guidance):
    x = torch.randn(len(labels), GRID * GRID, CFG["patch"] ** 2)
    empty = torch.full_like(labels, EMPTY)
    for step in range(steps):
        t = torch.full((len(labels),), 1 - step / steps)
        plain, prompted = model(x, t, PROMPTS[empty]), model(x, t, PROMPTS[labels])
        x = x - (plain + guidance * (prompted - plain)) / steps
    return unpatchify(x)


def main():
    torch.manual_seed(CFG["seed"])
    digits = load_digits()
    images = patchify(torch.tensor(digits.data / 8 - 1, dtype=torch.float32))
    labels = torch.tensor(digits.target)
    model = MiniSd3()
    average = copy.deepcopy(model)
    print("parameters", sum(p.numel() for p in model.parameters()), flush=True)
    optimizer = torch.optim.AdamW(model.parameters(), CFG["rate"], weight_decay=0.01)
    schedule = torch.optim.lr_scheduler.OneCycleLR(optimizer, CFG["rate"], CFG["steps"], pct_start=0.05)
    judge = nn.Sequential(nn.Linear(64, 96), nn.ReLU(), nn.Linear(96, 10))
    judge_optimizer = torch.optim.Adam(judge.parameters(), 0.002)
    flat = unpatchify(images)
    for _ in range(3000):
        rows = torch.randint(len(flat), (128,))
        judge_loss = F.cross_entropy(judge(flat[rows] + 0.15 * torch.randn(128, 64)), labels[rows])
        judge_optimizer.zero_grad()
        judge_loss.backward()
        judge_optimizer.step()
    running = 0.0
    for step in range(CFG["steps"]):
        rows = torch.randint(len(images), (CFG["batch"],))
        clean, noise = images[rows], torch.randn(CFG["batch"], *images.shape[1:])
        t = torch.sigmoid(torch.randn(CFG["batch"]))
        prompt = labels[rows].masked_fill(torch.rand(CFG["batch"]) < CFG["promptDropout"], EMPTY)
        noisy = (1 - t)[:, None, None] * clean + t[:, None, None] * noise
        loss = F.mse_loss(model(noisy, t, PROMPTS[prompt]), noise - clean)
        optimizer.zero_grad()
        loss.backward()
        nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        optimizer.step()
        schedule.step()
        running = 0.98 * running + 0.02 * loss.item()
        with torch.no_grad():
            for slow, fast in zip(average.parameters(), model.parameters()):
                slow.lerp_(fast, 1 - CFG["averaging"])
        if step % 2000 == 1999:
            wanted = torch.arange(10).repeat(30)
            right = (judge(sample(average, wanted, 24, 2.5)).argmax(1) == wanted).float().mean().item()
            print(step + 1, round(running, 4), "recognised", round(right, 3), flush=True)
    write_asset("mini-sd3.json", {
        "words": WORDS, "letters": LETTERS, "side": SIDE, "patch": CFG["patch"], "width": CFG["width"],
        "heads": CFG["heads"], "layers": CFG["layers"], "recognised": right,
        "parameters": sum(p.numel() for p in model.parameters()),
        "weights": {name: quantise(p.detach().numpy(), 8) for name, p in average.named_parameters()},
    })


if __name__ == "__main__":
    main()
