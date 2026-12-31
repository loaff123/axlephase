// Run with Node 24. Use --case ID to replay any input through cli.mjs.
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'

const seed = 0xa59e2026
const bands = [50, 100, 250, 500, 1000, null]
const count = bands.length * 60

function cohort() {
  let s = seed
  function draw(lo, hi) {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return lo + Math.floor(((s >>> 0) / 2 ** 32) * (hi - lo + 1))
  }
  const cases = Array.from({ length: count }, (_, id) => {
    const span = draw(6000, 60000)
    const step = bands[id % bands.length] ?? draw(1001, Math.floor(span / 2))
    const phase = draw(0, step * 1000 - 1)
    let offset = 0
    const axles = Array.from({ length: draw(1, 12) }, (_, i) => {
      if (i) offset += draw(800, 5500)
      return [offset, draw(20, 250)]
    })
    return { span, step, phase, axles }
  })
  // Boundary probes, deliberately excluded from the paired error statistics.
  const train = (f) => Array.from({ length: 24 }, (_, i) => f(i))
  return cases.concat([
    {
      span: 100000,
      step: 1,
      phase: 999,
      axles: train((i) => [Math.floor((i * 200000) / 23), 1000]),
    },
    { span: 100000, step: 100000, phase: 99999999, axles: train((i) => [i, 1000]) },
    {
      span: 31597,
      step: 15373,
      phase: 179,
      axles: train((i) => [3800 * i + i ** 3, i % 2 ? 1 : 1000 - i]),
    },
  ])
}

// R = span * left reaction. At the first axle where cumulative load * span
// reaches R, shear becomes nonpositive. The moment there is a maximum.
// Lengths in µm. R and both prefix sums are exact integers below 2^53
// (each <= 24 * 1000 * 10^8). Only the products for moment need BigInt.
function scan({ span, step, axles }, phase) {
  const L = span * 1000,
    H = step * 1000,
    D = axles.at(-1)[0] * 1000
  const scale = BigInt(L)
  let best = 0n,
    positions = 0
  for (let t = -D + ((D + phase) % H); t <= L; t += H) {
    positions++
    let R = 0,
      start = 0
    for (let j = 0; j < axles.length; j++) {
      const x = t + axles[j][0] * 1000
      if (x < 0) start = j + 1
      else if (x > L) break
      else R += axles[j][1] * (L - x)
    }
    if (!R) continue
    let shear = R,
      sum = 0
    for (let j = start; j < axles.length; j++) {
      const x = t + axles[j][0] * 1000,
        w = axles[j][1]
      if (shear <= w * L) {
        const value = BigInt(shear) * BigInt(x) + BigInt(sum) * scale
        if (value > best) best = value
        break
      }
      shear -= w * L
      sum += w * x
    }
  }
  return { best, positions }
}

function baseline(x) {
  const origins = [0, 1, 2, 3].map((q) => scan(x, q * 250 * x.step))
  const values = origins.map((o) => o.best)
  return {
    zero: values[0],
    four: values.reduce((a, b) => (a > b ? a : b)),
    fourWorst: values.reduce((a, b) => (a < b ? a : b)),
    positions: origins.reduce((n, o) => n + o.positions, 0),
  }
}

function rational(str) {
  assert.match(str, /^-?\d+\/[1-9]\d*$/)
  return str.split('/').map(BigInt)
}

// Independent influence-line sum at all on-span axle sections. Multiply
// each coordinate by the translation denominator to stay on an integer grid.
function checkWitness(x, result, kind) {
  const { axle, t, moment, phase } = result
  const [u, d] = rational(t),
    [m, b] = rational(moment)
  const L = BigInt(x.span * 1000) * d
  const xs = x.axles.map(([offset]) => u + BigInt(offset * 1000) * d)
  assert(Number.isInteger(axle) && axle >= 0 && axle < xs.length)
  assert(xs[axle] >= 0n && xs[axle] <= L)
  for (const z of xs) {
    if (z < 0n || z > L) continue
    let sum = 0n
    for (const [j, y] of xs.entries()) {
      if (y < 0n || y > L) continue
      sum += BigInt(x.axles[j][1]) * (y < z ? y * (L - z) : z * (L - y))
    }
    const diff = sum * b - m * L * d * 1000000n
    assert(z === xs[axle] ? diff === 0n : diff <= 0n, kind + ' section')
  }
  if (kind === 'peak') assert.equal(phase, null)
  else {
    assert(Number.isInteger(phase) && phase >= 0 && phase < x.step * 1000)
    if (kind === 'chosen') assert.equal(phase, x.phase)
    assert.equal((u - BigInt(phase) * d) % (BigInt(x.step * 1000) * d), 0n)
    assert.equal(scan(x, phase).best * b, m * BigInt(x.span * 1e9), kind + ' maximum')
  }
  return [m, b]
}

function compare(id, x, solve) {
  // Alternate execution order *within* each step band.
  const solveFirst = Math.floor(id / bands.length) % 2
  const start = performance.now()
  const first = solveFirst ? solve(x) : baseline(x)
  const mid = performance.now()
  const second = solveFirst ? baseline(x) : solve(x)
  const end = performance.now()
  const [r, a] = solveFirst ? [first, second] : [second, first]
  const [ms, baselineMs] = solveFirst ? [mid - start, end - mid] : [end - mid, mid - start]
  const [p, b] = checkWitness(x, r.peak, 'peak')
  const [w, c] = checkWitness(x, r.worst, 'worst')
  const [h, d] = checkWitness(x, r.chosen, 'chosen')
  const k = BigInt(x.span * 1e9) // L (µm) × 10^6 µm/m
  const gap = a.fourWorst * c - w * k
  assert(p > 0n && p * k >= a.four * b && gap >= 0n)
  assert(p * d >= h * b && h * c >= w * d)
  const ratio = (num, den) => Number(num) / Number(den)
  const pct = (v) => 100 * ratio(p * k - v * b, p * k)
  return {
    id,
    span: x.span,
    step: x.step,
    n: x.axles.length,
    phase: x.phase,
    worstPhase: r.worst.phase,
    positions: a.positions,
    peak: ratio(p, b),
    zero: ratio(a.zero, k),
    four: ratio(a.four, k),
    fourWorst: ratio(a.fourWorst, k),
    worst: ratio(w, c),
    chosen: ratio(h, d),
    zeroPct: pct(a.zero),
    fourPct: pct(a.four),
    worstPct: 100 * ratio(p * c - w * b, p * c),
    gapPP: 100 * ratio(gap * b, p * k * c),
    ms,
    baselineMs,
  }
}

function stats(rows, key) {
  const a = rows.map((r) => r[key]).sort((x, y) => x - y),
    n = a.length
  return {
    median: (a[Math.floor(n / 2)] + a[Math.floor((n - 1) / 2)]) / 2,
    p95: a[Math.ceil(0.95 * n) - 1],
    max: a.at(-1),
  }
}

async function main() {
  const inputs = cohort(),
    args = process.argv.slice(2)
  if (args.length) {
    if (
      args.length !== 2 ||
      args[0] !== '--case' ||
      !/^(0|[1-9]\d*)$/.test(args[1]) ||
      !inputs[args[1]]
    )
      throw Error('Expected --case 0..' + (inputs.length - 1))
    return inputs[args[1]]
  }
  const { solve } = await import('./core.mjs')
  for (const x of inputs.slice(0, 12)) {
    baseline(structuredClone(x))
    solve(structuredClone(x))
  }
  const all = inputs.map((x, id) => {
    try {
      const copy = structuredClone(x)
      const row = compare(id, copy, solve)
      assert.deepEqual(copy, x)
      return row
    } catch (error) {
      throw Error('Failed --case ' + id, { cause: error })
    }
  })
  const rows = all.slice(0, count),
    stress = all.slice(count)
  const metrics = ['zeroPct', 'fourPct', 'worstPct', 'gapPP']
  const comparisons = Object.fromEntries(metrics.map((k) => [k, stats(rows, k)]))
  comparisons.positiveGap = rows.filter((r) => r.gapPP > 0).length
  comparisons.positions = rows.reduce((n, r) => n + r.positions, 0)
  const examples = Object.fromEntries(
    metrics.map((k) => {
      const { id } = rows.find((r) => r[k] === comparisons[k].max)
      return [k, { id, input: inputs[id] }]
    }),
  )
  const timings = {
    ms: stats(rows, 'ms'),
    baselineMs: stats(rows, 'baselineMs'),
    stressMs: stats(stress, 'ms'),
    stressBaselineMs: stats(stress, 'baselineMs'),
  }
  const peakKiB = process.resourceUsage().maxRSS
  const passed = timings.stressMs.max < 3000 && peakKiB < 384 * 1024
  if (!passed) process.exitCode = 1
  return { summary: { passed, timings, peakKiB, comparisons }, seed, rows, stress, examples }
}

console.log(JSON.stringify(await main()))
