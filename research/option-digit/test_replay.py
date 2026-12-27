import unittest
from replay import replay, metrics
class ReplayTests(unittest.TestCase):
    def test_no_lookahead(self):
        # At first target, hot is 5, cold is 1 (other absent digits tie at 1).
        # Actual first target 1 changes future counts only.
        # With historical digits 5,5,0, the absent digits start at 1.
        out=replay([5,5,0,1,5],3)
        self.assertEqual(out["fixed_5"],[0,1])
        self.assertEqual(out["most_frequent_1000"],[0,0]) # 5,0,1 tie -> 0
        self.assertEqual(out["least_frequent_1000"],[1,0])
    def test_payoff_drawdown(self):
        m=metrics([0,0,1,0,0],8.33)
        self.assertEqual(m["wins"],1)
        self.assertEqual(m["losses"],4)
        self.assertAlmostEqual(m["net_units"],3.33)
        self.assertEqual(m["max_drawdown_units"],2)
        self.assertEqual(m["longest_loss_run"],2)
if __name__=="__main__":unittest.main()
