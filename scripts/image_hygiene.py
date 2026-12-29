#!/usr/bin/env python3
"""Higiene de imagens para o Google Merchant.

O Google reprova itens cuja imagem tem sobreposição promocional (faixas com texto, selos,
bordas). Este script analisa as imagens dos itens reprovados sem depender de modelo pago:
encontra faixas de texto ou de cor sólida no topo e na base (separadas do produto por espaço
em branco), escolhe entre usar uma imagem limpa do próprio produto ou recortar a faixa, e
grava um relatório com os recortes prontos para subir ao R2.

Requer Pillow e numpy (só para esta ferramenta; o site não depende delas).
"""
import argparse
import collections
import concurrent.futures
import csv
import io
import json
import os
import random
import re
import sys
import urllib.request

import numpy as np
from PIL import Image, ImageDraw

ANALYZE_WIDTH = 320
MIN_BLOCK = 0.06          # altura mínima do bloco principal (fração da imagem)
MAX_BAND = 0.3            # altura máxima de uma faixa de sobreposição
GAP_FRACTION = 0.012      # espaço em branco que separa blocos (fração da altura)
TEXT_RUNS = 4             # mínimo de trechos de tinta por linha para parecer texto
TEXT_LINES = 5            # mínimo de linhas com texto para considerar que há texto
EDGE_INK = 0.03           # tinta forte aceitável em cada borda da imagem
TONE_MIN = 0.15           # semelhança mínima de cor entre a capa e a candidata escolhida
MIN_KEEP = 0.5            # o recorte precisa manter pelo menos metade da altura
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) MellimaxImageHygiene/1.0"}
RESIZED = re.compile(r"_\d+x\d+(?:[a-z]+)?\.(?:jpe?g|webp)$|_\.webp$")


def candidates(product, entry):
    urls = []
    for url in [*(product.get("images") or []), *(entry.get("images") or [])]:
        url = str(url or "")
        if url.startswith("http") and url not in urls:
            urls.append(url)
    return urls


def download(url):
    small = RESIZED.sub("", url)
    fetch = small if "aliexpress-media.com" in small else url
    if fetch == small and "aliexpress-media.com" in small:
        fetch = f"{small}_960x960.jpg_.webp"
    request = urllib.request.Request(fetch, headers=UA)
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def ink_of(arr):
    lo = arr.min(2)
    hi = arr.max(2)
    return (lo < 233) | ((hi - lo) > 26)


def frame(arr):
    """Fundo estimado pela borda e máscaras de tinta relativas a esse fundo."""
    border = np.concatenate([arr[:2].reshape(-1, 3), arr[-2:].reshape(-1, 3), arr[:, :2].reshape(-1, 3), arr[:, -2:].reshape(-1, 3)])
    bg = np.median(border, axis=0)
    neutral = bool(bg.max() - bg.min() <= 18 and bg.min() >= 186)
    ink = np.abs(arr - bg).max(2) > 26
    strong = ((arr.max(2) - arr.min(2)) > 60) | (arr.max(2) < 70)
    edges = [float(strong[:2].any(0).mean()), float(strong[-2:].any(0).mean()), float(strong[:, :2].any(1).mean()), float(strong[:, -2:].any(1).mean())]
    return neutral, ink, strong, edges


def blocks_of(active):
    """Devolve os blocos de linhas ativas separados por espaços em branco."""
    height = len(active)
    gap = max(4, round(GAP_FRACTION * height))
    blocks = []
    start = None
    blank = 0
    for index, value in enumerate(active):
        if value:
            if start is None:
                start = index
            blank = 0
        elif start is not None:
            blank += 1
            if blank >= gap:
                blocks.append((start, index - blank + 1))
                start = None
                blank = 0
    if start is not None:
        blocks.append((start, height))
    return blocks


def tone(image):
    """Histograma de cor do produto (fora do fundo), normalizado, para comparar variações."""
    small = np.asarray(image.resize((96, 96), Image.BILINEAR)).astype(np.int16)
    _, ink, _, _ = frame(small)
    pixels = small[ink]
    if not len(pixels):
        return np.zeros(512)
    hist, _ = np.histogramdd(pixels // 32, bins=(8, 8, 8), range=((0, 8), (0, 8), (0, 8)))
    flat = hist.reshape(-1)
    return flat / (np.linalg.norm(flat) or 1)


def tone_similarity(left, right):
    return float(min(1.0, max(0.0, float(np.dot(left, right)))))


def analyze(image):
    width, height = image.size
    scaled = image.resize((ANALYZE_WIDTH, max(8, round(height * ANALYZE_WIDTH / width))), Image.BILINEAR)
    arr = np.asarray(scaled).astype(np.int16)
    total_h = arr.shape[0]
    verdict = {"width": width, "height": height, "clean": False, "croppable": False, "top": 0.0, "bottom": 1.0, "reason": ""}
    neutral, mask, strong, edges = frame(arr)
    if not neutral:
        verdict["reason"] = "fundo escuro ou colorido"
        return verdict
    ink = mask.mean(1)
    runs = (np.diff(np.pad(mask.astype(np.int8), ((0, 0), (1, 1))), axis=1) == 1).sum(1)
    solid = (strong.mean(1) > 0.5) & (ink > 0.85)
    text = lambda lo, hi: int(((runs[lo:hi] >= TEXT_RUNS) & (ink[lo:hi] >= 0.01) & (ink[lo:hi] <= 0.25)).sum())
    white = ink < 0.004
    verdict.update({"text_rows": text(0, total_h), "solid_rows": int(solid.sum()), "edge": round(max(edges), 3), "area": round(float(ink.mean()), 3)})

    def edge_band(lines):
        index = 0
        while index < len(lines) and lines[index]:
            index += 1
        if index == 0 or index > MAX_BAND * total_h:
            return 0
        after = white[index : index + max(4, round(0.03 * total_h))]
        if not len(after) or after.mean() < 0.6:
            return 0
        return index + int(after.sum())

    top_band = edge_band(solid)
    bottom_band = edge_band(solid[::-1])
    if top_band or bottom_band:
        top_index, bottom_index = top_band, total_h - bottom_band
        if (bottom_index - top_index) / total_h < MIN_KEEP:
            verdict["reason"] = "faixa colada ou grande demais"
            return verdict
        inner = arr[top_index:bottom_index]
        if solid[top_index:bottom_index].any() or text(top_index, bottom_index) >= TEXT_LINES:
            verdict["reason"] = "texto ou faixa interna"
            return verdict
        if max(frame(inner)[3]) >= EDGE_INK:
            verdict["reason"] = "selo na lateral"
            return verdict
        verdict.update({"croppable": True, "top": round(top_index / total_h, 4), "bottom": round(bottom_index / total_h, 4), "reason": "faixa de cor no " + ("topo" if top_band else "") + (" e " if top_band and bottom_band else "") + ("na base" if bottom_band else "")})
        return verdict

    active = ink >= 0.004
    blocks = blocks_of(active)
    if len(blocks) > 1:
        text_block = lambda b: (b[1] - b[0]) <= MAX_BAND * total_h and runs[b[0] : b[1]].mean() >= TEXT_RUNS and ink[b[0] : b[1]].mean() <= 0.35
        top_text = text_block(blocks[0])
        bottom_text = len(blocks) > 2 and text_block(blocks[-1])
        if top_text or bottom_text:
            top_index = blocks[1][0] if top_text else 0
            bottom_index = blocks[-2][1] if bottom_text else total_h
            inner = [b for b in blocks if b[1] > top_index and b[0] < bottom_index]
            if len(inner) != 1 or text(top_index, bottom_index) >= TEXT_LINES or (bottom_index - top_index) / total_h < MIN_KEEP:
                verdict["reason"] = "texto interno ou colado"
                return verdict
            if max(frame(arr[top_index:bottom_index])[3]) >= EDGE_INK:
                verdict["reason"] = "selo na lateral"
                return verdict
            verdict.update({"croppable": True, "top": round(top_index / total_h, 4), "bottom": round(bottom_index / total_h, 4), "reason": "texto no " + ("topo" if top_text else "") + (" e " if top_text and bottom_text else "") + ("na base" if bottom_text else "")})
            return verdict
        verdict["reason"] = "texto interno"
        return verdict
    if solid.any() or verdict["text_rows"] >= TEXT_LINES or max(edges) >= EDGE_INK:
        verdict["reason"] = "texto ou selo no produto"
        return verdict
    verdict.update({"clean": True, "reason": "sem faixa nem texto"})
    return verdict


def crop(image, plan):
    _, height = image.size
    pad = round(height * 0.008)
    top = max(0, round(plan["top"] * height) - pad)
    bottom = min(height, round(plan["bottom"] * height) + pad)
    cut = image.crop((0, top, image.size[0], bottom))
    cols = frame(np.asarray(cut.convert("RGB")).astype(np.int16))[1].mean(0)
    left = 0
    right = cut.size[0]
    while left < cut.size[0] * 0.03 and cols[left] > 0.5:
        left += 1
    while right > cut.size[0] * 0.97 and cols[right - 1] > 0.5:
        right -= 1
    return cut.crop((left, 0, right, cut.size[1])), (top, bottom, left, right)


def to_jpeg(image, max_side=960, quality=88):
    if max(image.size) > max_side:
        scale = max_side / max(image.size)
        image = image.resize((round(image.size[0] * scale), round(image.size[1] * scale)), Image.LANCZOS)
    out = io.BytesIO()
    image.convert("RGB").save(out, "JPEG", quality=quality, optimize=True, progressive=True)
    return out.getvalue()


def load_details(details_dir, count=64):
    data = {}
    for index in range(count):
        with open(os.path.join(details_dir, f"shard-{index:02d}.json"), encoding="utf-8") as handle:
            data.update(json.load(handle))
    return data


def flagged_skus(path):
    with open(path, encoding="utf-8-sig", newline="") as handle:
        return sorted({row["ID do item"] for row in csv.DictReader(handle) if row.get("Título do problema") == "Sobreposição promocional na imagem"})


def process(sku, product, entry, crops_dir):
    """Baixa os candidatos de um produto, decide e grava o recorte (se houver) sem guardar imagens em memória."""
    decision = {"sku": sku, "slug": product["slug"], "title": product["title"], "candidates": 0, "images": []}
    clean, croppable, cover = [], [], None
    for url in candidates(product, entry):
        decision["candidates"] += 1
        try:
            image = Image.open(io.BytesIO(download(url))).convert("RGB")
            plan = analyze(image)
        except Exception as error:  # noqa: BLE001 - rede/formato de imagem
            decision["images"].append({"url": url, "clean": False, "croppable": False, "reason": f"erro: {str(error)[:60]}"})
            continue
        decision["images"].append({"url": url, "clean": plan["clean"], "croppable": plan["croppable"], "reason": plan["reason"]})
        color = tone(image)
        if cover is None:
            cover = color
        elif url == candidates(product, entry)[0]:
            cover = color
        if plan["clean"]:
            clean.append((url, plan.get("area", 0), color))
        if plan["croppable"] and plan["top"] < 1 and plan["bottom"] > plan["top"]:
            cut, _ = crop(image, plan)
            if max(frame(np.asarray(cut).astype(np.int16))[3]) < EDGE_INK:
                croppable.append((url, plan, cut))
        image.close()
    if clean:
        best = max(clean, key=lambda item: (round(tone_similarity(cover, item[2]), 2), item[1]))
        similarity = tone_similarity(cover, best[2])
        if similarity >= TONE_MIN:
            decision.update({"action": "pick", "image": best[0], "tone": round(similarity, 3), "reason": "imagem limpa do próprio produto"})
        else:
            decision.update({"action": "skip", "reason": "candidata limpa de outra cor"})
            return decision
    elif croppable:
        url, plan, cut = max(croppable, key=lambda item: item[1]["bottom"] - item[1]["top"])
        name = re.sub(r"[^a-z0-9]+", "-", sku.lower()).strip("-")[:80]
        if crops_dir:
            os.makedirs(crops_dir, exist_ok=True)
            with open(os.path.join(crops_dir, f"{name}.jpg"), "wb") as handle:
                handle.write(to_jpeg(cut))
        decision.update({"action": "crop", "image": url, "file": f"{name}.jpg", "crop": {"top": plan["top"], "bottom": plan["bottom"]}, "reason": plan["reason"]})
    else:
        reasons = [item["reason"] for item in decision["images"] if item["reason"] and not item["reason"].startswith("erro")]
        decision.update({"action": "skip", "reason": reasons[0] if reasons else "sem imagem"})
    return decision


MEDIA = "https://mellimax.shop/media/products/"


def build_overrides(decisions, catalog, details):
    """Traduz as decisões em `db/image_overrides.json`: capa nova, galeria do produto e imagens que vão ao feed."""
    out = {}
    for decision in decisions:
        if decision["action"] not in ("pick", "crop"):
            continue
        product = catalog.get(decision["sku"]) or {}
        cover = (product.get("images") or [""])[0]
        gallery = [cover] + [url for url in (details.get(decision["slug"], {}).get("images") or []) if url != cover]
        clean = [item["url"] for item in decision["images"] if item.get("clean")]
        if decision["action"] == "pick":
            chosen = decision["image"]
            out[decision["sku"]] = {"action": "pick", "reason": decision.get("reason", ""), "images": [chosen] + [url for url in gallery if url != chosen], "feedImages": [chosen] + [url for url in clean if url != chosen]}
        else:
            media = MEDIA + decision["file"]
            out[decision["sku"]] = {"action": "crop", "reason": decision.get("reason", ""), "images": [media] + gallery, "feedImages": [media]}
    return out


def sheet(rows, cache, file, cell=260, columns=("before", "after", "alt")):
    grid = Image.new("RGB", (cell * len(columns), (cell + 16) * len(rows)), "white")
    draw = ImageDraw.Draw(grid)
    for index, row in enumerate(rows):
        y = index * (cell + 16)
        images = [row.get(name) for name in columns]
        for column, image in enumerate(images):
            if image is None:
                continue
            copy = image.copy()
            copy.thumbnail((cell - 6, cell - 6))
            grid.paste(copy, (column * cell + 3, y + 16))
        draw.text((4, y + 2), f"{row['sku'][-8:]} {row['action']} {row.get('note', '')}"[:90], fill="black")
    grid.save(file)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--issues", help="CSV de problemas do Merchant Center (product_issues_*.csv)")
    parser.add_argument("--catalog", default="public/data/catalog.json")
    parser.add_argument("--details", default="public/data/details")
    parser.add_argument("--out", default="audit_out/image_hygiene")
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--sample", type=int, default=0, help="amostra aleatória com esta semente")
    parser.add_argument("--crops", default="", help="diretório para gravar os recortes em JPEG")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--overrides", default="", help="grava db/image_overrides.json a partir das decisões")
    parser.add_argument("--decisions", default="", help="pula a análise e usa um decisions.json já pronto")
    args = parser.parse_args()
    if not args.issues and not args.decisions:
        parser.error("--issues é obrigatório")
    with open(args.catalog, encoding="utf-8") as handle:
        catalog = {item["sku"]: item for item in json.load(handle)}
    details = load_details(args.details)
    if args.decisions:
        with open(args.decisions, encoding="utf-8") as handle:
            decisions = json.load(handle)
        overrides = build_overrides(decisions, catalog, details)
        with open(args.overrides, "w", encoding="utf-8") as handle:
            json.dump(overrides, handle, ensure_ascii=False, indent=1)
            handle.write("\n")
        print(json.dumps({"overrides": len(overrides), "pick": sum(1 for item in overrides.values() if item["action"] == "pick"), "crop": sum(1 for item in overrides.values() if item["action"] == "crop")}))
        return
    skus = [sku for sku in flagged_skus(args.issues) if sku in catalog]
    if args.sample:
        random.Random(args.sample).shuffle(skus)
    if args.limit:
        skus = skus[: args.limit]
    decisions = []
    with concurrent.futures.ThreadPoolExecutor(args.workers) as pool:
        futures = [pool.submit(process, sku, catalog[sku], details.get(catalog[sku]["slug"], {}), args.crops) for sku in skus]
        for future in concurrent.futures.as_completed(futures):
            decisions.append(future.result())
            if len(decisions) % 50 == 0:
                print(f"{len(decisions)}/{len(skus)}", file=sys.stderr, flush=True)
    decisions.sort(key=lambda item: item["sku"])
    os.makedirs(args.out, exist_ok=True)
    summary = collections.Counter(item["action"] for item in decisions)
    reasons = collections.Counter(item.get("reason", "") for item in decisions if item["action"] == "skip")
    with open(os.path.join(args.out, "decisions.json"), "w", encoding="utf-8") as handle:
        json.dump(decisions, handle, ensure_ascii=False, indent=1)
    report = {"flagged": len(skus), "actions": dict(summary), "skip_reasons": dict(reasons.most_common(12))}
    with open(os.path.join(args.out, "report.json"), "w", encoding="utf-8") as handle:
        json.dump(report, handle, ensure_ascii=False, indent=2)
    random.Random(7).shuffle(decisions)
    rows = []
    for decision in decisions[:14]:
        row = {"sku": decision["sku"], "action": decision["action"], "note": decision.get("reason", "")}
        try:
            row["before"] = Image.open(io.BytesIO(download(decision["images"][0]["url"]))).convert("RGB") if decision["images"] else None
            if decision["action"] == "pick":
                row["after"] = Image.open(io.BytesIO(download(decision["image"]))).convert("RGB")
            elif decision["action"] == "crop" and decision.get("file") and os.path.exists(os.path.join(args.crops, decision["file"])):
                row["after"] = Image.open(os.path.join(args.crops, decision["file"])).convert("RGB")
        except Exception:  # noqa: BLE001 - QA
            pass
        rows.append(row)
    sheet(rows, {}, os.path.join(args.out, "amostra.jpg"))
    print(json.dumps(report, ensure_ascii=False))


if __name__ == "__main__":
    main()
