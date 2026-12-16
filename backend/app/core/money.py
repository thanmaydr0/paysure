from decimal import ROUND_HALF_UP, Decimal, localcontext

CENT = Decimal("0.01")
DECIMAL_PRECISION = 28


def quantize_money(amount: Decimal) -> Decimal:
    with localcontext() as context:
        context.prec = DECIMAL_PRECISION
        return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def to_money_str(amount: Decimal) -> str:
    return f"{quantize_money(amount):.2f}"
