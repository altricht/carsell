"""前端静态数据契约与页面骨架校验（VP-01~VP-03 及结构类走查项）。

纯 unittest + 标准库，并入既有 `python3 -m unittest discover -s tests -v`；
不改动 src/carsell 下的任何既有模块，也不引入前端依赖或构建步骤。
"""

import json
import sys
import unittest
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
DATA_FILE = WEB / "data" / "carsell.sample.json"
sys.path.insert(0, str(ROOT / "src"))
from carsell.measures import MEASURE_LABELS, MEASURE_TYPES  # noqa: E402  概念一致性基准

CATEGORIES = ["乘用车", "SUV", "MPV", "双门轿跑", "房车", "越野车"]


def month_index(month):
    year, mon = month.split("-")
    return int(year) * 12 + int(mon) - 1


def month_at(index):
    return "%04d-%02d" % (index // 12, index % 12 + 1)


def load_data():
    with DATA_FILE.open(encoding="utf-8") as fp:
        return json.load(fp)


class StructureParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags = []
        self.ids = set()
        self.attrs_by_tag = []
        self.nav_depth = 0
        self.nav_links = 0

    def handle_starttag(self, tag, attrs):
        attr = dict(attrs)
        self.tags.append(tag)
        self.attrs_by_tag.append((tag, attr))
        if "id" in attr:
            self.ids.add(attr["id"])
        if tag == "nav":
            self.nav_depth += 1
        elif tag == "a" and self.nav_depth:
            self.nav_links += 1

    def handle_endtag(self, tag):
        if tag == "nav":
            self.nav_depth = max(0, self.nav_depth - 1)


class TestDataContract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = load_data()

    def test_vp01_categories_are_exactly_six_verbatim(self):
        self.assertEqual(self.data["categories"], CATEGORIES)
        self.assertEqual(len(set(self.data["categories"])), 6)

    def test_vp01_measure_type_matches_existing_dictionary(self):
        measure = self.data["meta"]["measure_type"]
        self.assertIn(measure, MEASURE_TYPES)
        self.assertIn(measure, MEASURE_LABELS)
        self.assertEqual(set(self.data["trace"].keys()) & {"measure_type"}, {"measure_type"})
        self.assertEqual(self.data["trace"]["measure_type"], measure)

    def test_vp01_model_ids_unique_and_ownership_unique(self):
        models = self.data["models"]
        ids = [m["model_id"] for m in models]
        self.assertEqual(len(ids), len(set(ids)))
        makers = {m["name"] for m in self.data["makers"]}
        for m in models:
            self.assertIn(m["category"], CATEGORIES)
            self.assertIn(m["maker"], makers)
            self.assertTrue(m["name"])
        self.assertEqual(len(makers), len(self.data["makers"]))

    def test_vp02_sales_facts_are_valid_and_single_measure(self):
        seen = set()
        for fact in self.data["sales"]:
            self.assertRegex(fact["month"], r"^\d{4}-(0[1-9]|1[0-2])$")
            self.assertIsInstance(fact["volume"], (int, float))
            self.assertGreaterEqual(fact["volume"], 0)
            self.assertEqual(fact["measure_type"], self.data["meta"]["measure_type"])
            key = (fact["model_id"], fact["month"])
            self.assertNotIn(key, seen)
            seen.add(key)
        self.assertIn(self.data["meta"]["measure_type"], MEASURE_TYPES)

    def test_vp02_missing_month_is_absent_not_zero_filled(self):
        facts = {(f["model_id"], f["month"]): f["volume"] for f in self.data["sales"]}
        self.assertNotIn(("sample-d3", "2026-07"), facts)  # 显式缺失，不以 0 填充
        self.assertIn(("sample-d3", "2026-06"), facts)
        self.assertIn(("sample-d3", "2026-08"), facts)
        self.assertFalse(any(v == 0 for v in facts.values()))

    def test_vp03_forecast_points_contract(self):
        history_last = {}
        for fact in self.data["sales"]:
            mid = fact["model_id"]
            history_last[mid] = max(history_last.get(mid, fact["month"]), fact["month"])
        self.assertTrue(self.data["forecasts"])
        for mid, entry in self.data["forecasts"].items():
            self.assertIn(mid, {m["model_id"] for m in self.data["models"]})
            self.assertEqual(entry["measure_type"], self.data["meta"]["measure_type"])
            points = entry["points"]
            self.assertEqual(len(points), 12, mid)
            first = month_index(history_last[mid]) + 1
            for i, point in enumerate(points):
                self.assertEqual(point["month"], month_at(first + i), mid)
                self.assertIsInstance(point["value"], (int, float))
                self.assertGreaterEqual(point["value"], 0)

    def test_vp03_insufficient_cases_have_no_fabricated_forecast(self):
        # 短历史与历史中断两个用例刻意不预置预测结果
        self.assertNotIn("sample-b3", self.data["forecasts"])
        self.assertNotIn("sample-d3", self.data["forecasts"])
        self.assertEqual(len(self.data["forecasts"]), 10)

    def test_vp03_trace_minimum_fields(self):
        for key in ("data_version", "method_version", "parameters_snapshot",
                    "measure_type", "generated_at"):
            self.assertTrue(self.data["trace"].get(key), key)

    def test_sample_data_is_prominently_labeled(self):
        meta = self.data["meta"]
        self.assertEqual(meta["source_kind"], "sample")
        self.assertIn("样例", meta["source_note"])
        self.assertIn("非真实市场统计", meta["source_note"])
        self.assertTrue(meta["data_version"].startswith("sample-"))
        # 占位厂商标识，不编造真实厂商清单
        for maker in self.data["makers"]:
            self.assertTrue(maker["name"].startswith("示例厂商"))
        for model in self.data["models"]:
            self.assertTrue(model["name"].startswith("示例车型"))


class TestPageSkeleton(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = (WEB / "index.html").read_text(encoding="utf-8")
        cls.css = (WEB / "assets" / "report.css").read_text(encoding="utf-8")
        cls.js = (WEB / "assets" / "report.js").read_text(encoding="utf-8")
        parser = StructureParser()
        parser.feed(cls.html)
        cls.parser = parser

    def test_vp11_language_landmarks_and_headings(self):
        self.assertIn('lang="zh-CN"', self.html)
        for tag in ("header", "nav", "main", "footer"):
            self.assertIn(tag, self.parser.tags)
        self.assertEqual(self.parser.tags.count("h1"), 1)
        self.assertEqual(self.parser.tags.count("h2"), 5)
        self.assertEqual(
            {t for t, _ in self.parser.attrs_by_tag if t == "section"},
            {"section"}
        )
        self.assertEqual(self.parser.tags.count("section"), 5)

    def test_vp05_single_page_three_anchors_no_extra_pages(self):
        self.assertLessEqual(self.parser.nav_links, 3)
        anchors = [a.get("href", "") for t, a in self.parser.attrs_by_tag
                   if t == "a" and a.get("href", "").startswith("#")]
        self.assertTrue(all(href[1:] in self.parser.ids for href in anchors))
        # 5 个区段都有锚点目标 id；顶部导航只取其中 ≤3 个（V6）
        for section in ("hero", "categories", "makers", "sales", "forecast"):
            self.assertIn(section, self.parser.ids)
        self.assertEqual(len([h for h in anchors if h != "#main"]), 3)
        self.assertEqual(self.html.count("<html"), 1)
        for forbidden in ("<form", "type=\"checkbox\"", "type=\"submit\"", "iframe", "<aside"):
            self.assertNotIn(forbidden, self.html)

    def test_vp13_figures_and_equivalent_tables(self):
        figures = [a for t, a in self.parser.attrs_by_tag if t == "figure"]
        self.assertEqual(len(figures), 3)
        for fig in figures:
            self.assertEqual(fig.get("role"), "img")
            self.assertTrue(fig.get("aria-label"))
            self.assertIn(fig.get("aria-describedby"), self.parser.ids)
        for tid in ("hero-table", "sales-table", "forecast-table"):
            self.assertIn(tid, self.parser.ids)
        self.assertIn('role="status"', self.html)
        self.assertIn('aria-live="polite"', self.html)
        self.assertIn('role="radiogroup"', self.html)
        self.assertIn('aria-pressed', self.js)

    def test_vp14_vp15_responsive_and_motion(self):
        self.assertIn("prefers-reduced-motion", self.css)
        self.assertIn("focus-visible", self.css)
        self.assertIn("viewBox", self.html)
        self.assertIn("width: 100%", self.css)
        self.assertIn("overflow-x: auto", self.css)
        self.assertIn("overflow-x: hidden", self.css)
        self.assertIn("@media (max-width: 640px)", self.css)

    def test_vp16_no_assets_no_cdns_no_build_steps(self):
        for forbidden in ("http://", "https://", "cdn.", "apple.com", "logo", "<img"):
            self.assertNotIn(forbidden, self.html.lower())
        self.assertNotIn("https://", self.css)
        self.assertNotIn("https://", self.js)
        self.assertIn("预测 ≠ 目标", self.html)
        self.assertIn("样例数据", self.html)
        for forbidden in ("精度", "WAPE 阈值"):
            self.assertNotIn("优于基线", self.html)

    def test_contract_boundaries_present_in_script(self):
        for token in ("validateContract", "loadData", "getForecast", "deriveSalesView",
                      "applyBoundaryGuard", "renderTable", "assertSameMeasure",
                      "data/carsell.sample.json"):
            self.assertIn(token, self.js)
        self.assertIn("aria-describedby", self.html)


if __name__ == "__main__":
    unittest.main()
