import {
  solve,
  sample,
  profile,
  diagram,
  numeric,
  coverage,
  decode,
  csv,
  parseRows,
} from './core.mjs'
import * as presets from './presets.mjs'
const $ = (id) => document.getElementById(id)
let zh = false,
  x,
  r,
  curve,
  mode,
  t,
  good,
  bad = false,
  busy = false,
  custom = false
const tr = (en, cn) => (zh ? cn : en)
function label(id, en, cn) {
  $(id).textContent = tr(en, cn)
}
const format = (v) => Number(v.toPrecision(7)).toString()
const val = (w) => numeric(w.moment)
const lost = (w) => {
  const [a, b] = r.peak.moment.split('/').map(BigInt),
    [c, d] = w.moment.split('/').map(BigInt)
  return (Number(a * d - b * c) / Number(a * d)) * 100
}
const pct = (v) => (v === 0 ? '0%' : Number(v.toPrecision(4)) + '%')
function language() {
  document.documentElement.lang = tr('en', 'zh-CN')
  label('lang', '简体中文', 'English')
  label('title', 'How much peak moment can a grid miss?', '按步长采样会漏掉多少峰值弯矩？')
  label(
    'desc',
    'Move a train of point loads across a simply supported span.',
    '在简支梁上移动一组集中荷载，比较连续峰值与离散采样。',
  )
  label('open', 'Open JSON', '导入 JSON')
  label('save', 'Save input', '保存输入')
  label('csv', 'Export CSV', '导出 CSV')
  label('caseLabel', 'Example', '示例')
  const list = $('preset').options
  list[0].textContent = tr('16 m textbook span', '16 米教材算例')
  list[1].textContent = tr('Single axle', '单轴示例')
  list[2].textContent = tr('Long convoy', '长车队')
  list[3].textContent = tr('Load example…', '选择算例…')
  label('edit', 'Edit loads', '编辑荷载')
  label('stepLabel', 'Step (mm)', '步长 (mm)')
  label('apply', 'Apply', '应用')
  label('halve', 'Halve step', '步长减半')
  label('move', 'Axle 1 position', '第 1 轴位置')
  label('compare', 'Compare peak positions', '比较峰值位置')
  label('inspect', 'Sampling origin audit', '采样起点检查')
  label('threshold', 'Capture at least', '至少捕获')
  label(
    'hint',
    'The curve previews peak moment by origin. The green strip marks every 1 µm origin meeting the target. Drag the slider to test one.',
    '曲线预览各起点的采样峰值。绿色条带对应所有达到目标的微米网格起点。拖动滑块试算。',
  )
  label('phaseLabel', 'Origin', '起点')
  label('snap', 'Use first qualifying origin', '使用首个达标起点')
  label('reject', 'Use worst origin', '使用最不利起点')
  label('intervals', 'Qualifying origins in µm, inclusive', '达标起点区间，单位 µm，含端点')
  label('details', 'Axle positions, units and method', '轴位、单位与算法')
  label(
    'notice',
    'Educational static model only. No impact, load combinations, self-weight or capacity checks. Do not use for design or operating decisions.',
    '仅供静力学教学。未计冲击、荷载组合和自重，未验算承载力。请勿用于设计或运行决策。',
  )
  label('book', 'Textbook example 9.14', '教材例 9.14')
  label('editTitle', 'Span and axle train', '跨径与轴列')
  label('spanLabel', 'Span (mm)', '跨径 (mm)')
  label('columns', 'Offset (mm), force (kN)', '偏移 (mm), 荷载 (kN)')
  label(
    'rules',
    '1–24 rows. Start at 0 and increase offsets to 200000 mm at most. Integer forces 1–1000 kN. Span 1–100000 mm. A shorter span caps the step. The origin wraps to the new step.',
    '1 至 24 行。偏移从 0 递增，最大 200000 mm。荷载为 1 至 1000 kN 的整数。跨径 1 至 100000 mm。步长不超过新跨径，起点按新步长取余。',
  )
  label('cancel', 'Cancel', '取消')
  label('commit', 'Calculate', '计算')
}
function load(input) {
  x = input
  r = solve(x)
  curve = profile(x)
  bad = false
  $('step').value = x.step
  $('step').max = x.span
  $('origin').max = $('phase').max = x.step * 1000 - 1
  $('position').min = -x.axles.at(-1)[0] * 1000
  $('position').max = x.span * 1000
  mode = 'peak'
  t = numeric(r.peak.t) / 1e6
  custom = !Object.values(presets).some(
    (v) => JSON.stringify(x.axles) === JSON.stringify(v.axles) && x.span === v.span,
  )
  $('preset').selectedIndex = 3
  refresh()
}
function refresh() {
  language()
  for (const id of ['preset', 'open', 'edit', 'csv', 'save'])
    $(id).disabled = busy || (bad && !['preset', 'open'].includes(id))
  $('restore').hidden = busy || !bad
  label('restore', 'Restore previous input', '恢复上次输入')
  $('results').hidden = busy || bad
  $('alert').textContent = busy
    ? tr('Reading file…', '读取文件中…')
    : bad
      ? tr(
          'Invalid JSON or parameters. Open another file or choose an example.',
          'JSON 或参数无效。请重新导入或选择示例。',
        )
      : ''
  if (bad || busy) return
  const name = custom
    ? tr('Custom', '自定义')
    : x.axles.length === 3
      ? tr('Example 9.14', '例 9.14')
      : tr('Synthetic', '合成示例')
  $('summary').textContent =
    name +
    '  ·  ' +
    x.span / 1000 +
    ' m  ·  ' +
    x.axles.length +
    tr(x.axles.length === 1 ? ' axle' : ' axles', ' 轴') +
    '  ·  ' +
    tr('Applied step ', '当前步长 ') +
    x.step +
    ' mm'
  pending()
  $('halve').disabled = x.step === 1
  $('halve').title = tr('Round down to whole mm', '向下取整至毫米')
  $('phase').setAttribute('aria-label', tr('Sampling origin in micrometres', '采样起点，微米'))
  $('end').textContent = x.step + ' mm'
  $('loads').innerHTML = x.axles
    .map(([d, f], i) => '<span>#' + (i + 1) + ' · ' + d + ' mm · ' + f + ' kN</span>')
    .join('')
  const bound = x.axles.reduce((s, a) => s + a[1], 0) * 5e-7
  $('method').textContent =
    tr(
      'Offsets run rightward from axle 1. Its sampled positions equal origin plus any integer multiple of the step, including negative positions during entry. Each sample checks the whole span. The worst origin searches a 1 µm lattice. A continuous origin could lower the minimum sampled peak by at most ',
      '各轴相对第 1 轴向右偏移。第 1 轴采样位置为起点加任意整数倍步长，含驶入时的负位置。每次采样检查全跨。最不利起点在 1 µm 网格上搜索。若允许连续起点，最小采样峰值至多再降低 ',
    ) +
    format(bound) +
    ' kN·m. ' +
    tr(
      'Only the plotted preview uses 201 points. The interval test includes every grid origin. Thin bands are enlarged to one pixel.',
      '仅预览曲线使用 201 个点，精确区间检验覆盖所有网格起点。极窄区间放大到一个像素。',
    )
  audit()
  render()
}
function audit() {
  good = coverage(x, Math.round(+$('target').value * 100))
  const period = x.step * 1000
  const covered = good.reduce((s, [l, h]) => s + h - l + 1, 0)
  $('rate').textContent =
    covered.toLocaleString('en-US') +
    ' / ' +
    period.toLocaleString('en-US') +
    tr(' origins qualify', ' 个起点达标')
  $('bar').innerHTML = good
    .map(
      ([a, b]) =>
        '<span style="left:min(' +
        (100 * a) / period +
        '%,calc(100% - 1px));width:' +
        (100 * (b - a + 1)) / period +
        '%"></span>',
    )
    .join('')
  $('ranges').textContent = good.map(([a, b]) => a + ' – ' + b).join('  ·  ') || tr('None', '无')
  $('snap').disabled = !covered
  plot()
}
function pending() {
  const dirty = +$('step').value !== x.step || !$('step').validity.valid
  $('save').disabled = $('csv').disabled = dirty
  $('pending').hidden = !dirty
  label('pending', 'Step not applied', '步长尚未应用')
}
$('step').oninput = pending
$('restore').onclick = () => load(x)
function plot() {
  const top = val(r.peak),
    bottom = val(r.worst),
    period = x.step * 1000
  const delta = Math.max(top - bottom, top * 1e-9)
  const y = (v) => 9 + (104 * (top - v)) / delta
  const line = curve.map(([p, m]) => (1000 * p) / period + ',' + y(m)).join(' ')
  $('axis').textContent =
    tr('Vertical scale ', '纵轴 ') +
    format(top) +
    ' → ' +
    format(top - delta) +
    ' kN·m' +
    tr(' · Dashed target when in range', ' · 目标在范围内时显示虚线')
  const floor = y((top * +$('target').value) / 100)
  const marker = (1000 * x.phase) / period
  $('trace').innerHTML =
    '<polyline points="' +
    line +
    '" fill="none" stroke="#00685b" stroke-width="3"/><path d="M0 ' +
    floor +
    'h1000" stroke="#a3391c" stroke-dasharray="6 4" stroke-width="2"/><path d="M' +
    marker +
    ' 0v124" stroke="#112e37" stroke-width="2"/>'
  const ok = good.some(([a, b]) => a <= x.phase && x.phase <= b)
  $('loss').textContent =
    (ok ? tr('Meets target', '达标') : tr('Below target', '未达标')) +
    '  ·  ' +
    tr('Loss ', '低估 ') +
    pct(lost(r.chosen))
  $('trace').setAttribute(
    'aria-label',
    tr('Sampled peak by origin. Current loss ', '起点对应采样峰值。当前低估 ') +
      pct(lost(r.chosen)),
  )
}
function render() {
  $('phase').value = $('origin').value = x.phase
  for (const [id, name] of [
    ['peak', tr('Continuous peak', '连续峰值')],
    ['chosen', tr('Selected origin', '选定起点')],
    ['worst', tr('Worst origin', '最不利起点')],
  ]) {
    const w = r[id]
    $(id).setAttribute('aria-pressed', String(id === mode))
    $(id).innerHTML =
      '<span class="line">' +
      name +
      (id === 'peak' ? '' : '<em>−' + pct(lost(w)) + '</em>') +
      '</span><span><b>' +
      format(val(w)) +
      '</b> kN·m</span><small>' +
      (id === 'peak'
        ? tr('All translations', '全部位置')
        : tr('Origin ', '起点 ') + w.phase + ' µm') +
      ' · ' +
      tr('Axle ', '轴 ') +
      (w.axle + 1) +
      '</small>'
  }
  draw()
}
function draw() {
  const L = x.span / 1000,
    d = diagram(x, t)
  const [at, m] = d.points.reduce((a, b) => (a[1] >= b[1] ? a : b))
  const px = (y) => 32 + (656 * y) / L,
    py = (u) => 141 + (95 * u) / val(r.peak)
  const poly = d.points.map(([y, u]) => px(y) + ',' + py(u)).join(' ')
  const maxForce = Math.max(...x.axles.map((a) => a[1]))
  const arrows = d.axles
    .map((z) => {
      const x = px(z.y),
        y = 82 - (62 * z.p) / maxForce
      return (
        '<path d="M' +
        x +
        ' ' +
        y +
        'V92" stroke="#ffbc69" stroke-width="5"/><path fill="#ffbc69" d="M' +
        (x - 8) +
        ' 85h16l-8 13z"/><circle cx="' +
        x +
        '" cy="103" r="6" fill="#112e37" stroke="white" stroke-width="3"/>'
      )
    })
    .join('')
  $('beam').innerHTML =
    '<path d="M32 112H688" stroke="#def0ef" stroke-width="7"/><path d="M18 132l14-16 14 16zM674 132l14-16 14 16z" fill="#def0ef"/>' +
    arrows +
    '<polygon points="' +
    poly +
    '" fill="#73efc635" stroke="#73efc6" stroke-width="3"/><path d="M' +
    px(at) +
    ' 110V' +
    py(m) +
    '" stroke="white" stroke-dasharray="4 5" stroke-width="2"/><circle cx="' +
    px(at) +
    '" cy="' +
    py(m) +
    '" r="6" fill="#ffbc69"/>'
  label('drawing', 'Load & moment diagram', '荷载与弯矩图')
  $('on').textContent = d.axles.length + ' / ' + x.axles.length + tr(' on span', ' 轴在跨内')
  $('position').value = Math.round(t * 1e6)
  $('place').textContent = Number(t.toFixed(9)) + ' m'
  $('left').textContent = 'A ↑ ' + format(d.left) + ' kN'
  $('right').textContent = 'B ↑ ' + format(d.right) + ' kN'
  $('length').textContent = '←  ' + format(L) + ' m  →'
  $('section').textContent = tr('Max at ', '最大值位置 ') + Number(at.toFixed(9)) + ' m'
  $('moment').textContent = format(m) + ' kN·m'
  $('beam').setAttribute(
    'aria-label',
    [$('on'), $('left'), $('right'), $('section'), $('moment')]
      .map((e) => e.textContent)
      .join(', '),
  )
}
function select(id) {
  mode = id
  t = numeric(r[id].t) / 1e6
  render()
}
function origin(p) {
  x = { ...x, phase: p }
  r.chosen = sample(x, p)
  select('chosen')
  plot()
}
for (const id of ['peak', 'chosen', 'worst']) $(id).onclick = () => select(id)
$('lang').onclick = () => {
  zh = !zh
  refresh()
}
$('preset').onchange = (e) => load(presets[e.target.value])
$('step').onkeydown = (e) => {
  if (e.key === 'Enter') $('apply').click()
}
$('apply').onclick = () => {
  if (!$('step').reportValidity()) return
  const step = +$('step').value
  load({ ...x, step, phase: x.phase % (step * 1000) })
}
$('halve').onclick = () => {
  $('step').value = Math.floor(x.step / 2)
  $('apply').click()
}
$('position').oninput = (e) => {
  t = +e.target.value / 1e6
  mode = null
  for (const id of ['peak', 'chosen', 'worst']) $(id).setAttribute('aria-pressed', 'false')
  draw()
}
$('phase').oninput = (e) => origin(+e.target.value)
$('origin').onchange = (e) => {
  if (e.target.reportValidity()) origin(+e.target.value)
  else e.target.value = x.phase
}
$('origin').onkeydown = (e) => {
  if (e.key === 'Enter') e.target.blur()
}
$('target').onchange = audit
$('snap').onclick = () => origin(good[0][0])
$('reject').onclick = () => origin(r.worst.phase)
$('edit').onclick = () => {
  $('span').value = x.span
  $('invalid').textContent = ''
  $('data').value = x.axles.map((row) => row.join(',')).join('\n')
  $('editor').showModal()
}
$('cancel').onclick = () => $('editor').close()
$('form').onsubmit = (e) => {
  e.preventDefault()
  const span = +$('span').value,
    step = Math.min(span, x.step)
  try {
    load(parseRows($('data').value, span, step, x.phase % (step * 1000)))
    $('editor').close()
  } catch (err) {
    $('invalid').textContent = tr('Check input · ', '请检查输入 · ') + err.message
  }
}
$('open').onclick = () => $('file').click()
$('file').onchange = async (e) => {
  const f = e.target.files[0]
  if (!f) return
  e.target.value = ''
  busy = true
  refresh()
  try {
    if (f.size > 65536) throw Error()
    const input = decode(await f.arrayBuffer())
    busy = false
    load(input)
  } catch {
    busy = false
    bad = true
    refresh()
  }
}
function download(name, text, type) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
$('save').onclick = () =>
  download('axles.json', JSON.stringify(x, null, 2) + '\n', 'application/json')
$('csv').onclick = () => download('moments.csv', csv(x, r), 'text/csv')
load(presets.demo)
