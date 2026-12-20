import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

from carsell.baseline import (  # noqa: E402
    moving_average,
    rolling_origin_splits,
    seasonal_naive,
)


class TestBaseline(unittest.TestCase):
    def test_moving_average(self):
        self.assertAlmostEqual(moving_average([100, 120, 110, 130], 3), 120.0)
        self.assertAlmostEqual(moving_average([100, 120], 1), 120.0)

    def test_moving_average_invalid(self):
        with self.assertRaises(ValueError):
            moving_average([1, 2], 3)
        with self.assertRaises(ValueError):
            moving_average([], 1)
        with self.assertRaises(ValueError):
            moving_average([1], 0)

    def test_seasonal_naive(self):
        hist = list(range(24))
        self.assertEqual(seasonal_naive(hist, 12), 12)

    def test_seasonal_naive_short_history(self):
        with self.assertRaises(ValueError):
            seasonal_naive([1, 2, 3], 12)

    def test_rolling_origin_no_leakage(self):
        series = list(range(10))
        splits = list(rolling_origin_splits(series, min_train=4, horizon=2, step=2))
        self.assertEqual(len(splits), 3)
        for train, test in splits:
            self.assertEqual(train, series[: len(train)])
            self.assertEqual(test, series[len(train) : len(train) + 2])
            self.assertLess(max(train), min(test))

    def test_rolling_origin_insufficient(self):
        self.assertEqual(list(rolling_origin_splits([1, 2, 3], 3, 1)), [])


if __name__ == "__main__":
    unittest.main()
