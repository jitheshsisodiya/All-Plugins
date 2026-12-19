from firmos_api.integrations.zoho_books.trial_balance import DEBIT_POSITIVE, NATURAL_SIDE, build, paise

from .fake_zoho import NATURAL, account
from firmos_api.integrations.zoho_books.trial_balance import CREDIT_SIDE


def flip_to_debit_positive(accounts):
    return [{**a, "current_balance": -a["current_balance"] if a["account_type"] in CREDIT_SIDE else a["current_balance"]}
            for a in accounts]


def test_paise_rounds_half_up_and_rejects_text():
    assert paise(12500.5) == 1250050
    assert paise("0.005") == 1
    assert paise(None) == 0
    assert paise("abc") is None


def test_natural_side_balances():
    tb = build(NATURAL)
    assert tb.status == "balanced" and tb.sign == NATURAL_SIDE
    assert tb.debit == tb.credit == 205250050
    assert tb.zero_balance == 1 and len(tb.rows) == 10
    sales = next(r for r in tb.rows if r.account_name == "Sales")
    assert (sales.debit, sales.credit) == (0, 120000000)


def test_debit_positive_balances_and_gives_the_same_rows():
    tb = build(flip_to_debit_positive(NATURAL))
    assert tb.status == "balanced" and tb.sign == DEBIT_POSITIVE
    assert [(r.account_id, r.debit, r.credit) for r in tb.rows] == \
           [(r.account_id, r.debit, r.credit) for r in build(NATURAL).rows]


def test_negative_natural_balance_moves_to_the_other_side():
    accounts = NATURAL + [account("12", "Overdraft swing", "bank", -5000), account("13", "Misc income", "other_income", -5000)]
    tb = build(accounts)
    assert tb.status == "balanced"
    od = next(r for r in tb.rows if r.account_id == "12")
    assert (od.debit, od.credit) == (0, 500000)


def test_parent_that_rolls_up_children_is_left_out():
    accounts = NATURAL + [account("20", "Bank accounts", "bank", 845000 + 12500.50, parent=True)]
    tb = build(accounts)
    assert tb.status == "balanced" and tb.parents == "sub-accounts only"
    assert all(r.account_id != "20" for r in tb.rows)


def test_parent_with_zero_own_balance_is_not_ambiguous():
    tb = build(NATURAL + [account("20", "Bank accounts", "bank", 0, parent=True)])
    assert tb.status == "balanced" and tb.parents == "included"


def test_out_of_balance_is_reported_not_hidden():
    accounts = [dict(a) for a in NATURAL]
    accounts[0]["current_balance"] = 12600.50
    tb = build(accounts)
    assert tb.status == "not-balanced" and tb.sign is None
    assert tb.difference == 10000
    assert len(tb.readings) == 2


def test_unknown_account_type_is_never_called_balanced():
    tb = build(NATURAL + [account("30", "Mystery", "brand_new_type", 0.0), account("31", "Mystery 2", "brand_new_type", 100)])
    assert tb.status in ("not-balanced", "ambiguous") and tb.unknown_types == ["brand_new_type"]


def test_unreadable_balance_is_listed():
    tb = build(NATURAL + [account("32", "Broken", "cash", "n/a")])
    assert tb.unreadable == ["Broken"] and tb.status != "balanced"


def test_empty_chart():
    assert build([]).status == "empty"
    assert build([account("1", "Cash", "cash", 0)]).status == "empty"


def test_shape_seen_on_a_live_organisation():
    """Fictitious numbers in the shape a real Zoho Books (India) organisation showed on 19 Dec 2026:
    balances on the natural side, some debit-side accounts negative, parents at zero while their
    sub-accounts carry the balances (no roll-up)."""
    accounts = [
        account("p1", "Duties and Taxes", "other_current_liability", 0, parent=True),
        account("c1", "Output CGST", "other_current_liability", 9000, parent_account_id="p1"),
        account("c2", "Output SGST", "other_current_liability", 9000, parent_account_id="p1"),
        account("a1", "Advance Tax", "other_current_asset", -2500),
        account("a2", "Stock", "stock", 40000),
        account("a3", "Cash", "cash", 30500),
        account("e1", "Capital", "equity", 50000),
    ]
    tb = build(accounts)
    assert tb.status == "balanced" and tb.sign == NATURAL_SIDE and tb.parents == "included"
    adv = next(r for r in tb.rows if r.account_id == "a1")
    assert (adv.debit, adv.credit) == (0, 250000)
