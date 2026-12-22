import { LabelField } from '../domain/fields';
import { PerspectiveFit } from './imageSampling';

/** A box found by the detector, in photo pixels: x0, y0, x1, y1. */
export interface Detection {
  box: number[];
  confidence: number;
}

const MIN_FIELDS = 5;
const MAX_FIT_ERROR = 0.03;
const EDGE_TOLERANCE = 0.01;
const MAX_ITERATIONS = 40;
const INITIAL_DAMPING = 1e-3;
const MIN_DAMPING = 1e-9;
const DERIVATIVE_STEP = 1e-5;
const ROBUST_SCALE = 0.01;
const ROBUST_CAP = 0.02;
const SINGULAR = 1e-14;
const CORNERS: [number, number][] = [[0, 1], [2, 1], [2, 3], [0, 3]];

/** Weighted normal equations: A = Jᵀ·W·J, g = Jᵀ·W·r. */
function normalEquations(j: number[][], r: number[], w: number[]): [number[][], number[]] {
  const a = Array.from({ length: 8 }, () => new Array<number>(8).fill(0));
  const g = new Array<number>(8).fill(0);
  j.forEach((row, i) => {
    for (let p = 0; p < 8; p++) {
      g[p] += row[p] * r[i] * w[i];
      for (let q = 0; q < 8; q++) a[p][q] += row[p] * row[q] * w[i];
    }
  });
  return [a, g];
}

/** Gauss–Jordan with partial pivoting. Null if the matrix is singular. */
export function solve(matrix: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = matrix.map((row, i) => [...row.slice(0, n), b[i]]);
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(m[j][i]) > Math.abs(m[pivot][i])) pivot = j;
    [m[i], m[pivot]] = [m[pivot], m[i]];
    if (Math.abs(m[i][i]) < SINGULAR) return null;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const f = m[j][i] / m[i][i];
      for (let k = i; k <= n; k++) m[j][k] -= f * m[i][k];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

function projectBox(z: number[], p: number[]): number[] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [a, b] of CORNERS) {
    const x = z[a];
    const y = z[b];
    const d = p[6] * x + p[7] * y + 1;
    const px = (p[0] * x + p[1] * y + p[2]) / d;
    const py = (p[3] * x + p[4] * y + p[5]) / d;
    x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py);
  }
  return [x0, y0, x1, y1];
}

const cost = (r: number[]) => r.reduce((s, v) => s + Math.min(Math.abs(v), ROBUST_CAP) * Math.abs(v), 0);
const meanAbs = (r: number[]) => r.reduce((s, v) => s + Math.abs(v), 0) / r.length;

/** Detected boxes normalized by [scale], with a weight of 0 for edges cut by the photo border. */
class FitProblem {
  readonly boxes: number[][];
  private readonly weights: number[][];

  constructor(
    readonly keys: string[], private readonly zones: Record<string, number[]>,
    detections: Record<string, Detection>, readonly scale: number, imageWidth: number, imageHeight: number,
  ) {
    this.boxes = keys.map(k => detections[k].box.map(v => v / scale));
    const limits = [0, 0, imageWidth / scale, imageHeight / scale];
    this.weights = this.boxes.map(b => b.map((v, i) => (Math.abs(v - limits[i]) < EDGE_TOLERANCE ? 0 : 1)));
  }

  residuals(p: number[]): number[] {
    const out = new Array<number>(this.keys.length * 4);
    this.keys.forEach((k, i) => {
      const projected = projectBox(this.zones[k], p);
      for (let j = 0; j < 4; j++) out[i * 4 + j] = (projected[j] - this.boxes[i][j]) * this.weights[i][j];
    });
    return out;
  }
}

/**
 * Finds the perspective with which the known field positions ([zones], 0 to 1 on the label) match
 * the boxes found by the detector. Least squares start + Levenberg–Marquardt with a robust cost.
 */
export class PerspectiveFitter {
  constructor(private readonly zones: Record<string, number[]>) {}

  /** Null when fewer than 5 fields were detected or nothing fits: better ask for another photo. */
  fit(detections: Record<string, Detection>, imageWidth: number, imageHeight: number): PerspectiveFit | null {
    const keys = Object.keys(this.zones).filter(k => k in detections);
    if (keys.filter(k => k !== LabelField.LABEL).length < MIN_FIELDS) return null;
    const label = detections[LabelField.LABEL];
    const scale = label ? label.box[2] - label.box[0] : imageWidth / 2;
    const problem = new FitProblem(keys, this.zones, detections, scale, imageWidth, imageHeight);
    let best: PerspectiveFit | null = null;
    for (const start of this.initialGuesses(problem)) {
      if (!start) continue;
      const candidate = this.refine(problem, start);
      if (!best || candidate.error < best.error) best = candidate;
    }
    return best && best.error < MAX_FIT_ERROR ? best : null;
  }

  /** Two starting points from the box centers: without perspective (affine) and with it. */
  private initialGuesses(problem: FitProblem): (number[] | null)[] {
    const rows: number[][] = [];
    const targets: number[] = [];
    problem.keys.forEach((k, i) => {
      const z = this.zones[k];
      const b = problem.boxes[i];
      const x = (z[0] + z[2]) / 2;
      const y = (z[1] + z[3]) / 2;
      const tx = (b[0] + b[2]) / 2;
      const ty = (b[1] + b[3]) / 2;
      rows.push([x, y, 1, 0, 0, 0, -tx * x, -tx * y], [0, 0, 0, x, y, 1, -ty * x, -ty * y]);
      targets.push(tx, ty);
    });
    const ones = targets.map(() => 1);
    const [affineA, affineG] = normalEquations(rows, targets, ones);
    for (const i of [6, 7]) {
      affineA[i] = new Array<number>(8).fill(0);
      affineA[i][i] = 1;
      affineG[i] = 0;
    }
    const [fullA, fullG] = normalEquations(rows, targets, ones);
    return [solve(affineA, affineG), solve(fullA, fullG)];
  }

  private refine(problem: FitProblem, start: number[]): PerspectiveFit {
    let p = start;
    let r = problem.residuals(p);
    let lambda = INITIAL_DAMPING;
    for (let it = 0; it < MAX_ITERATIONS; it++) {
      const step = this.dampedStep(problem, p, r, lambda);
      if (!step) break;
      const candidate = p.map((v, i) => v + step[i]);
      const candidateResiduals = problem.residuals(candidate);
      if (cost(candidateResiduals) < cost(r)) {
        p = candidate;
        r = candidateResiduals;
        lambda = Math.max(lambda / 5, MIN_DAMPING);
      } else {
        lambda *= 5;
      }
    }
    return { params: p, scale: problem.scale, error: meanAbs(r) };
  }

  /** One Levenberg–Marquardt step with a numeric Jacobian. Null if the system is singular. */
  private dampedStep(problem: FitProblem, p: number[], r: number[], lambda: number): number[] | null {
    const columns = Array.from({ length: 8 }, (_, i) => {
      const q = [...p];
      q[i] += DERIVATIVE_STEP;
      const e = problem.residuals(q);
      return r.map((rv, j) => (e[j] - rv) / DERIVATIVE_STEP);
    });
    const jacobian = r.map((_, j) => columns.map(c => c[j]));
    const robustWeights = r.map(v => 1 / Math.max(1, Math.abs(v) / ROBUST_SCALE));
    const [a, g] = normalEquations(jacobian, r, robustWeights);
    for (let i = 0; i < 8; i++) a[i][i] += lambda * (a[i][i] + 1e-9);
    return solve(a, g.map(v => -v));
  }
}
