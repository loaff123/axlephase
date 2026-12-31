// Coordinates are micrometres internally. Loads are positive integer kN.
function check(ok, msg) {
  if (!ok) throw new RangeError(msg)
}
function integer(v, min, max, msg) {
  check(Number.isSafeInteger(v) && min <= v && v <= max, msg)
}
export function validate(x) {
  check(
    x &&
      Object.keys(x).length === 4 &&
      ['span', 'step', 'phase', 'axles'].every((k) => Object.hasOwn(x, k)),
    'span, step, phase, axles',
  )
  integer(x.span, 1, 100000, 'span (1–100000 mm)')
  integer(x.step, 1, x.span, 'step (1 mm to span)')
  integer(x.phase, 0, 1000 * x.step - 1, 'phase (0 ≤ µm < step × 1000)')
  check(Array.isArray(x.axles) && x.axles.length >= 1 && x.axles.length <= 24, 'axles (1–24)')
  let prev = -1
  for (const [i, row] of x.axles.entries()) {
    const msg = 'axle ' + (i + 1)
    check(Array.isArray(row) && row.length === 2, msg)
    integer(row[0], prev + 1, i === 0 ? 0 : 200000, msg + ' · offset')
    integer(row[1], 1, 1000, msg + ' · force')
    prev = row[0]
  }
}
export function decode(bytes) {
  check(bytes.byteLength <= 65536, '64 KiB')
  const text = new TextDecoder('utf8', { fatal: true }).decode(bytes)
  const x = JSON.parse(text)
  validate(x)
  const bare = text.replace(/"(?:[^"\\]|\\.)*"/g, '')
  check(bare.split(':').length === 5 && !/[.eE]/.test(bare), 'unique keys and integer literals')
  return x
}
function abs(n) {
  return n < 0n ? -n : n
}
function fraction(n, d) {
  let a = abs(n),
    b = d
  while (b) [a, b] = [b, a % b]
  return n / a + '/' + d / a
}
export function numeric(s) {
  const [n, d] = s.split('/')
  return Number(n) / Number(d)
}
function floor(n, d) {
  return n / d - (n % d < 0n ? 1n : 0n)
}
function ceil(n, d) {
  return -floor(-n, d)
}
function mod(n, d) {
  return ((n % d) + d) % d
}
function clamp(v, l, h) {
  return v < l ? l : v > h ? h : v
}
function sqrt(n) {
  let a = BigInt(Math.floor(Math.sqrt(Number(n))))
  while (a * a > n) a--
  while ((a + 1n) * (a + 1n) <= n) a++
  return a
}
// For fixed translation the moment diagram is piecewise linear. A maximum
// is attained under an active axle. Between support crossings each of these
// moments has numerator -a*t² + b*t + c and common denominator L*1e6.
function prepare(x) {
  validate(x)
  const L = BigInt(x.span) * 1000n,
    H = BigInt(x.step) * 1000n,
    D = L * 1000000n
  const loads = x.axles.map(([d, p], i) => ({ d: BigInt(d) * 1000n, p: BigInt(p), i }))
  const ends = [...new Set(loads.flatMap(({ d }) => [-d, L - d]))].sort((a, b) => Number(a - b))
  const parts = []
  for (let k = 1; k < ends.length; k++) {
    const l = ends[k - 1],
      h = ends[k]
    const active = loads.filter(({ d }) => l + d >= 0n && h + d <= L)
    for (const { d: y, i } of active) {
      let a = 0n,
        b = 0n,
        c = 0n
      for (const { d, p } of active) {
        a += p
        b += p * (L - y - d)
        c += p * (d < y ? d * (L - y) : y * (L - d))
      }
      parts.push({ a, b, c, l, h, i })
    }
  }
  return { parts, H, D }
}
function best(ctx, phase = null) {
  const { parts, H, D } = ctx
  let pick = null
  for (const { a, b, c, l, h, i } of parts) {
    let u, v
    if (phase === null) {
      v = 2n * a
      u = clamp(b, l * v, h * v)
    } else {
      const z = BigInt(phase)
      const low = ceil(l - z, H),
        high = floor(h - z, H)
      if (low > high) continue
      const idx = floor(b - 2n * a * z + a * H, 2n * a * H)
      u = z + H * clamp(idx, low, high)
      v = 1n
    }
    const num = (b * v - a * u) * u + c * v * v,
      den = v * v
    if (!pick || num * pick.den > pick.num * den) pick = { num, den, u, v, i }
  }
  const { num, den, u, v, i } = pick
  return { num, den, record: { moment: fraction(num, den * D), t: fraction(u, v), axle: i, phase } }
}
// Union of integer phase intervals reaching score q. Complete the square,
// take exact integer roots, then wrap each interval modulo the sample step.
function intervals({ parts, H }, q) {
  if (q <= 0n) return [[0, Number(H) - 1]]
  const ranges = []
  for (const { a, b, c, l, h } of parts) {
    const delta = b * b + 4n * a * (c - q)
    if (delta < 0n) continue
    const r = sqrt(delta)
    let left = ceil(b - r, 2n * a),
      right = floor(b + r, 2n * a)
    if (left < l) left = l
    if (right > h) right = h
    if (left > right) continue
    if (right - left + 1n >= H) return [[0, Number(H) - 1]]
    const start = Number(mod(left, H)),
      end = Number(mod(right, H))
    if (start <= end) ranges.push([start, end])
    else ranges.push([0, end], [start, Number(H) - 1])
  }
  const merged = []
  for (const range of ranges.sort((a, b) => a[0] - b[0])) {
    const prev = merged.at(-1)
    if (!prev || prev[1] + 1 < range[0]) merged.push(range)
    else if (prev[1] < range[1]) prev[1] = range[1]
  }
  return merged
}
function gap(ctx, q) {
  const first = intervals(ctx, q)[0]
  if (!first || first[0] > 0) return 0
  return first[1] + 1 === Number(ctx.H) ? null : first[1] + 1
}
export function solve(x) {
  const ctx = prepare(x),
    peak = best(ctx),
    chosen = best(ctx, x.phase)
  let lo = 0n,
    hi = chosen.num + 1n
  while (hi - lo > 1n) {
    const q = (lo + hi) / 2n
    if (gap(ctx, q) === null) lo = q
    else hi = q
  }
  const worst = best(ctx, gap(ctx, hi))
  check(worst.num === lo, 'phase search')
  return { peak: peak.record, chosen: chosen.record, worst: worst.record }
}
export function sample(x, phase) {
  integer(phase, 0, x.step * 1000 - 1, 'phase')
  return best(prepare(x), phase).record
}
export function coverage(x, basisPoints) {
  integer(basisPoints, 0, 10000, 'threshold')
  const ctx = prepare(x),
    p = best(ctx)
  return intervals(ctx, ceil(p.num * BigInt(basisPoints), p.den * 10000n))
}
// Recheck force equilibrium directly in rational coordinates and replay
// optimality. Tied locations are permitted if they attain the same score.
export function verify(x, r) {
  const truth = solve(x)
  for (const key of ['peak', 'chosen', 'worst']) {
    const w = r?.[key]
    check(w && w.moment === truth[key].moment, key + ' score')
    integer(w.axle, 0, x.axles.length - 1, 'axle')
    check(
      typeof w.t === 'string' && w.t.length < 64 && /^-?\d+\/[1-9]\d*$/.test(w.t),
      'translation',
    )
    const [t, v] = w.t.split('/').map(BigInt)
    check(fraction(t, v) === w.t, 'canonical')
    if (key === 'peak') check(w.phase === null, 'continuous')
    else {
      integer(w.phase, 0, x.step * 1000 - 1, 'phase')
      check(v === 1n && Number(mod(t, BigInt(x.step * 1000))) === w.phase, 'alignment')
      if (key === 'chosen') check(w.phase === x.phase, 'chosen phase')
      else check(sample(x, w.phase).moment === w.moment, 'worst phase')
    }
    const L = BigInt(x.span * 1000) * v,
      at = (d) => t + BigInt(d * 1000) * v
    const section = at(x.axles[w.axle][0])
    check(section >= 0n && section <= L, 'section')
    let reaction = 0n,
      deduct = 0n
    for (const [d, p] of x.axles) {
      const y = at(d)
      if (y < 0n || y > L) continue
      reaction += BigInt(p) * (L - y)
      if (y < section) deduct += BigInt(p) * (section - y)
    }
    check(fraction(reaction * section - deduct * L, L * v * 1000000n) === w.moment, 'equilibrium')
  }
  return true
}
export function csv(x, r) {
  const lines = ['case,phase_um,translation_mm,axle_1based,section_mm,moment_kNm,exact_kNm']
  for (const [key, w] of Object.entries(r)) {
    const d = numeric(w.t) / 1000
    lines.push(
      [
        key,
        w.phase,
        d,
        w.axle + 1,
        d + x.axles[w.axle][0],
        numeric(w.moment),
        'ratio ' + w.moment,
      ].join(','),
    )
  }
  return lines.join('\r\n') + '\r\n'
}
// Uniformly spaced evaluations for display only. The certified search above
// never uses a plot sample.
export function profile(x, count = 200) {
  integer(count, 2, 500, 'count')
  const ctx = prepare(x),
    h = 1000 * x.step
  return Array.from({ length: count + 1 }, (_, i) => {
    const phase = Math.round((h * i) / count)
    return [phase, numeric(best(ctx, phase % h).record.moment)]
  })
}
// Draw a single configuration in SI display units using support equilibrium.
export function diagram(x, tMetres) {
  validate(x)
  check(Number.isFinite(tMetres), 'position')
  const L = x.span / 1000
  const axles = x.axles
    .map(([d, p], i) => ({ i, p, y: tMetres + d / 1000 }))
    .filter((z) => z.y >= -1e-10 && z.y <= L + 1e-10)
  for (const z of axles) z.y = clamp(z.y, 0, L)
  const left = axles.reduce((s, z) => s + (z.p * (L - z.y)) / L, 0)
  const right = axles.reduce((s, z) => s + (z.p * z.y) / L, 0)
  const points = axles.map(({ y }) => [
    y,
    Math.max(0, left * y - axles.reduce((s, z) => s + z.p * Math.max(0, y - z.y), 0)),
  ])
  return { left, right, axles, points: [[0, 0], ...points, [L, 0]] }
}
export function parseRows(text, span, step, phase) {
  check(typeof text === 'string' && text.length <= 65536, 'size')
  const axles = text
    .trim()
    .split(/\r?\n/)
    .map((line, i) => {
      const cells = line.split(',').map((v) => v.trim())
      check(cells.length === 2 && cells.every((c) => /^\d+$/.test(c)), 'row ' + (i + 1))
      return cells.map(Number)
    })
  const x = { span, step, phase, axles }
  validate(x)
  return x
}
