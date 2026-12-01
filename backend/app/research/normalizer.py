"""Data normalization, validation, deduplication, and unit/sentiment parsing."""

from __future__ import annotations

import math
import re
from typing import Any, Literal, Optional

from app.research.schemas import IntegrationResult, ModuleResult, ModuleStatus

SentimentLabel = Literal["negative", "neutral", "positive"]

SENTIMENT_CATEGORY_LABELS: dict[SentimentLabel, str] = {
    "negative": "Negative (1-2 stars)",
    "neutral": "Neutral (3 stars)",
    "positive": "Positive (4-5 stars)",
}

_UNIT_PATTERN = re.compile(
    r"(?P<qty>\d+(?:\.\d+)?)\s*(?P<unit>kg|g|gm|gms|grams?|l|ltr|litres?|liters?|ml|pcs|pieces?|units?|pack)\b",
    re.IGNORECASE,
)
_COUNT_PATTERN = re.compile(r"^\s*(?P<num>\d+(?:,\d+)*(?:\.\d+)?)\s*(?P<suffix>[km]?)\s*$", re.IGNORECASE)

_CITY_ALIASES: dict[str, tuple[str, ...]] = {
    "bengaluru": ("bengaluru", "bangalore"),
    "bangalore": ("bangalore", "bengaluru"),
    "mumbai": ("mumbai", "bombay"),
    "kolkata": ("kolkata", "calcutta"),
    "chennai": ("chennai", "madras"),
    "new delhi": ("new delhi", "delhi"),
    "delhi": ("delhi", "new delhi"),
    "gurugram": ("gurugram", "gurgaon"),
    "gurgaon": ("gurgaon", "gurugram"),
}


def city_matches_text(target_city: str, text: Any) -> bool:
    """Return True if text mentions the target city (or known city alias)."""
    city_token = str(target_city or "").split(",")[0].strip().lower()
    if not city_token:
        return False
    haystack = str(text or "").lower()
    if not haystack:
        return False
    aliases = _CITY_ALIASES.get(city_token, (city_token,))
    return any(re.search(rf"\b{re.escape(alias)}\b", haystack) for alias in aliases)


def extract_valid_coordinates(
    source: Any,
) -> tuple[Optional[float], Optional[float]]:
    """Extract and validate (latitude, longitude) from dict or gps_coordinates."""
    if not isinstance(source, dict):
        return None, None

    gps = source.get("gps_coordinates")
    raw_lat = source.get("latitude")
    raw_lon = source.get("longitude")
    if (raw_lat is None or raw_lon is None) and isinstance(gps, dict):
        raw_lat = gps.get("latitude") if gps.get("latitude") is not None else gps.get("lat")
        raw_lon = gps.get("longitude") if gps.get("longitude") is not None else gps.get("lng")

    if (
        isinstance(raw_lat, (int, float))
        and isinstance(raw_lon, (int, float))
        and not isinstance(raw_lat, bool)
        and not isinstance(raw_lon, bool)
    ):
        lat = float(raw_lat)
        lon = float(raw_lon)
        if (
            math.isfinite(lat)
            and math.isfinite(lon)
            and -90.0 <= lat <= 90.0
            and -180.0 <= lon <= 180.0
            and not (lat == 0.0 and lon == 0.0)
        ):
            return round(lat, 6), round(lon, 6)
    return None, None


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in kilometers between two coordinates."""
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def parse_price(value: Any) -> Optional[float]:
    """Parse INR price strings/numbers; return None when missing or <= 0."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        val = float(value)
        return round(val, 2) if math.isfinite(val) and val > 0 else None
    if isinstance(value, str):
        cleaned = re.sub(r"[^\d.]", "", value.replace(",", ""))
        if not cleaned:
            return None
        try:
            val = float(cleaned)
        except ValueError:
            return None
        return round(val, 2) if math.isfinite(val) and val > 0 else None
    return None


def parse_rating(value: Any) -> Optional[float]:
    """Parse review/place rating strictly within [1.0, 5.0]; return None otherwise."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        val = float(value)
    elif isinstance(value, str):
        match = re.search(r"\d+(?:\.\d+)?", value.strip())
        if not match:
            return None
        val = float(match.group(0))
    else:
        return None
    if not math.isfinite(val) or val < 1.0 or val > 5.0:
        return None
    return round(val, 2)


def parse_count(value: Any) -> Optional[int]:
    """Parse integer/short-scale counts like '1.2K', '1,250', or 45; return None if invalid."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        val = float(value)
        return int(round(val)) if math.isfinite(val) and val >= 0 else None
    if isinstance(value, str):
        match = _COUNT_PATTERN.match(value)
        if not match:
            return None
        num = float(match.group("num").replace(",", ""))
        suffix = match.group("suffix").lower()
        multiplier = 1_000 if suffix == "k" else 1_000_000 if suffix == "m" else 1
        result = num * multiplier
        return int(round(result)) if math.isfinite(result) and result >= 0 else None
    return None


def parse_unit(unit_text: Any) -> dict[str, Any]:
    """Normalize pack weights/volumes (kg->g, L->ml) for cross-platform comparison."""
    if not isinstance(unit_text, str) or not unit_text.strip():
        return {"normalized_quantity": None, "normalized_unit": None}

    match = _UNIT_PATTERN.search(unit_text.strip())
    if not match:
        return {"normalized_quantity": None, "normalized_unit": None}

    qty = float(match.group("qty"))
    raw_unit = match.group("unit").lower()
    if raw_unit == "kg":
        return {"normalized_quantity": round(qty * 1000.0, 2), "normalized_unit": "g"}
    if raw_unit.startswith("g"):
        return {"normalized_quantity": round(qty, 2), "normalized_unit": "g"}
    if raw_unit in ("l", "ltr") or raw_unit.startswith("liter") or raw_unit.startswith("litre"):
        return {"normalized_quantity": round(qty * 1000.0, 2), "normalized_unit": "ml"}
    if raw_unit == "ml":
        return {"normalized_quantity": round(qty, 2), "normalized_unit": "ml"}
    return {"normalized_quantity": round(qty, 2), "normalized_unit": "count"}


def classify_review_rating(rating: Any) -> Optional[SentimentLabel]:
    """Classify a 1-5 review rating as negative (<=2.5), neutral (<3.5), or positive."""
    val = parse_rating(rating)
    if val is None:
        return None
    if val <= 2.5:
        return "negative"
    if val < 3.5:
        return "neutral"
    return "positive"


def summarize_review_sentiment(items: list[Any]) -> dict[str, Any]:
    """Compute sentiment buckets and negative_sentiment_ratio from review items."""
    negative_reviews = 0
    neutral_reviews = 0
    positive_reviews = 0
    rated_reviews = 0

    for item in items:
        if not isinstance(item, dict):
            continue
        label = classify_review_rating(item.get("rating"))
        if label is None:
            continue
        rated_reviews += 1
        if label == "negative":
            negative_reviews += 1
        elif label == "neutral":
            neutral_reviews += 1
        else:
            positive_reviews += 1

    negative_ratio = (
        round(negative_reviews / rated_reviews, 4) if rated_reviews > 0 else None
    )
    return {
        "negative_reviews": negative_reviews,
        "neutral_reviews": neutral_reviews,
        "positive_reviews": positive_reviews,
        "rated_total": rated_reviews,
        "pain_point_count": negative_reviews,
        "negative_sentiment_ratio": negative_ratio,
        "sentiment_breakdown": {
            "negative": negative_reviews,
            "neutral": neutral_reviews,
            "positive": positive_reviews,
            "rated_total": rated_reviews,
        },
    }


def _deduplicate_dicts(
    items: list[Any],
    key_fn: Any,
) -> list[dict[str, Any]]:
    """Deduplicate dict entries preserving original order."""
    seen: set[str] = set()
    unique: list[dict[str, Any]] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        dedup_key = key_fn(item)
        if dedup_key and dedup_key in seen:
            continue
        if dedup_key:
            seen.add(dedup_key)
        unique.append(item)
    return unique


def _normalize_product_payload(payload: dict[str, Any]) -> dict[str, Any]:
    """Normalize prices, currency, pack units, stock flags, and deduplicate SKUs."""
    raw_items = payload.get("items")
    if not isinstance(raw_items, list):
        raw_items = payload.get("products")
    if not isinstance(raw_items, list):
        return payload

    deduped = _deduplicate_dicts(
        raw_items,
        lambda p: str(
            p.get("product_id")
            or f"{str(p.get('name') or p.get('title') or '').strip().lower()}|"
            f"{str(p.get('brand') or '').strip().lower()}|"
            f"{str(p.get('unit') or p.get('quantity') or '').strip().lower()}"
        ),
    )

    normalized_items: list[dict[str, Any]] = []
    prices: list[float] = []
    brands: set[str] = set()
    out_of_stock = 0

    for item in deduped:
        updated = dict(item)
        price = parse_price(updated.get("price") or updated.get("offer_price") or updated.get("sale_price"))
        mrp = parse_price(updated.get("mrp"))
        if price is None and mrp is not None:
            price = mrp
        updated["price"] = price
        updated["mrp"] = mrp
        updated["currency"] = "INR"

        unit_raw = updated.get("unit") or updated.get("quantity")
        unit_info = parse_unit(unit_raw)
        updated["normalized_quantity"] = unit_info["normalized_quantity"]
        updated["normalized_unit"] = unit_info["normalized_unit"]

        in_stock = updated.get("in_stock")
        if updated.get("inventory") == 0:
            in_stock = False
            updated["in_stock"] = False
        if in_stock is False:
            out_of_stock += 1

        if price is not None:
            prices.append(price)
        brand = str(updated.get("brand") or "").strip()
        if brand:
            brands.add(brand.lower())

        rating = parse_rating(updated.get("rating"))
        if "rating" in updated:
            updated["rating"] = rating

        normalized_items.append(updated)

    result = dict(payload)
    result["items"] = normalized_items
    result["average_price"] = round(sum(prices) / len(prices), 2) if prices else None
    result["unique_brand_count"] = len(brands)
    result["out_of_stock_ratio"] = (
        round(out_of_stock / len(normalized_items), 4) if normalized_items else None
    )
    return result


def _normalize_competitor_payload(payload: dict[str, Any], module: str) -> dict[str, Any]:
    """Deduplicate competitors and compute bounded review-weighted average ratings."""
    raw_items = payload.get("items")
    if not isinstance(raw_items, list):
        return payload

    if module == "local_competition":
        deduped = _deduplicate_dicts(
            raw_items,
            lambda p: str(
                p.get("data_id")
                or p.get("place_id")
                or f"{str(p.get('title') or '').strip().lower()}|{str(p.get('address') or '').strip().lower()}"
            ),
        )
    else:
        deduped = _deduplicate_dicts(
            raw_items,
            lambda p: str(
                p.get("link")
                or f"{str(p.get('title') or '').strip().lower()}|{str(p.get('address') or '').strip().lower()}"
            ),
        )

    weighted_sum = 0.0
    total_weight = 0
    unweighted_ratings: list[float] = []

    normalized_items: list[dict[str, Any]] = []
    for item in deduped:
        updated = dict(item)
        rating = parse_rating(updated.get("rating"))
        reviews = parse_count(updated.get("reviews"))
        if "rating" in updated:
            updated["rating"] = rating
        if "reviews" in updated:
            updated["reviews"] = reviews

        if rating is not None:
            unweighted_ratings.append(rating)
            if reviews is not None and reviews > 0:
                weighted_sum += rating * reviews
                total_weight += reviews

        lat, lon = extract_valid_coordinates(updated)
        updated["latitude"] = lat
        updated["longitude"] = lon
        if lat is not None and lon is not None:
            updated["gps_coordinates"] = {"latitude": lat, "longitude": lon}
        else:
            updated["gps_coordinates"] = None

        normalized_items.append(updated)

    result = dict(payload)
    result["items"] = normalized_items
    if module == "local_competition":
        if total_weight > 0:
            result["average_rating"] = round(weighted_sum / total_weight, 2)
        elif unweighted_ratings:
            result["average_rating"] = round(
                sum(unweighted_ratings) / len(unweighted_ratings), 2
            )
        else:
            result["average_rating"] = None
    return result


def _normalize_customer_pain_payload(payload: dict[str, Any]) -> dict[str, Any]:
    """Normalize review items, deduplicate, and enforce <3-star negative classification."""
    raw_items = payload.get("items")
    if not isinstance(raw_items, list):
        raw_items = payload.get("reviews_results")
    if not isinstance(raw_items, list):
        return payload

    deduped = _deduplicate_dicts(
        raw_items,
        lambda r: str(
            r.get("review_id")
            or f"{str(r.get('place_title') or '').strip().lower()}|"
            f"{str(r.get('user') or '').strip().lower()}|"
            f"{str(r.get('date') or '').strip().lower()}|"
            f"{str(r.get('snippet') or r.get('text') or '').strip().lower()}"
        ),
    )

    normalized_items: list[dict[str, Any]] = []
    for item in deduped:
        updated = dict(item)
        rating = parse_rating(updated.get("rating"))
        if "rating" in updated:
            updated["rating"] = rating
        label = classify_review_rating(rating)
        if label is not None:
            updated["sentiment"] = label
            updated["category"] = SENTIMENT_CATEGORY_LABELS[label]
        elif "category" not in updated:
            updated["category"] = "Uncategorized"
        normalized_items.append(updated)

    summary = summarize_review_sentiment(normalized_items)
    result = dict(payload)
    result["items"] = normalized_items
    result["sentiment_breakdown"] = summary["sentiment_breakdown"]
    result["negative_reviews"] = summary["negative_reviews"]
    result["neutral_reviews"] = summary["neutral_reviews"]
    result["positive_reviews"] = summary["positive_reviews"]
    result["pain_point_count"] = summary["pain_point_count"]
    if summary["rated_total"] > 0:
        result["negative_sentiment_ratio"] = summary["negative_sentiment_ratio"]
    else:
        result["negative_sentiment_ratio"] = None
    return result


def _sanitize_value(value: Any, warnings: list[str], path: str = "root") -> Any:
    """Recursively sanitize JSON-like structures without assuming vendor schemas."""
    if isinstance(value, str):
        return value.strip()
    if isinstance(value, float):
        if not math.isfinite(value):
            warnings.append(f"Removed non-finite float at '{path}'.")
            return None
        return value
    if isinstance(value, list):
        cleaned_list = []
        for idx, item in enumerate(value):
            sanitized = _sanitize_value(item, warnings, f"{path}[{idx}]")
            if sanitized is not None and sanitized != "" and sanitized != {}:
                cleaned_list.append(sanitized)
        return cleaned_list
    if isinstance(value, dict):
        cleaned_dict: dict[str, Any] = {}
        for key, val in value.items():
            key_str = str(key).strip()
            if not key_str:
                continue
            sanitized = _sanitize_value(val, warnings, f"{path}.{key_str}")
            if sanitized is not None:
                cleaned_dict[key_str] = sanitized
        return cleaned_dict
    return value


def _count_records(payload: Any) -> int:
    """Estimate record count from sanitized dict/list payloads without schema assumptions."""
    if payload is None:
        return 0
    if isinstance(payload, list):
        return len(payload)
    if isinstance(payload, dict):
        for key in (
            "items",
            "results",
            "organic_results",
            "search_results",
            "reviews_results",
            "products",
            "timeline_data",
        ):
            if isinstance(payload.get(key), list):
                return len(payload[key])
        return len(payload)
    return 0


def normalize_integration_result(result: IntegrationResult) -> ModuleResult:
    """Validate and normalize an IntegrationResult into a ModuleResult."""
    warnings: list[str] = []

    if result.status == "not_configured":
        return ModuleResult(
            module=result.module,
            source=result.source,
            priority=result.priority,
            status=ModuleStatus.NOT_CONFIGURED,
            data_available=False,
            record_count=0,
            raw_data=None,
            normalized_data=None,
            validation_warnings=[],
            message=result.message,
            error=result.error,
            fetched_at=result.fetched_at,
        )

    if result.status == "failed":
        return ModuleResult(
            module=result.module,
            source=result.source,
            priority=result.priority,
            status=ModuleStatus.FAILED,
            data_available=False,
            record_count=0,
            raw_data=result.raw_data,
            normalized_data=None,
            validation_warnings=[],
            message=result.message,
            error=result.error or "Integration returned failed status.",
            fetched_at=result.fetched_at,
        )

    if result.status == "skipped":
        return ModuleResult(
            module=result.module,
            source=result.source,
            priority=result.priority,
            status=ModuleStatus.SKIPPED,
            data_available=False,
            record_count=0,
            raw_data=None,
            normalized_data=None,
            validation_warnings=[],
            message=result.message,
            error=result.error,
            fetched_at=result.fetched_at,
        )

    if result.raw_data is None:
        warnings.append("Integration succeeded but returned no raw_data payload.")
        return ModuleResult(
            module=result.module,
            source=result.source,
            priority=result.priority,
            status=ModuleStatus.COMPLETED,
            data_available=False,
            record_count=0,
            raw_data=None,
            normalized_data=None,
            validation_warnings=warnings,
            message="Completed with empty payload.",
            error=None,
            fetched_at=result.fetched_at,
        )

    if not isinstance(result.raw_data, (dict, list)):
        warnings.append(
            f"Unexpected raw_data type '{type(result.raw_data).__name__}'; expected dict or list."
        )
        return ModuleResult(
            module=result.module,
            source=result.source,
            priority=result.priority,
            status=ModuleStatus.FAILED,
            data_available=False,
            record_count=0,
            raw_data=None,
            normalized_data=None,
            validation_warnings=warnings,
            message="Payload failed structural validation.",
            error="Invalid payload type.",
            fetched_at=result.fetched_at,
        )

    sanitized = _sanitize_value(result.raw_data, warnings)
    payload_dict = sanitized if isinstance(sanitized, dict) else {"items": sanitized}
    if result.module == "customer_pain_analysis":
        payload_dict = _normalize_customer_pain_payload(payload_dict)
    elif result.module in ("product_intelligence", "cross_platform_intelligence"):
        payload_dict = _normalize_product_payload(payload_dict)
    elif result.module in ("competitor_discovery", "local_competition"):
        payload_dict = _normalize_competitor_payload(payload_dict, result.module)

    record_count = _count_records(payload_dict)
    data_available = record_count > 0

    if not data_available:
        warnings.append("Normalized payload contains zero records.")

    normalized_envelope: dict[str, Any] = {
        "module": result.module,
        "source": result.source,
        "data_present": data_available,
        "record_count": record_count,
        "payload": payload_dict,
    }

    return ModuleResult(
        module=result.module,
        source=result.source,
        priority=result.priority,
        status=ModuleStatus.COMPLETED,
        data_available=data_available,
        record_count=record_count,
        raw_data=result.raw_data,
        normalized_data=normalized_envelope,
        validation_warnings=warnings,
        message=result.message,
        error=None,
        fetched_at=result.fetched_at,
    )


def normalize_all_modules(
    results: dict[str, ModuleResult],
) -> dict[str, Any]:
    """Build a consolidated normalized summary across all executed research modules."""
    modules_payload: dict[str, Any] = {}
    available_modules: list[str] = []
    unconfigured_modules: list[str] = []
    failed_modules: list[str] = []
    warnings: list[str] = []

    for module_name, mod_result in results.items():
        if mod_result.data_available:
            available_modules.append(module_name)
        if mod_result.status == ModuleStatus.NOT_CONFIGURED:
            unconfigured_modules.append(module_name)
        elif mod_result.status == ModuleStatus.FAILED:
            failed_modules.append(module_name)

        for warning in mod_result.validation_warnings:
            warnings.append(f"{module_name}: {warning}")

        modules_payload[module_name] = {
            "source": mod_result.source,
            "priority": mod_result.priority,
            "status": mod_result.status.value,
            "data_available": mod_result.data_available,
            "record_count": mod_result.record_count,
            "normalized_data": mod_result.normalized_data,
            "validation_warnings": mod_result.validation_warnings,
            "error": mod_result.error,
        }

    return {
        "total_modules": len(results),
        "available_modules": available_modules,
        "unconfigured_modules": unconfigured_modules,
        "failed_modules": failed_modules,
        "validation_warnings": warnings,
        "modules": modules_payload,
    }
