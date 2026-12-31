"""Independent exact checks. Run with python -B reference.py and Node on PATH."""
from fractions import Fraction
import json
from pathlib import Path
from random import Random
import subprocess

SEED = 590031
PAIRS = 240


def cases():
    # Analytic cases include support-only sampling, tied sections, disjoint
    # crossings, partial entry, a half-micrometre vertex and coincident events.
    for span, step, phase, axles in [
        (10, 10, 0, [(0, 100)]),
        (11, 4, 3500, [(0, 80)]),
        (20, 2, 0, [(0, 100), (4, 100)]),
        (6, 3, 17, [(0, 10), (8, 90)]),
        (6, 3, 17, [(0, 90), (8, 10)]),
        (8, 3, 2999, [(0, 1), (1, 7)]),
        (1, 1, 0, [(0, 1000), (1, 1000), (2, 1000)]),
        (16, 3, 21, [(0, 20), (3, 50), (8, 90)]),
        (4, 4, 3999, [(0, 15), (200000, 15)]),
        (5, 3, 0, [(i, 1000) for i in range(24)]),
    ]:
        yield dict(span=span, step=step, phase=phase, axles=axles)
    rng = Random(SEED)
    for _ in range(PAIRS):
        span = rng.randint(1, 16)
        step = rng.randint(1, span)
        offsets = [0] + sorted(rng.sample(range(1, 2 * span + 5), rng.randrange(6)))
        axles = [(d, rng.randint(1, 1000)) for d in offsets]
        phase = rng.randrange(1000 * step)
        yield dict(span=span, step=step, phase=phase, axles=axles)
        # Reflect the entire train and each sampled position about midspan.
        reverse = [(offsets[-1] - d, f) for d, f in reversed(axles)]
        mirror = ((span - offsets[-1]) * 1000 - phase) % (step * 1000)
        yield dict(span=span, step=step, phase=mirror, axles=reverse)


def statics(t, index, length, train):
    """Return moment times span, in kN µm², by left-support equilibrium."""
    section = t + train[index][0]
    assert 0 <= section <= length
    left = cut = 0
    for offset, load in train:
        pos = t + offset
        if 0 <= pos <= length:
            left += load * (length - pos)
            if pos < section:
                cut += load * (section - pos)
    return left * section - length * cut


def reference(x, length, train):
    # Between contacts the reaction and section position are linear, so
    # three equilibrium calculations recover the entire quadratic. A load
    # on a support contributes zero moment on either adjoining interval.
    events = sorted({edge - d for d, _ in train for edge in (0, length)})
    period = 1000 * x['step']
    maxima = [-1] * period
    peak = Fraction(0)
    for lo, hi in zip(events, events[1:]):
        width = hi - lo
        for i, (d, _) in enumerate(train):
            if lo + d < 0 or hi + d > length:
                continue
            a, b, c = (statics(lo + k, i, length, train) for k in range(3))
            delta = b - a
            second = c - 2 * b + a
            assert second < 0
            slope = delta - second // 2
            vertex = min(width, max(0, Fraction(-slope, second)))
            peak = max(peak, a + vertex * (slope + vertex * (second // 2)))
            # Enumerate every integer translation including both ends.
            # Integer differences avoid rounding and repeated multiplications.
            value, p = a, lo % period
            for _ in range(width + 1):
                if value > maxima[p]:
                    maxima[p] = value
                value += delta
                delta += second
                p += 1
                if p == period:
                    p = 0
    assert min(maxima) >= 0
    return peak, maxima


def check(x, result):
    length = 1000 * x['span']
    train = [(1000 * d, f) for d, f in x['axles']]
    peak, maxima = reference(x, length, train)
    expected = dict(peak=peak, chosen=maxima[x['phase']], worst=min(maxima))
    for name, optimum in expected.items():
        point = result[name]
        t, moment = (Fraction(point[k]) for k in ('t', 'moment'))
        for k, v in [('t', t), ('moment', moment)]:
            assert point[k] == f'{v.numerator}/{v.denominator}'
        i, phase = point['axle'], point['phase']
        assert type(i) is int and 0 <= i < len(train)
        if name == 'peak':
            assert phase is None
        else:
            assert type(phase) is int and phase == t % len(maxima)
            assert maxima[phase] == optimum
            if name == 'chosen':
                assert phase == x['phase']
        # Compare values and reconstruct witnesses, allowing any exact tie.
        assert moment * length * 10**6 == statics(t, i, length, train) == optimum, name
    return tuple(Fraction(v, length * 10**6) for v in expected.values())


NODE = """
import {readFileSync} from 'node:fs'
import {solve, verify} from './core.mjs'
const inputs = JSON.parse(readFileSync(0, 'utf8'))
let rejected = 0
const results = inputs.map((x, index) => {
  const r = solve(x)
  if (verify(x, r) !== true) throw Error('Valid witness rejected')
  if (index === 7) {
    for (const key of ['peak', 'chosen', 'worst']) {
      for (const [field, value] of Object.entries({
        moment: '1/1', t: '0/1', axle: 0, phase: -1
      })) {
        const bad = structuredClone(r)
        if (bad[key][field] === value) throw Error('Ineffective mutation')
        bad[key][field] = value
        try { verify(x, bad) } catch { rejected++; continue }
        throw Error('Accepted corruption ' + key + '.' + field)
      }
    }
  }
  return {peak: r.peak, chosen: r.chosen, worst: r.worst}
})
console.log(JSON.stringify({results, rejected}))
"""


def main():
    if not __debug__:
        raise RuntimeError('Run without -O to enable checks')
    inputs = list(cases())
    run = subprocess.run(
        ['node', '--input-type=module', '-e', NODE], cwd=Path(__file__).resolve().parent,
        input=json.dumps(inputs), text=True, stdout=subprocess.PIPE, check=True,
    )
    data = json.loads(run.stdout)
    values = []
    for idx, (x, r) in enumerate(zip(inputs, data['results'], strict=True)):
        try:
            values.append(check(x, r))
        except Exception as error:
            raise AssertionError((idx, x, r)) from error
    assert values[0] == (Fraction(1, 4), 0, 0)
    assert values[1] == (Fraction(11, 50), Fraction(21, 110), Fraction(21, 110))
    assert values[2] == (Fraction(81, 100), Fraction(4, 5), Fraction(4, 5))
    assert values[3][0] == values[4][0] == Fraction(135, 1000)
    assert values[7][0] == Fraction('0.451416015625')
    for left, right in zip(values[10::2], values[11::2], strict=True):
        assert left == right
    assert data['rejected'] == 12
    print(json.dumps(dict(seed=SEED, cases=len(inputs), reversalPairs=PAIRS,
                          phases=sum(x['step'] * 1000 for x in inputs),
                          rejectedCorruptions=data['rejected'], mismatches=0)))


if __name__ == '__main__':
    main()
