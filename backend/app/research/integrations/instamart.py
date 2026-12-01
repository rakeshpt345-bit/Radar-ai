"""Scrapingdog Swiggy Instamart integration (Cross-platform Intelligence · P2)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional

from app.research.integrations.base import (
    build_failed_integration_result,
    build_placeholder_integration_result,
    fetch_scrapingdog_json,
    lookup_city_coordinates,
    resolve_api_key,
)
from app.research.normalizer import parse_price, parse_rating, parse_unit
from app.research.schemas import IntegrationResult, ResearchScope

ENDPOINT_URL: str = "https://api.scrapingdog.com/swiggy/instamart/search"


def fetch_instamart_data(
    scope: ResearchScope,
    api_key: Optional[str] = None,
) -> IntegrationResult:
    """Fetch deduplicated Swiggy Instamart product listings and INR prices."""
    resolved_key = resolve_api_key(api_key)
    if not resolved_key:
        return build_placeholder_integration_result(
            module="cross_platform_intelligence",
            source="scrapingdog_instamart",
            priority="P2",
            endpoint_url=ENDPOINT_URL,
            scope=scope,
            api_key="",
        )

    try:
        coords = lookup_city_coordinates(scope.target_city, resolved_key)
        if coords is None:
            raise RuntimeError(
                f"Could not resolve coordinates for city '{scope.target_city}'."
            )
        lat, lng = coords

        payload = fetch_scrapingdog_json(
            ENDPOINT_URL,
            {"query": scope.product_category, "lat": lat, "lng": lng},
            api_key=resolved_key,
        )
        if not isinstance(payload, dict):
            raise RuntimeError("Unexpected Instamart payload shape.")

        products = payload.get("products") or []
        items: list[dict[str, Any]] = []
        seen: set[str] = set()
        prices: list[float] = []
        brands: set[str] = set()
        out_of_stock = 0

        for prod in products:
            if not isinstance(prod, dict):
                continue
            dedup_key = str(
                prod.get("product_id")
                or f"{str(prod.get('name') or '').strip().lower()}|{str(prod.get('brand') or '').strip().lower()}|{str(prod.get('quantity') or '').strip().lower()}"
            )
            if dedup_key and dedup_key in seen:
                continue
            if dedup_key:
                seen.add(dedup_key)

            offer_price = parse_price(prod.get("offer_price"))
            sale_price = parse_price(prod.get("sale_price"))
            mrp = parse_price(prod.get("mrp"))
            price = offer_price if offer_price is not None else (
                sale_price if sale_price is not None else mrp
            )
            if price is not None:
                prices.append(price)

            brand = str(prod.get("brand") or "").strip()
            if brand:
                brands.add(brand.lower())
            in_stock = prod.get("in_stock")
            if prod.get("available") is False:
                in_stock = False
            if in_stock is False:
                out_of_stock += 1

            unit_info = parse_unit(prod.get("quantity"))
            items.append(
                {
                    "product_id": prod.get("product_id"),
                    "name": prod.get("name"),
                    "brand": prod.get("brand"),
                    "unit": prod.get("quantity"),
                    "normalized_quantity": unit_info["normalized_quantity"],
                    "normalized_unit": unit_info["normalized_unit"],
                    "currency": "INR",
                    "price": price,
                    "mrp": mrp,
                    "discount": prod.get("discount_percent") or prod.get("discount"),
                    "in_stock": in_stock,
                    "rating": parse_rating(prod.get("rating")),
                    "product_url": prod.get("product_url"),
                }
            )

        out_of_stock_ratio = round(out_of_stock / len(items), 4) if items else None
        avg_price = round(sum(prices) / len(prices), 2) if prices else None

        return IntegrationResult(
            module="cross_platform_intelligence",
            source="scrapingdog_instamart",
            priority="P2",
            status="success",
            is_placeholder=False,
            endpoint_configured=True,
            api_key_configured=True,
            raw_data={
                "query": scope.product_category,
                "location": {"city": scope.target_city, "lat": lat, "lng": lng},
                "data_status": "available" if items else "empty",
                "is_mock": False,
                "total_available": payload.get("total_available"),
                "out_of_stock_ratio": out_of_stock_ratio,
                "unique_brand_count": len(brands),
                "average_price": avg_price,
                "items": items,
            },
            message=f"Fetched {len(items)} deduplicated Swiggy Instamart product listings.",
            error=None,
            fetched_at=datetime.now(timezone.utc).isoformat(),
        )
    except Exception as exc:  # noqa: BLE001
        return build_failed_integration_result(
            module="cross_platform_intelligence",
            source="scrapingdog_instamart",
            priority="P2",
            endpoint_url=ENDPOINT_URL,
            error=str(exc),
        )
