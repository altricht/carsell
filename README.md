# carsell · 汽车销量预测系统

按《汽车销量预测系统 · 开发需求文档（DRD）》建立的代码仓库基线。

> **状态：初始骨架，非交付完成版。** 需求文档中所有具体数值、权重、精度阈值均标注为「待调研确认」，
> 必须由 `docs/research-plan.md` 的 S1–S9 调研步骤实际采集核实后回填，不得直接作为生产参数。
> 本仓库当前只固化了口径字典、评估指标与基线模型三类**不依赖调研数据**的基础件。

## 目录结构

```
docs/requirement.md     需求文档（FR-01~FR-10、数据口径、评估指标、验收标准）
docs/research-plan.md   市场调研方案与执行步骤 S1–S9
src/carsell/measures.py 销量口径字典与口径隔离校验（FR-02、5.2）
src/carsell/metrics.py  WAPE / MAPE / RMSE / MAE / Bias / 区间覆盖率（7.4）
src/carsell/baseline.py 同期比、移动平均基线与滚动原点切分（7.3、7.5）
tests/                  单元测试（仅依赖 Python 标准库）
```

## 快速开始

```sh
python3 -m unittest discover -s tests -v
python3 -c "
import sys; sys.path.insert(0, 'src')
from carsell.baseline import moving_average
from carsell.metrics import wape
hist = [100, 120, 110, 130, 125, 140]
print('移动平均预测:', moving_average(hist, window=3))
print('WAPE:', wape([130, 140], [125, 138]))
"
```

## 设计约定

- **口径隔离**：每笔销量事实必须携带 `measure_type`（批发/零售/上险/交付/订单/出口），
  禁止跨口径直接相加；见 `carsell.measures.assert_same_measure`。
- **禁止未来信息泄漏**：回测只能用滚动原点切分，特征可用起点与数据到达滞后必须显式声明；
  见 `carsell.baseline.rolling_origin_splits`。
- **分层评估**：长历史稳定车型 / 改款换代 / 全新冷启动 / 长尾低销量四类分别评估，
  禁止只用总体均值掩盖冷启动误差。
- **预测 ≠ 目标**：对外输出必须带区间与假设说明，版本冻结留痕。

## 待办（由调研与后续开发节点关闭）

详见 `docs/requirement.md` 第 14.3 节「待确认事项清单」。
