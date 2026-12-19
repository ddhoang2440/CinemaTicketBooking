from __future__ import annotations

from dataclasses import dataclass

from config import seed_uuid
from generators.bookings import PaymentBlueprint


@dataclass(frozen=True)
class PaymentsData:
    payment_rows: list[tuple[object, ...]]
    refund_rows: list[tuple[object, ...]]


def generate_payments(blueprints: list[PaymentBlueprint]) -> PaymentsData:
    payment_rows: list[tuple[object, ...]] = []
    refund_rows: list[tuple[object, ...]] = []
    refund_seq = 1

    for bp in blueprints:
        provider_ref = (
            f"mock_py_{bp.payment_id[-12:]}" if bp.outcome != "pending_payment" else None
        )
        if bp.outcome == "confirmed":
            status = "succeeded"
            updated_at = bp.processed_at or bp.created_at
        elif bp.outcome == "refunded":
            status = "refunded"
            updated_at = bp.cancelled_at or bp.created_at
            refund_rows.append(
                (
                    seed_uuid("e00f", refund_seq),
                    bp.payment_id,
                    bp.booking_id,
                    bp.total_vnd,
                    "customer_cancelled",
                    "refunded",
                    f"pyseed-ref-{bp.payment_id}",
                    updated_at,
                    updated_at,
                    updated_at,
                )
            )
            refund_seq += 1
        elif bp.outcome in ("cancelled_nopay", "payment_failed"):
            status = "failed"
            updated_at = bp.processed_at or bp.created_at
        else:
            status = "initiated"
            updated_at = bp.created_at

        payment_rows.append(
            (
                bp.payment_id,
                bp.booking_id,
                "mock",
                provider_ref,
                status,
                bp.total_vnd,
                f"pyseed-pay-{bp.payment_id}",
                bp.processed_at,
                bp.created_at,
                updated_at,
            )
        )

    return PaymentsData(payment_rows=payment_rows, refund_rows=refund_rows)

