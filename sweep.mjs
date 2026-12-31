// Check exact coverage, including isolated hits and gaps across phase zero.
// Independent enumeration uses small integer products bounded by 2^53.
import { coverage, solve } from './core.mjs'
import assert from 'node:assert/strict'
const seed = 590042
let state = seed
function draw(n) {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0
  return state % n
}
const levels = [0, 5000, 9000, 9500, 9900, 9999, 10000]
let comparisons = 0,
  phases = 0
for (let index = 0; index < 120; index++) {
  const span = 1 + draw(15),
    step = 1 + draw(span)
  const offsets = [0]
  for (let i = draw(6); i > 0; i--) offsets.push(offsets.at(-1) + 1 + draw(5))
  const axles = offsets.map((d) => [d, 1 + draw(300)])
  const x = { span, step, phase: 0, axles },
    L = span * 1000,
    H = step * 1000
  const maxima = Array(H).fill(0)
  for (let t = -offsets.at(-1) * 1000; t <= L; t++) {
    const p = ((t % H) + H) % H
    for (const d of offsets) {
      const y = t + d * 1000
      if (y < 0 || y > L) continue
      let total = 0
      for (const [off, f] of axles) {
        const z = t + off * 1000
        if (z >= 0 && z <= L) total += f * Math.min(z, y) * (L - Math.max(z, y))
      }
      maxima[p] = Math.max(total, maxima[p])
    }
  }
  const r = solve(x)
  assert.equal(r.worst.phase, maxima.indexOf(Math.min(...maxima)))
  const [n, d] = r.peak.moment.split('/').map(BigInt)
  phases += H
  for (const percent of levels) {
    const got = new Uint8Array(H)
    let prev = -2
    for (const [a, b] of coverage(x, percent)) {
      assert(a > prev + 1 && a <= b && b < H)
      prev = b
      got.fill(1, a, b + 1)
    }
    const threshold = n * BigInt(percent) * BigInt(L) * 1000000n
    const scale = d * 10000n
    for (const [p, m] of maxima.entries()) {
      if (Boolean(got[p]) !== BigInt(m) * scale >= threshold)
        throw Error(JSON.stringify({ index, x, p, percent }))
      comparisons++
    }
  }
}
console.log(JSON.stringify({ seed, cases: 120, levels, phases, comparisons }))
