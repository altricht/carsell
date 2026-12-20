import math
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

from carsell.metrics import (  # noqa: E402
    bias,
    interval_coverage,
    mae,
    mape,
    rmse,
    wape,
    baseline_improvement,
)


class TestMetrics(unittest.TestCase):
    def test_wape_weighted(self):
        # sum|a-f| = 10, sum|a| = 200 -> 0.05
        self.assertAlmostEqual(wape([100, 100], [105, 95]), 0.05)

    def test_wape_zero_denominator_is_nan(self):
        self.assertTrue(math.isnan(wape([0, 0], [1, 1])))

    def test_mape_skips_zero(self):
        self.assertAlmostEqual(mape([0, 100], [5, 110]), 0.10)

    def test_rmse_and_mae(self):
        self.assertAlmostEqual(rmse([10, 10], [12, 8]), 2.0)
        self.assertAlmostEqual(mae([10, 10], [12, 8]), 2.0)

    def test_bias_sign(self):
        self.assertAlmostEqual(bias([100, 100], [110, 110]), 0.10)
        self.assertAlmostEqual(bias([100, 100], [90, 90]), -0.10)

    def test_interval_coverage(self):
        self.assertAlmostEqual(
            interval_coverage([10, 20, 30], [9, 21, 25], [11, 25, 35]), 2 / 3
        )

    def test_interval_invalid(self):
        with self.assertRaises(ValueError):
            interval_coverage([10], [12], [11])

    def test_length_mismatch(self):
        with self.assertRaises(ValueError):
            wape([1, 2], [1])

    def test_baseline_improvement(self):
        self.assertAlmostEqual(baseline_improvement(0.20, 0.15), 0.25)


if __name__ == "__main__":
    unittest.main()
