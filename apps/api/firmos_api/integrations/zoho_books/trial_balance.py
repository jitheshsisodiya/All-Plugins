"""Trial balance from Zoho Books' chart of accounts.

Zoho's Books v3 API has no trial-balance or reports endpoint in its OpenAPI spec. The chart of
accounts, asked for with showbalance=true, gives each account's current balance, so a trial
balance as at the moment of reading can be built from it.

Two things the spec does not say, so this module tests both readings and keeps only one that balances:
  * the sign of current_balance: positive on the account's natural side, or positive = debit;
  * whether a parent account's balance already includes its sub-accounts (counting both would double it).
If no reading balances, or two readings balance with different results, the result says so and is
not to be used without review."""
from __future__ import annotations

from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

# account_type values from the spec, sorted by the side a positive balance normally sits on.
DEBIT_SIDE = frozenset({
    "other_asset", "other_current_asset", "cash", "bank", "fixed_asset", "accounts_receivable",
    "stock", "payment_clearing", "input_tax", "intangible_asset", "non_current_asset",
    "deferred_tax_asset", "expense", "cost_of_goods_sold", "other_expense",
})
CREDIT_SIDE = frozenset({
    "other_current_liability", "credit_card", "long_term_liability", "other_liability",
    "accounts_payable", "overseas_tax_payable", "output_tax", "non_current_liability",
    "deferred_tax_liability", "equity", "income", "other_income",
})

NATURAL_SIDE = "natural-side"      # positive = the account's normal side
DEBIT_POSITIVE = "debit-positive"  # positive = debit, whatever the account type


@dataclass
class Row:
    account_id: str
    account_code: str
    account_name: str
    account_type: str
    debit: int   # paise
    credit: int  # paise


@dataclass
class Reading:
    sign: str
    parents: str  # "included" or "sub-accounts only"
    rows: list[Row]
    debit: int
    credit: int

    @property
    def difference(self) -> int:
        return self.debit - self.credit


@dataclass
class TrialBalance:
    status: str  # "balanced", "ambiguous", "not-balanced", "empty"
    rows: list[Row]
    debit: int
    credit: int
    sign: str | None
    parents: str | None
    accounts_read: int
    zero_balance: int
    unknown_types: list[str] = field(default_factory=list)
    unreadable: list[str] = field(default_factory=list)
    readings: list[dict] = field(default_factory=list)

    @property
    def difference(self) -> int:
        return self.debit - self.credit


def paise(value) -> int | None:
    if value is None or value == "":
        return 0
    try:
        return int((Decimal(str(value)) * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    except (InvalidOperation, ValueError):
        return None


def _reading(accounts: list[dict], amounts: dict[str, int], sign: str, leaf_only: bool) -> Reading:
    rows: list[Row] = []
    for a in accounts:
        aid = str(a.get("account_id", ""))
        amount = amounts.get(aid, 0)
        if amount == 0 or (leaf_only and a.get("is_child_present")):
            continue
        typ = str(a.get("account_type", ""))
        debit_positive = amount if sign == DEBIT_POSITIVE or typ in DEBIT_SIDE else -amount
        rows.append(Row(aid, str(a.get("account_code") or ""), str(a.get("account_name") or ""), typ,
                        max(debit_positive, 0), max(-debit_positive, 0)))
    return Reading(sign, "sub-accounts only" if leaf_only else "included", rows,
                   sum(r.debit for r in rows), sum(r.credit for r in rows))


def _same(a: Reading, b: Reading) -> bool:
    key = lambda r: (r.account_id, r.debit, r.credit)  # noqa: E731
    return sorted(map(key, a.rows)) == sorted(map(key, b.rows))


def build(accounts: list[dict]) -> TrialBalance:
    amounts: dict[str, int] = {}
    unreadable: list[str] = []
    unknown: set[str] = set()
    for a in accounts:
        value = paise(a.get("current_balance"))
        if value is None:
            unreadable.append(str(a.get("account_name") or a.get("account_id")))
            continue
        amounts[str(a.get("account_id", ""))] = value
        typ = str(a.get("account_type", ""))
        if value and typ not in DEBIT_SIDE and typ not in CREDIT_SIDE:
            unknown.add(typ or "(blank)")
    zero = sum(1 for v in amounts.values() if v == 0)
    base = dict(accounts_read=len(accounts), zero_balance=zero,
                unknown_types=sorted(unknown), unreadable=unreadable)

    if not any(amounts.values()):
        return TrialBalance("empty", [], 0, 0, None, None, **base)

    has_parents = any(a.get("is_child_present") for a in accounts)
    readings = [_reading(accounts, amounts, sign, leaf)
                for sign in (NATURAL_SIDE, DEBIT_POSITIVE)
                for leaf in ((False, True) if has_parents else (False,))]
    summary = [{"sign": r.sign, "parents": r.parents, "debit": r.debit, "credit": r.credit,
                "difference": r.difference} for r in readings]
    balanced = [r for r in readings if r.difference == 0]
    distinct: list[Reading] = []
    for r in balanced:
        if not any(_same(r, d) for d in distinct):
            distinct.append(r)

    if unknown or unreadable:
        # An account we cannot place makes any "balanced" result luck. Show the first reading for review.
        r = readings[0]
        return TrialBalance("not-balanced" if not distinct else "ambiguous", r.rows, r.debit, r.credit,
                            None, None, readings=summary, **base)
    if len(distinct) == 1:
        r = distinct[0]
        return TrialBalance("balanced", r.rows, r.debit, r.credit, r.sign, r.parents, readings=summary, **base)
    r = (distinct or readings)[0]
    return TrialBalance("ambiguous" if distinct else "not-balanced", r.rows, r.debit, r.credit,
                        None, None, readings=summary, **base)
