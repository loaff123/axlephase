# AxlePhase

[Open AxlePhase](https://loaff123.github.io/axlephase/) · [简体中文](#简体中文)

A 4 m sampling grid finds **435 kN·m** on a 16 m span when the first axle starts at the left support. Shift the grid by 3.166155 m and its highest reading falls to **415.887 kN·m**. The continuous peak is **451.416 kN·m** in both cases.

AxlePhase checks how much a stepped analysis can miss. It solves for the continuous peak over the whole crossing and the whole beam, then finds the worst grid origin to a resolution of 1 µm. It includes vehicles longer than the span, partial entry and exit, and separate groups of axles. The example uses the loads in [Udoeyo, Structural Analysis, example 9.14](https://eng.libretexts.org/Bookshelves/Civil_Engineering/Structural_Analysis_(Udoeyo)/01%3A_Chapters/1.09%3A_Influence_Lines_for_Statically_Determinate_Structures). The sampling step is an illustrative choice.

**For education and numerical checks only.** This idealized static model excludes self-weight, dynamics, load combinations, material response, capacity and design code checks. Do not use the results to authorize crossings, set load limits or design structures.

## Try a crossing

With Node 24, run this in the project directory. It needs no packages or network.

```sh
node cli.mjs demo --csv
```

| Case | Axle 1 position (mm) | Critical section (mm) | Peak (kN·m) |
|---|---:|---:|---:|
| Continuous | 1281.25 | 9281.25 | 451.416015625 |
| Origin 0 | 0 | 8000 | 435 |
| Worst origin | 3166.155 | 11166.155 | 415.88734703475 |

In the interactive view select **Worst origin** to see its critical load position. **Use worst origin** also makes that offset your input. Move the upper slider to inspect any placement. The lower slider chooses the sampling origin and finds the peak for that whole grid. Try a 99% target. Only 1,343,751 of the four million integer origins qualify. Set 100% and exactly one survives. Use the interval list for exact endpoints. Halving the step rounds down to the next whole millimetre.

The curve previews 201 origins and the narrowest bands are enlarged to one pixel. The coverage calculation uses all origins. Arrow keys move the focused sliders in 1 µm steps. **Save input** preserves the applied dimensions, loads, step and selected origin. CSV reports all three peak cases. Inputs stay in the tab and refresh resets the view.

## Use your own axle train

```sh
node cli.mjs examples/convoy.json
echo '{"span":10000,"step":5000,"phase":0,"axles":[[0,80]]}' | node cli.mjs -
```

- Use a UTF-8 JSON object of at most 64 KiB. Use integer literals only. Span and step are in millimetres with 1 ≤ step ≤ span ≤ 100000.
- Each of 1–24 axles is a pair of offset in mm and downward force in kN. Start offsets at 0, increase strictly and stop at or below 200000. Forces range from 1 to 1000. In the editor enter one pair per line separated by a comma.
- Phase is in **micrometres** with 0 ≤ phase < 1000 × step. Axle 1 can be left of the span. A negative position is valid during entry. Later axles sit to its right.
- JSON outputs exact reduced fractions for moment in kN·m and translation t in µm. Axle IDs start at zero in JSON and at one in the interface and CSV. The single axle above peaks at 200 kN·m and the worst grid captures 150 kN·m.
- In JavaScript, import `solve`, `sample`, `verify` or `coverage` from `./core.mjs`. For example, `coverage(input, 9900)` returns inclusive origin intervals capturing at least 99% of the continuous peak. The second argument is an integer from 0 to 10000 in basis points.

## Reproduce

```sh
node --test test.mjs
python3 -B reference.py
node sweep.mjs
node benchmark.mjs > ../rerun.json
node benchmark.mjs --case 179 | node cli.mjs -
python3 -B release.py ../bundles
```

[Method, evidence and browser checks](REPORT.md) · [Recorded results](evidence/) · [MIT license](LICENSE)

## 简体中文

在 16 米简支梁上，间隔 4 米采样，第 1 轴从左支座出发时采到的峰值为 **435 kN·m**。将采样起点平移 3.166155 米，采到的峰值降至 **415.887 kN·m**。两次的连续峰值都是 **451.416 kN·m**。

AxlePhase 用于检查移动荷载计算中步长和采样起点造成的低估。程序先在全跨和完整行程上求连续峰值，再在 1 微米网格上寻找最不利起点。支持车辆比跨度长、部分车轴在跨外以及分组驶入的情况。默认荷载来自教材例 9.14，采样步长是本示例自行设置的。

**仅供静力学教学和数值核对。** 模型不含自重、动力响应、荷载组合、材料响应、承载力和规范验算。请勿用于许可通行、确定限载或结构设计。

安装 Node 24 后，在项目目录运行 `node cli.mjs demo --csv` 即可离线复算。网页可切换中文。点击“最不利起点”回放其峰值位置，点击“使用最不利起点”还会修改输入。上方滑块移动轴列，下方滑块设置采样起点，方向键每次移动 1 微米。默认 99% 目标下有 1,343,751 个起点达标，改成 100% 时只剩一个。曲线预览取 201 点，达标区间覆盖全部微米网格，精确端点可展开查看。步长减半时向下取整至毫米。

输入为不超过 64 KiB 的 UTF-8 JSON，所有数值均为整数字面量。跨径 1 至 100000 毫米，步长从 1 毫米到跨径。起点 phase 以微米为单位，非负且小于步长的微米数。1 至 24 个车轴按向右偏移递增排列，每行输入“偏移毫米,向下荷载千牛”，从偏移 0 开始，最大 200000 毫米，荷载为 1 至 1000 千牛。第 1 轴可位于左支座之外。JSON 中轴号从 0 开始，界面和 CSV 从 1 开始。结果中的 t 是第 1 轴位置，单位为微米。输入在浏览器内处理，刷新后重置，可保存 JSON 再次导入。

上方 Reproduce 提供复现命令。[技术报告](REPORT.md) 包括公式、对照方法、合成压力测试、已知限制和浏览器检查。
