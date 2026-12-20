"""carsell · 汽车销量预测系统基础件。

当前版本只提供不依赖调研数据的三块基础能力：
- measures: 销量口径字典与口径隔离校验（需求文档 5.2、FR-02）
- metrics:  预测评估指标（需求文档 6.4 / 原 7.4）
- baseline: 基线模型与滚动原点回测切分（需求文档 6.3、6.5）

所有具体阈值、口径换算系数仍为「待调研确认」，本包不固化任何未核实数值。
"""

from .baseline import moving_average, rolling_origin_splits, seasonal_naive
from .measures import MEASURE_TYPES, assert_same_measure
from .metrics import bias, interval_coverage, mae, mape, rmse, wape

__all__ = [
    "MEASURE_TYPES",
    "assert_same_measure",
    "wape",
    "mape",
    "rmse",
    "mae",
    "bias",
    "interval_coverage",
    "moving_average",
    "seasonal_naive",
    "rolling_origin_splits",
]
