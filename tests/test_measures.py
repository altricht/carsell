import math
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

from carsell.measures import (  # noqa: E402
    MEASURE_TYPES,
    MeasureError,
    assert_same_measure,
    sum_volume,
    validate_measure,
)


class TestMeasures(unittest.TestCase):
    def test_six_measure_types(self):
        self.assertEqual(len(MEASURE_TYPES), 6)
        self.assertEqual(validate_measure(" Retail "), "retail")

    def test_unknown_measure_rejected(self):
        with self.assertRaises(MeasureError):
            validate_measure("unknown")

    def test_same_measure(self):
        items = [
            {"measure_type": "retail", "volume": 10},
            {"measure_type": "RETAIL", "volume": 20},
        ]
        self.assertEqual(assert_same_measure(items), "retail")
        self.assertEqual(sum_volume(items), 30.0)

    def test_cross_measure_sum_rejected(self):
        items = [
            {"measure_type": "wholesale", "volume": 10},
            {"measure_type": "retail", "volume": 20},
        ]
        with self.assertRaises(MeasureError):
            assert_same_measure(items)
        with self.assertRaises(MeasureError):
            sum_volume(items)

    def test_missing_measure_rejected(self):
        with self.assertRaises(MeasureError):
            assert_same_measure([{"volume": 10}])

    def test_empty(self):
        self.assertIsNone(assert_same_measure([]))
        self.assertEqual(sum_volume([]), 0.0)


if __name__ == "__main__":
    unittest.main()
