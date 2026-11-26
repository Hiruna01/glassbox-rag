import type { Chunk, ClusterLabel, MapPoint } from "./store";
import { tokenize } from "./retrieval";

/**
 * Light cluster labels for the embedding map: k-means over the projected 2D
 * points, each cluster labelled with its most distinctive term. Pure and
 * deterministic (seeded by point order), so labels are stable per projection.
 */
export function labelClusters(
  points: MapPoint[],
  chunks: Chunk[],
): ClusterLabel[] {
  const n = points.length;
  if (n < 8) return []; // too few points for labels to mean anything

  const k = Math.min(4, Math.max(2, Math.round(n / 8)));
  const assignment = kMeans(points, k);

  const byId = new Map(chunks.map((c) => [c.id, c]));
  const labels: ClusterLabel[] = [];

  for (let cluster = 0; cluster < k; cluster++) {
    const members = points.filter((_, i) => assignment[i] === cluster);
    if (members.length < 2) continue;

    // Term frequency inside the cluster vs. across the whole document.
    const inside = new Map<string, number>();
    const outside = new Map<string, number>();
    points.forEach((point, i) => {
      const chunk = byId.get(point.chunkId);
      if (!chunk) return;
      const target = assignment[i] === cluster ? inside : outside;
      for (const term of tokenize(chunk.text)) {
        target.set(term, (target.get(term) ?? 0) + 1);
      }
    });

    let best: string | null = null;
    let bestScore = 0;
    for (const [term, count] of inside) {
      if (count < 2) continue;
      const score = count / (1 + (outside.get(term) ?? 0));
      if (score > bestScore) {
        bestScore = score;
        best = term;
      }
    }
    if (!best) continue;

    labels.push({
      label: best,
      x: members.reduce((s, p) => s + p.x, 0) / members.length,
      y: members.reduce((s, p) => s + p.y, 0) / members.length,
    });
  }
  return labels;
}

/** Plain k-means on 2D points; centroids seeded evenly through the list. */
function kMeans(points: MapPoint[], k: number, iterations = 12): number[] {
  const centroids: [number, number][] = Array.from({ length: k }, (_, i) => {
    const p = points[Math.floor((i * points.length) / k)];
    return [p.x, p.y];
  });
  let assignment = new Array<number>(points.length).fill(0);

  for (let iter = 0; iter < iterations; iter++) {
    assignment = points.map((p) => {
      let best = 0;
      let bestDist = Infinity;
      centroids.forEach((c, i) => {
        const d = (p.x - c[0]) ** 2 + (p.y - c[1]) ** 2;
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      });
      return best;
    });

    for (let i = 0; i < k; i++) {
      const members = points.filter((_, j) => assignment[j] === i);
      if (members.length === 0) continue;
      centroids[i] = [
        members.reduce((s, p) => s + p.x, 0) / members.length,
        members.reduce((s, p) => s + p.y, 0) / members.length,
      ];
    }
  }
  return assignment;
}
