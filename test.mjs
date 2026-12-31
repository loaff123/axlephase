import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import {
  solve,
  sample,
  verify,
  profile,
  coverage,
  diagram,
  decode,
  csv,
  numeric,
  validate,
  parseRows,
} from './core.mjs'
import { demo, single, convoy } from './presets.mjs'
const raw = readFileSync('examples/demo.json')
const r = solve(demo)
test('textbook geometry and unrounded equilibrium', () => {
  assert.deepEqual(decode(raw), demo)
  assert.deepEqual(r.peak, { moment: '231125/512', t: '1281250/1', phase: null, axle: 2 })
  const d = diagram(demo, 1.28125)
  assert.equal(d.left, 92.8125)
  assert.equal(d.right, 67.1875)
  assert.equal(d.right * 6.71875, numeric(r.peak.moment))
  assert.equal(r.chosen.moment, '435/1')
  assert.equal(r.worst.phase, 3166155)
  assert(verify(demo, r))
})
test('exact inclusive interval endpoints and one-point hit', () => {
  assert.deepEqual(coverage(demo, 9900), [[609375, 1953125]])
  assert.deepEqual(coverage(demo, 10000), [[1281250, 1281250]])
  for (const p of [609374, 609375, 1953125, 1953126])
    assert.equal(
      numeric(sample(demo, p).moment) >= 0.99 * numeric(r.peak.moment),
      p >= 609375 && p <= 1953125,
    )
})
test('single axle analytic peak and miss', () => {
  const got = solve(single)
  assert.equal(got.peak.moment, '200/1')
  assert.equal(got.worst.moment, '150/1')
  assert.deepEqual(coverage(single, 9900), [
    [0, 500000],
    [4500000, 4999999],
  ])
})
test('grid touching only supports', () => {
  const x = { ...single, step: single.span }
  const z = solve(x)
  assert.equal(z.chosen.moment, '0/1')
  assert(verify(x, z))
})
test('fractional vertex can be missed by every origin', () => {
  const x = {
    span: 8,
    step: 3,
    phase: 1,
    axles: [
      [0, 1],
      [1, 7],
    ],
  }
  assert.deepEqual(coverage(x, 10000), [])
})
test('partial entry with negative translation', () => {
  const x = {
    span: 5000,
    step: 5000,
    phase: 1,
    axles: [
      [0, 1],
      [200000, 100],
    ],
  }
  const z = solve(x)
  assert.equal(z.peak.t, '-197500000/1')
  assert.equal(z.peak.moment, '125/1')
  assert(verify(x, z))
})
test('coincident support events, extremes', () => {
  const x = { span: 1, step: 1, phase: 999, axles: Array.from({ length: 24 }, (_, i) => [i, 1000]) }
  const z = solve(x)
  assert.equal(z.peak.moment, '1/4')
  assert(verify(x, z))
  assert.deepEqual(coverage(x, 0), [[0, 999]])
})
test('preview closes at the same origin', () => {
  const curve = profile(convoy)
  assert.equal(curve.length, 201)
  assert.equal(curve[0][1], curve.at(-1)[1])
  for (const [p, v] of curve) assert.equal(v, numeric(sample(convoy, p % 2000000).moment))
})
test('plot support equilibrium', () => {
  for (const x of [single, convoy, demo]) {
    for (const w of Object.values(solve(x))) {
      const d = diagram(x, numeric(w.t) / 1e6)
      assert(Math.abs(d.left + d.right - d.axles.reduce((s, a) => s + a.p, 0)) < 1e-8)
      assert(Math.abs(Math.max(...d.points.map((a) => a[1])) - numeric(w.moment)) < 1e-8)
    }
  }
})
test('reject forged lowest value even with genuine sample', () => {
  assert.throws(() => verify(demo, { ...r, worst: r.chosen }))
  assert.throws(() => verify(demo, { ...r, chosen: r.worst }))
})
test('validate dimensions and loads', () => {
  for (const o of [
    { span: 0 },
    { span: 100001 },
    { step: 16001 },
    { step: 0 },
    { phase: 4000000 },
    { phase: -1 },
    { phase: 0.3 },
    { axles: [] },
    { axles: [[1, 1]] },
    {
      axles: [
        [0, 1],
        [0, 2],
      ],
    },
    {
      axles: [
        [0, 1],
        [200001, 1],
      ],
    },
    { axles: [[0, 0]] },
    { axles: [[0, 1001]] },
    { axles: Array(25).fill([0, 3]) },
    { more: true },
  ])
    assert.throws(() => validate({ ...demo, ...o }))
  assert.throws(() => coverage(demo, 10001))
  assert.throws(() => sample(demo, -1))
})
test('editor and strict file parsing', () => {
  assert.deepEqual(parseRows('0,20\r\n3000, 50\n8000,90', 16000, 4000, 0), demo)
  for (const s of ['0,20\n3000,', '0,2e1', '0,20,3', ''])
    assert.throws(() => parseRows(s, 16000, 4000, 0))
  for (const s of [
    raw.toString().replace('16000', '1.6e4'),
    raw.toString().replace('16000', '16000.00000000000001'),
    '{"span":16,' + raw.toString().slice(1),
  ])
    assert.throws(() => decode(Buffer.from(s)))
})
test('CLI byte limits, CSV and stdin', () => {
  const run = (input, ...args) =>
    spawnSync(process.execPath, ['cli.mjs', '-', ...args], { input, encoding: 'utf8' })
  assert.deepEqual(JSON.parse(run(raw).stdout), { input: demo, ...r })
  assert.equal(run(raw, '--csv').stdout, csv(demo, r))
  for (const bad of [Buffer.from([255]), Buffer.alloc(65537), '{}', '{']) {
    const p = run(bad)
    assert.equal(p.status, 1)
    assert.equal(p.stdout, '')
  }
})
