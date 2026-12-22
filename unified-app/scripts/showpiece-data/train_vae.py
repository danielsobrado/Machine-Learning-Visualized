"""Train the VAE with a two-number latent space shown in the VAE for Diffusion lesson."""
import torch
from sklearn.datasets import load_digits
from torch import nn
from torch.nn import functional as F

from common import CONFIG, quantise, write_asset

CFG = CONFIG["vae"]


def main():
    torch.manual_seed(CFG["seed"])
    digits = load_digits()
    images = torch.tensor(digits.data / 16, dtype=torch.float32)
    hidden, pixels = CFG["hidden"], images.shape[1]
    encoder = nn.Sequential(nn.Linear(pixels, hidden), nn.Tanh(), nn.Linear(hidden, hidden), nn.Tanh(), nn.Linear(hidden, 4))
    decoder = nn.Sequential(nn.Linear(2, hidden), nn.Tanh(), nn.Linear(hidden, hidden), nn.Tanh(), nn.Linear(hidden, pixels))
    optimizer = torch.optim.Adam([*encoder.parameters(), *decoder.parameters()], CFG["rate"])
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, CFG["steps"])
    for step in range(CFG["steps"]):
        batch = images[torch.randint(len(images), (CFG["batch"],))]
        mean, log_variance = encoder(batch).chunk(2, 1)
        latent = mean + torch.randn_like(mean) * (log_variance / 2).exp()
        rebuilt = F.binary_cross_entropy_with_logits(decoder(latent), batch, reduction="sum") / len(batch)
        divergence = -0.5 * (1 + log_variance - mean**2 - log_variance.exp()).sum(1).mean()
        optimizer.zero_grad()
        (rebuilt + CFG["klWeight"] * divergence).backward()
        optimizer.step()
        schedule.step()
    print("vae", rebuilt.item(), divergence.item(), flush=True)
    with torch.no_grad():
        mean, log_variance = encoder(images).chunk(2, 1)
    write_asset("vae.json", {
        "labels": digits.target.tolist(),
        "means": quantise(mean.numpy(), 16),
        "deviations": quantise((log_variance / 2).exp().numpy(), 16),
        "decoder": [
            {"weight": quantise(layer.weight.detach().numpy(), 16), "bias": quantise(layer.bias.detach().numpy(), 16)}
            for layer in decoder if isinstance(layer, nn.Linear)
        ],
    })


if __name__ == "__main__":
    main()
