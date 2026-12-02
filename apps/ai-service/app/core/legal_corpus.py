"""
Dual Legal Knowledge Base Architecture Core Governance & Classification.

Enforces hard legal and physical separation between:
  - ACADEMIC_NON_COMMERCIAL: Non-commercial academic/research datasets (e.g., Kaggle CC BY-NC-SA 4.0)
    and unreviewed historical sources pending formal commercial permission.
  - COMMERCIAL_ELIGIBLE: Strictly vetted sources with documented commercial usage rights
    or verified public-domain permission evidence. Fails closed and never falls back to academic data.
"""

from contextvars import ContextVar, Token
from datetime import datetime, timezone
import re
from typing import Any, Dict, List, Optional, Tuple


CORPUS_ACADEMIC = "ACADEMIC_NON_COMMERCIAL"
CORPUS_COMMERCIAL = "COMMERCIAL_ELIGIBLE"
VALID_CORPUS_IDS: Tuple[str, ...] = (CORPUS_ACADEMIC, CORPUS_COMMERCIAL)

active_legal_corpus_var: ContextVar[Optional[str]] = ContextVar("nyaya_active_legal_corpus", default=None)

CORPUS_ALIAS_MAP: Dict[str, str] = {
    "academic": CORPUS_ACADEMIC,
    "academic_non_commercial": CORPUS_ACADEMIC,
    "non_commercial": CORPUS_ACADEMIC,
    "non-commercial": CORPUS_ACADEMIC,
    "commercial": CORPUS_COMMERCIAL,
    "commercial_eligible": CORPUS_COMMERCIAL,
}

LICENSE_STATUS_COMMERCIAL_ALLOWED = "COMMERCIAL_ALLOWED_VERIFIED"
LICENSE_STATUS_PUBLIC_DOMAIN = "PUBLIC_DOMAIN_VERIFIED"
LICENSE_STATUS_NON_COMMERCIAL = "NON_COMMERCIAL_ONLY"
LICENSE_STATUS_REVIEW_REQUIRED = "REVIEW_REQUIRED"
LICENSE_STATUS_NOT_APPROVED = "NOT_APPROVED"

VALID_LICENSE_STATUSES: Tuple[str, ...] = (
    LICENSE_STATUS_COMMERCIAL_ALLOWED,
    LICENSE_STATUS_PUBLIC_DOMAIN,
    LICENSE_STATUS_NON_COMMERCIAL,
    LICENSE_STATUS_REVIEW_REQUIRED,
    LICENSE_STATUS_NOT_APPROVED,
)

COMMERCIAL_PERMITTED_LICENSE_STATUSES = {
    LICENSE_STATUS_COMMERCIAL_ALLOWED,
    LICENSE_STATUS_PUBLIC_DOMAIN,
}

# Physical collection isolation per corpus.
# COMMERCIAL_ELIGIBLE has zero legacy fallback to prevent accidental non-commercial leakage.
CORPUS_COLLECTIONS: Dict[str, Dict[str, str]] = {
    CORPUS_ACADEMIC: {
        "statutes": "academic_legal_statute_chunks",
        "judgments": "academic_legal_judgment_chunks",
        "qa": "academic_legal_qa_chunks",
    },
    CORPUS_COMMERCIAL: {
        "statutes": "commercial_legal_statute_chunks",
        "judgments": "commercial_legal_judgment_chunks",
        "qa": "commercial_legal_qa_chunks",
    },
}

LEGACY_TO_ACADEMIC_COLLECTIONS: Dict[str, str] = {
    "legal_statute_chunks": "academic_legal_statute_chunks",
    "legal_judgment_chunks": "academic_legal_judgment_chunks",
    "indic_legal_qa_chunks": "academic_legal_qa_chunks",
}

ACADEMIC_TO_LEGACY_FALLBACK: Dict[str, str] = {
    "academic_legal_statute_chunks": "legal_statute_chunks",
    "academic_legal_judgment_chunks": "legal_judgment_chunks",
    "academic_legal_qa_chunks": "indic_legal_qa_chunks",
}

NON_COMMERCIAL_LICENSE_PATTERNS = (
    re.compile(r"\bby-nc\b", re.IGNORECASE),
    re.compile(r"\bnon[-\s]?commercial\b", re.IGNORECASE),
    re.compile(r"\bcc0?.*nc\b", re.IGNORECASE),
)

SHARE_ALIKE_LICENSE_PATTERNS = (
    re.compile(r"\b-sa\b", re.IGNORECASE),
    re.compile(r"\bshare[-\s]?alike\b", re.IGNORECASE),
)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def normalize_corpus_id(
    raw: Optional[str],
    *,
    default_corpus: str = CORPUS_ACADEMIC,
    strict: bool = False,
) -> str:
    """
    Normalizes CLI or server-supplied corpus names to canonical CORPUS_ACADEMIC / CORPUS_COMMERCIAL.
    Rejects unknown values in strict mode.
    """
    if raw is None or not str(raw).strip():
        if strict:
            raise ValueError(f"Corpus must be specified ({', '.join(VALID_CORPUS_IDS)}).")
        return default_corpus if default_corpus in VALID_CORPUS_IDS else CORPUS_ACADEMIC
    key = str(raw).strip().lower().replace(" ", "_")
    mapped = CORPUS_ALIAS_MAP.get(key)
    if mapped in VALID_CORPUS_IDS:
        return mapped
    raise ValueError(
        f"Unsupported legal corpus '{raw}'. Allowed values: academic ({CORPUS_ACADEMIC}), commercial ({CORPUS_COMMERCIAL})."
    )


def set_active_corpus(corpus_id: Optional[str]) -> Token[Optional[str]]:
    from app.core.config import settings
    resolved = normalize_corpus_id(corpus_id, default_corpus=settings.NYAYA_DEPLOYMENT_CORPUS)
    return active_legal_corpus_var.set(resolved)


def reset_active_corpus(token: Token[Optional[str]]) -> None:
    active_legal_corpus_var.reset(token)


def get_active_corpus(explicit_corpus: Optional[str] = None) -> str:
    """
    Resolves the active corpus identity with strict precedence:
      1. Explicit server-side argument (`explicit_corpus`)
      2. Authenticated internal request ContextVar (`active_legal_corpus_var`)
      3. Server configuration (`settings.NYAYA_DEPLOYMENT_CORPUS`, defaulting to ACADEMIC_NON_COMMERCIAL)
    """
    if explicit_corpus is not None and str(explicit_corpus).strip():
        return normalize_corpus_id(explicit_corpus, strict=True)
    ctx_val = active_legal_corpus_var.get()
    if ctx_val:
        return normalize_corpus_id(ctx_val, strict=True)
    from app.core.config import settings
    return normalize_corpus_id(settings.NYAYA_DEPLOYMENT_CORPUS, default_corpus=CORPUS_ACADEMIC)


def get_collection_for_corpus(corpus_id: str, domain: str) -> str:
    """Returns the physically isolated Qdrant collection name for (corpus_id, domain)."""
    cid = normalize_corpus_id(corpus_id, strict=True)
    domain_key = domain.strip().lower()
    mapping = CORPUS_COLLECTIONS[cid]
    if domain_key not in mapping:
        raise ValueError(f"Unknown corpus domain '{domain}'. Expected one of: {sorted(mapping.keys())}")
    return mapping[domain_key]


def license_is_non_commercial(license_text: Optional[str]) -> bool:
    if not license_text:
        return False
    return any(pat.search(license_text) for pat in NON_COMMERCIAL_LICENSE_PATTERNS)


def license_is_share_alike(license_text: Optional[str]) -> bool:
    if not license_text:
        return False
    return any(pat.search(license_text) for pat in SHARE_ALIKE_LICENSE_PATTERNS)


def parse_license_name_and_version(license_text: Optional[str]) -> Tuple[Optional[str], Optional[str]]:
    raw = (license_text or "").strip()
    if not raw or raw.upper() == "MISSING":
        return None, None
    m = re.search(r"(\d+\.\d+(?:\.\d+)?)\s*$", raw)
    if m:
        return raw[: m.start()].strip(), m.group(1)
    return raw, None


def classify_source_record(record: Dict[str, Any]) -> Dict[str, Any]:
    """
    Deterministically classifies a dataset, document, or vector payload into explicit
    Phase 20 dual-corpus licence & eligibility metadata.

    Fail-closed guarantees:
      - Missing or unknown licence -> REVIEW_REQUIRED, never commercial-allowed.
      - Non-commercial licence (e.g., CC BY-NC-SA 4.0) -> NON_COMMERCIAL_ONLY.
      - Secondary IndicLegalQA (CC BY 4.0 with unverified underlying judgment rights) -> REVIEW_REQUIRED for commercial.
      - Historical seeds / existing statutes without verified commercial evidence -> REVIEW_REQUIRED.
      - PUBLIC_DOMAIN_VERIFIED / COMMERCIAL_ALLOWED_VERIFIED accepted ONLY with explicit permission evidence.
    """
    source_dataset = (
        record.get("source_dataset")
        or record.get("datasetId")
        or record.get("sourceDataset")
        or ""
    ).strip()
    raw_license = (
        record.get("source_license")
        or record.get("licenseId")
        or record.get("license_id")
        or record.get("licenseName")
        or ""
    ).strip()
    explicit_status = (record.get("license_status") or record.get("licenseStatus") or "").strip().upper()
    evidence_ref = (
        record.get("permission_evidence_ref")
        or record.get("permissionEvidenceRef")
        or record.get("approvalEvidenceRef")
        or ""
    ).strip() or None
    source_url = (
        record.get("source_url")
        or record.get("sourceUrl")
        or ""
    ).strip() or None
    source_name = (
        record.get("source_name")
        or record.get("sourceName")
        or record.get("datasetName")
        or record.get("act_name")
        or record.get("source_authority")
        or record.get("court")
        or source_dataset
        or "Unknown Legal Source"
    )

    license_name, license_version = parse_license_name_and_version(raw_license)
    share_alike = license_is_share_alike(raw_license) or bool(record.get("share_alike_required") or record.get("shareAlikeRequired"))
    attribution_required = bool(
        record.get("attribution_required")
        or record.get("attributionRequired")
        or ("CC BY" in raw_license.upper())
        or source_dataset in {"kaggle_sc_judgments", "indic_legal_qa"}
    )
    attribution_text = (
        record.get("attribution")
        or record.get("attribution_text")
        or record.get("attributionText")
        or ""
    ).strip() or None

    # 1. Explicit Non-Commercial / Kaggle SC Judgments -> NON_COMMERCIAL_ONLY
    if license_is_non_commercial(raw_license) or source_dataset == "kaggle_sc_judgments" or explicit_status == LICENSE_STATUS_NON_COMMERCIAL:
        return {
            "sourceDataset": source_dataset or "kaggle_sc_judgments",
            "sourceName": source_name,
            "sourceUrl": source_url,
            "licenseName": license_name or "CC BY-NC-SA",
            "licenseVersion": license_version or ("4.0" if "4.0" in raw_license or source_dataset == "kaggle_sc_judgments" else None),
            "licenseId": raw_license or "CC BY-NC-SA 4.0",
            "licenseStatus": LICENSE_STATUS_NON_COMMERCIAL,
            "commercialUseAllowed": False,
            "redistributionAllowed": False,
            "attributionRequired": True,
            "attributionText": attribution_text or "Indian Supreme Court Judgments compilation (CC BY-NC-SA 4.0 — non-commercial attribution & share-alike required).",
            "shareAlikeRequired": True if (share_alike or "SA" in (raw_license or "CC BY-NC-SA 4.0").upper()) else False,
            "permissionEvidenceRef": evidence_ref,
            "eligibleCorpora": [CORPUS_ACADEMIC],
            "assignedCorpus": CORPUS_ACADEMIC,
            "commercialBlockReason": "Licensed under CC BY-NC-SA 4.0 / Non-Commercial restrictions; commercial use prohibited without separate rights or public-domain re-sourcing.",
        }

    # 2. Explicitly rejected
    if explicit_status == LICENSE_STATUS_NOT_APPROVED:
        return {
            "sourceDataset": source_dataset or "unknown_source",
            "sourceName": source_name,
            "sourceUrl": source_url,
            "licenseName": license_name,
            "licenseVersion": license_version,
            "licenseId": raw_license or "UNSPECIFIED",
            "licenseStatus": LICENSE_STATUS_NOT_APPROVED,
            "commercialUseAllowed": False,
            "redistributionAllowed": False,
            "attributionRequired": attribution_required,
            "attributionText": attribution_text,
            "shareAlikeRequired": share_alike,
            "permissionEvidenceRef": evidence_ref,
            "eligibleCorpora": [CORPUS_ACADEMIC],
            "assignedCorpus": CORPUS_ACADEMIC,
            "commercialBlockReason": "Marked NOT_APPROVED for commercial deployment.",
        }

    # 3. IndicLegalQA (CC BY 4.0 with unverified underlying judgment commercial rights + secondary authority)
    if source_dataset == "indic_legal_qa":
        has_verified_commercial_review = (
            explicit_status in COMMERCIAL_PERMITTED_LICENSE_STATUSES
            and evidence_ref is not None
        )
        status_val = explicit_status if has_verified_commercial_review else LICENSE_STATUS_REVIEW_REQUIRED
        return {
            "sourceDataset": "indic_legal_qa",
            "sourceName": source_name or "IndicLegalQA",
            "sourceUrl": source_url or "https://huggingface.co/datasets/L-NLProc/IndicLegalQA",
            "licenseName": license_name or "CC BY",
            "licenseVersion": license_version or "4.0",
            "licenseId": raw_license or "CC BY 4.0",
            "licenseStatus": status_val,
            "commercialUseAllowed": has_verified_commercial_review,
            "redistributionAllowed": False,
            "attributionRequired": True,
            "attributionText": attribution_text or "IndicLegalQA Dataset (CC BY 4.0 — attribution required; secondary reference only).",
            "shareAlikeRequired": False,
            "permissionEvidenceRef": evidence_ref,
            "eligibleCorpora": [CORPUS_ACADEMIC, CORPUS_COMMERCIAL] if has_verified_commercial_review else [CORPUS_ACADEMIC],
            "assignedCorpus": CORPUS_COMMERCIAL if has_verified_commercial_review else CORPUS_ACADEMIC,
            "commercialBlockReason": None if has_verified_commercial_review else "CC BY 4.0 requires attribution & legal review of underlying referenced judgment rights before commercial deployment.",
        }

    # 4. Verified commercial / public-domain ONLY when license is present AND documented permission evidence exists
    if explicit_status in COMMERCIAL_PERMITTED_LICENSE_STATUSES:
        if evidence_ref and raw_license and raw_license.upper() != "MISSING":
            return {
                "sourceDataset": source_dataset or "verified_commercial_source",
                "sourceName": source_name,
                "sourceUrl": source_url,
                "licenseName": license_name or raw_license,
                "licenseVersion": license_version,
                "licenseId": raw_license,
                "licenseStatus": explicit_status,
                "commercialUseAllowed": True,
                "redistributionAllowed": bool(record.get("redistribution_allowed") or record.get("redistributionAllowed")),
                "attributionRequired": attribution_required,
                "attributionText": attribution_text,
                "shareAlikeRequired": share_alike,
                "permissionEvidenceRef": evidence_ref,
                "eligibleCorpora": [CORPUS_ACADEMIC, CORPUS_COMMERCIAL],
                "assignedCorpus": CORPUS_COMMERCIAL,
                "commercialBlockReason": None,
            }
        # Fail closed if claimed verified without evidence ref or license
        return {
            "sourceDataset": source_dataset or "unverified_source",
            "sourceName": source_name,
            "sourceUrl": source_url,
            "licenseName": license_name,
            "licenseVersion": license_version,
            "licenseId": raw_license or "MISSING",
            "licenseStatus": LICENSE_STATUS_REVIEW_REQUIRED,
            "commercialUseAllowed": False,
            "redistributionAllowed": False,
            "attributionRequired": attribution_required,
            "attributionText": attribution_text,
            "shareAlikeRequired": share_alike,
            "permissionEvidenceRef": evidence_ref,
            "eligibleCorpora": [CORPUS_ACADEMIC],
            "assignedCorpus": CORPUS_ACADEMIC,
            "commercialBlockReason": "Cannot classify as commercially permitted or public domain verified without both licence metadata and permission evidence reference.",
        }

    # 5. Default fail-closed: Missing licence / historical statute or seed provenance -> REVIEW_REQUIRED
    return {
        "sourceDataset": source_dataset or ("historical_judgment_seeds" if record.get("court") else "statutory_corpus"),
        "sourceName": source_name,
        "sourceUrl": source_url,
        "licenseName": license_name,
        "licenseVersion": license_version,
        "licenseId": raw_license or "MISSING",
        "licenseStatus": LICENSE_STATUS_REVIEW_REQUIRED,
        "commercialUseAllowed": False,
        "redistributionAllowed": False,
        "attributionRequired": attribution_required,
        "attributionText": attribution_text,
        "shareAlikeRequired": share_alike,
        "permissionEvidenceRef": evidence_ref,
        "eligibleCorpora": [CORPUS_ACADEMIC],
        "assignedCorpus": CORPUS_ACADEMIC,
        "commercialBlockReason": "Missing explicit licence terms or documented legal permission evidence; requires legal review before commercial corpus admission.",
    }


def validate_corpus_admission(
    *,
    target_corpus: str,
    record: Dict[str, Any],
    admin_approved: bool = False,
) -> Tuple[bool, str, Dict[str, Any]]:
    """
    Validates whether a record/dataset is legally permitted into `target_corpus`.
    Enforces fail-closed gates:
      - An internal admin flag CANNOT override an incompatible non-commercial licence or missing permission evidence.
      - COMMERCIAL_ELIGIBLE rejects NON_COMMERCIAL_ONLY, REVIEW_REQUIRED, NOT_APPROVED, or missing evidence.
    """
    corpus_id = normalize_corpus_id(target_corpus, strict=True)
    classified = classify_source_record(record)
    lic_status = classified["licenseStatus"]

    if corpus_id == CORPUS_ACADEMIC:
        if lic_status == LICENSE_STATUS_NOT_APPROVED:
            return False, "Source marked NOT_APPROVED cannot be ingested without clearing rejection status.", classified
        return True, f"Admitted to {CORPUS_ACADEMIC} under {lic_status}.", classified

    # Strict COMMERCIAL_ELIGIBLE checks
    if license_is_non_commercial(classified.get("licenseId")) or lic_status == LICENSE_STATUS_NON_COMMERCIAL:
        return (
            False,
            f"Rejected from {CORPUS_COMMERCIAL}: non-commercial licence '{classified.get('licenseId')}' ({lic_status}) cannot be overridden by admin or CLI flags.",
            classified,
        )
    if lic_status not in COMMERCIAL_PERMITTED_LICENSE_STATUSES:
        return (
            False,
            f"Rejected from {CORPUS_COMMERCIAL}: licence status is '{lic_status}'. Requires verified COMMERCIAL_ALLOWED_VERIFIED or PUBLIC_DOMAIN_VERIFIED status.",
            classified,
        )
    if not classified.get("permissionEvidenceRef"):
        return (
            False,
            f"Rejected from {CORPUS_COMMERCIAL}: missing documented permission evidence reference.",
            classified,
        )
    if not classified.get("commercialUseAllowed"):
        return (
            False,
            f"Rejected from {CORPUS_COMMERCIAL}: commercialUseAllowed is false.",
            classified,
        )
    if not admin_approved:
        return (
            False,
            f"Rejected from {CORPUS_COMMERCIAL}: administrator approval with documented evidence is required.",
            classified,
        )
    return True, f"Admitted to {CORPUS_COMMERCIAL} with {lic_status} and evidence '{classified['permissionEvidenceRef']}'.", classified


def enrich_chunk_payload(
    payload: Dict[str, Any],
    *,
    corpus_id: str,
    classified: Dict[str, Any],
    ingested_at: Optional[str] = None,
) -> Dict[str, Any]:
    """Attaches mandatory Phase 20 dual-corpus provenance fields to a Qdrant chunk payload."""
    enriched = dict(payload)
    ts = ingested_at or enriched.get("ingested_at") or utc_now_iso()
    doc_sha = enriched.get("pdf_sha256") or enriched.get("source_hash") or enriched.get("document_sha256")
    doc_id = (
        enriched.get("internal_document_id")
        or enriched.get("qa_id")
        or enriched.get("source_id")
        or enriched.get("chunk_id")
    )
    enriched.update({
        "corpus_id": normalize_corpus_id(corpus_id, strict=True),
        "dataset_id": classified.get("sourceDataset"),
        "source_dataset": enriched.get("source_dataset") or classified.get("sourceDataset"),
        "source_name": enriched.get("source_name") or classified.get("sourceName"),
        "source_url": enriched.get("source_url") or classified.get("sourceUrl"),
        "source_license": classified.get("licenseId"),
        "license_id": classified.get("licenseId"),
        "license_name": classified.get("licenseName"),
        "license_version": classified.get("licenseVersion"),
        "license_status": classified.get("licenseStatus"),
        "commercial_use_allowed": bool(classified.get("commercialUseAllowed")),
        "redistribution_allowed": bool(classified.get("redistributionAllowed")),
        "attribution_required": bool(classified.get("attributionRequired")),
        "attribution_text": classified.get("attributionText"),
        "share_alike_required": bool(classified.get("shareAlikeRequired")),
        "permission_evidence_ref": classified.get("permissionEvidenceRef"),
        "ingested_at": ts,
        "document_sha256": doc_sha,
        "pdf_sha256": enriched.get("pdf_sha256") or doc_sha,
        "internal_document_id": doc_id,
        "extraction_method": enriched.get("extraction_method") or "digital_or_seed",
        "ocr_status": enriched.get("ocr_status") or "not_applicable",
        "verification_status": enriched.get("verification_status") or "PENDING_PRIMARY_SOURCE_VERIFICATION",
    })
    return enriched
