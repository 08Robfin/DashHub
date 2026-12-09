"""Activity session and privacy contracts; no real user data."""
import importlib.util
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace

folder = Path(__file__).resolve().parents[1] / "plugins" / "activity"
spec = importlib.util.spec_from_file_location("test_activity_pkg", folder / "plugin.py",
                                             submodule_search_locations=[str(folder)])
module = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = module
spec.loader.exec_module(module)
from test_activity_pkg.sessions import Timeline  # noqa: E402


class Sessions(unittest.TestCase):
    def setUp(self):
        self.timeline = Timeline()
        self.editor = {"app": "VS Code", "category": "development", "editor": "VS Code", "language": "Python"}
        self.game = {"app": "Fixture", "category": "gaming", "game": "Fixture"}

    def test_checkpoints_extend_same_row_and_focus_change_opens_another(self):
        t = self.timeline
        t.observe(100, self.editor)
        t.observe(105, self.editor)
        first = t.pending()[0]
        self.assertEqual((first.start, first.end), (100, 105))
        t.ack()
        t.observe(120, self.game)
        self.assertEqual([(r.id, r.end) for r in t.pending()], [(first.id, 120)])
        t.ack()
        t.observe(125, self.game)
        self.assertNotEqual(t.pending()[0].id, first.id)

    def test_sleep_counts_neither_idle_nor_active(self):
        t = self.timeline
        t.observe(100, self.editor)
        t.observe(105, self.editor)
        t.observe(1000, self.editor, interrupted=True)
        t.observe(1005, self.editor)
        self.assertEqual([(r.start, r.end) for r in t.pending()], [(100, 105), (1000, 1005)])

    def test_idle_clipping_and_no_attribution_during_idle(self):
        t = self.timeline
        t.observe(100, self.editor)
        t.observe(106, self.editor, idle_for=2)
        t.observe(110, self.game, idle_for=6)
        t.observe(111, self.game)
        t.observe(112, self.game)
        self.assertEqual([(r.kind, r.start, r.end, r.app) for r in t.pending()],
                         [("active", 100, 104, "VS Code"), ("idle", 104, 111, ""), ("active", 111, 112, "Fixture")])

    def test_exclusion_and_pause_leave_no_identifying_sessions(self):
        t = self.timeline
        t.observe(100, self.editor)
        t.observe(105, None)
        t.observe(700, None)
        t.observe(702, self.game)
        t.stop()
        self.assertEqual([(r.app, r.end) for r in t.pending()], [("VS Code", 105)])

    def test_unknown_capability_does_not_create_idle(self):
        t = self.timeline
        t.observe(100, None)
        t.observe(105, None)
        self.assertEqual(t.pending(), [])

    def test_clock_reversal_does_not_create_negative_rows(self):
        t = self.timeline
        t.observe(100, self.editor)
        t.observe(104, self.editor)
        t.observe(90, self.editor)
        t.observe(92, self.editor)
        self.assertEqual([(r.start, r.end) for r in t.pending()], [(100, 104), (90, 92)])


class Privacy(unittest.TestCase):
    def test_opt_in_and_no_storage_open_on_construction(self):
        extension = module.Activity(SimpleNamespace(), folder)
        self.assertTrue(extension.opt_in)
        self.assertTrue(extension.private_storage)
        self.assertNotIn("storage", vars(extension))

    def test_anonymous_summary_does_not_return_labels_timeline_or_filters(self):
        inp = {"screen": 123, "gaming": 15, "current": {"app": "private", "project": "private"},
               "applications": [{"label": "private", "value": 123}], "timeline": [{"app": "private"}],
               "previous": {"screen": 30, "private": "private"}, "history": [{"label": "private"}]}
        out = module.anonymous_metrics(inp)
        self.assertEqual(out["screen"], 123)
        self.assertEqual(out["gaming"], 15)
        self.assertNotIn("private", str(out))

    def test_remote_requires_pairing_and_explicit_opt_in(self):
        req = SimpleNamespace(remote="192.168.1.21", app={"settings": {"casts": [], "clients": []}})
        self.assertFalse(module.may_read_summary(req, "summary"))
        req.app["settings"]["clients"] = [{"ip": req.remote, "can": "view"}]
        self.assertFalse(module.may_read_summary(req, "local"))
        self.assertTrue(module.may_read_summary(req, "summary"))


if __name__ == "__main__":
    unittest.main()
