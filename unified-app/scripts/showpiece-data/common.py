import base64
import json
from pathlib import Path

import numpy as np
import yaml

ROOT = Path(__file__).resolve().parents[2]
CONFIG = yaml.safe_load((Path(__file__).parent / "config.yaml").read_text())


def quantise(array, bits):
    kind = {8: np.int8, 16: np.int16}[bits]
    peak = float(np.abs(array).max())
    limit = np.iinfo(kind).max
    data = np.round(np.asarray(array) / peak * limit).astype(kind)
    encoded = base64.b64encode(data.astype(data.dtype.newbyteorder("<")).tobytes()).decode()
    return {"shape": list(array.shape), "scale": peak / limit, "bits": bits, "data": encoded}


def write_asset(name, payload):
    path = ROOT / CONFIG["output"] / name
    path.write_text(json.dumps(payload, separators=(",", ":")) + "\n")
    print(f"{path.name}: {path.stat().st_size / 1024:.0f} KB")
