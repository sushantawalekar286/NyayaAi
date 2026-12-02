import shutil
import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError
from typing import Dict, Any, List, Optional

logger = logging.getLogger(__name__)

TESSERACT_LANG_MAP = {
    "ENG": "eng",
    "EN": "eng",
    "EN_OR_UNSPECIFIED": "eng",
    "UNKNOWN": "eng",
    "HIN": "hin",
    "TAM": "tam",
    "TEL": "tel",
    "MAR": "mar",
    "GUJ": "guj",
    "BEN": "ben",
    "MAL": "mal",
    "KAN": "kan",
    "ORI": "ori",
    "PUN": "pan",
    "URD": "urd",
    "ASM": "asm",
    "NEP": "nep",
}


class OCRService:
    """
    Modular OCR capability inspection and abstraction service.
    
    In accordance with Phase 8 Rule #8:
    - Never fabricates or mocks OCR output.
    - Accurately reports whether a real OCR engine (Tesseract) is available.
    - If unavailable, marks status as NOT_CONFIGURED and reports OCR_ENGINE_NOT_CONFIGURED.
    """

    def __init__(self):
        self._tesseract_path = shutil.which("tesseract")
        self._pytesseract_available = False
        try:
            import pytesseract  # noqa: F401
            self._pytesseract_available = True
        except ImportError:
            self._pytesseract_available = False

    @property
    def is_available(self) -> bool:
        return bool(self._tesseract_path and self._pytesseract_available)

    def get_status(self) -> Dict[str, Any]:
        """
        Returns the environment OCR engine status.
        """
        available = self.is_available
        return {
            "available": available,
            "status": "CONFIGURED" if available else "NOT_CONFIGURED",
            "engine": "Tesseract OCR" if self._tesseract_path else None,
            "binary_path": self._tesseract_path,
            "pytesseract_installed": self._pytesseract_available,
            "supported_languages": self.get_available_languages() if available else [],
            "message": (
                "Tesseract OCR is available and configured for document image extraction."
                if available
                else "No OCR engine (Tesseract) is detected on system PATH or pytesseract is not installed. Scanned document pages cannot be transcribed."
            ),
        }

    def get_available_languages(self) -> List[str]:
        """
        Lists available Tesseract language models (e.g. eng, hin).
        """
        if not self.is_available:
            return []
        try:
            import pytesseract
            return pytesseract.get_languages()
        except Exception as e:
            logger.warning(f"Failed to query Tesseract languages: {e}")
            return ["eng"]

    def extract_image_text(self, image_bytes: bytes, lang: str = "eng") -> Dict[str, Any]:
        """
        Performs OCR extraction on raw image bytes.
        Returns honest error if OCR engine is not configured.
        """
        if not self.is_available:
            return {
                "success": False,
                "error_code": "OCR_ENGINE_NOT_CONFIGURED",
                "message": "OCR engine is not configured in the host environment. Cannot extract text from image.",
                "text": "",
                "char_count": 0,
            }

        try:
            import io
            from PIL import Image
            import pytesseract

            image = Image.open(io.BytesIO(image_bytes))
            text = pytesseract.image_to_string(image, lang=lang)
            return {
                "success": True,
                "text": text.strip(),
                "char_count": len(text.strip()),
                "error_code": None,
            }
        except Exception as e:
            logger.error(f"OCR execution failed: {e}")
            return {
                "success": False,
                "error_code": "OCR_EXECUTION_FAILED",
                "message": f"OCR processing failed: {str(e)}",
                "text": "",
                "char_count": 0,
            }


default_ocr_service = OCRService()


class LocalPDFOCRService:
    """
    Page-selective local OCR runner for scanned and garbled legal PDFs.
    Reuses Tesseract OCR when installed with matching language packs, and falls
    back to local RapidOCR (ONNX PaddleOCR) + pypdfium2 for English/Latin text
    without paid or external cloud APIs.
    """

    def __init__(self, ocr_service: Optional[OCRService] = None):
        self.ocr_service = ocr_service or default_ocr_service
        self._rapidocr = None
        self._rapidocr_checked = False
        self._lock = threading.Lock()
        self._inference_lock = threading.Lock()

    def _get_rapidocr(self):
        if self._rapidocr_checked:
            return self._rapidocr
        with self._lock:
            if not self._rapidocr_checked:
                try:
                    from rapidocr_onnxruntime import RapidOCR
                    self._rapidocr = RapidOCR(use_cls=False)
                except Exception as exc:
                    logger.warning("RapidOCR initialization failed: %s", exc)
                    self._rapidocr = None
                self._rapidocr_checked = True
        return self._rapidocr

    @staticmethod
    def _has_pypdfium2() -> bool:
        try:
            import pypdfium2  # noqa: F401
            return True
        except ImportError:
            return False

    def get_kb_capabilities(self) -> Dict[str, Any]:
        tess_status = self.ocr_service.get_status()
        tess_langs = set(tess_status.get("supported_languages") or [])
        rapid_available = self._get_rapidocr() is not None
        pdfium_available = self._has_pypdfium2()
        supported_kb_langs = set()
        if rapid_available and pdfium_available:
            supported_kb_langs.update({"ENG", "EN_OR_UNSPECIFIED", "UNKNOWN"})
        if tess_status.get("available") and pdfium_available:
            for kb_code, tess_code in TESSERACT_LANG_MAP.items():
                if tess_code in tess_langs:
                    supported_kb_langs.add(kb_code)
        return {
            "tesseractAvailable": bool(tess_status.get("available")),
            "tesseractLanguages": sorted(tess_langs),
            "rapidOcrAvailable": rapid_available,
            "pdfRenderer": "pypdfium2" if pdfium_available else None,
            "readyForEnglishOcr": bool(supported_kb_langs & {"ENG", "EN_OR_UNSPECIFIED"}),
            "supportedLanguages": sorted(supported_kb_langs),
        }

    def is_language_supported(self, language_code: Optional[str]) -> bool:
        code = (language_code or "ENG").strip().upper() or "ENG"
        caps = self.get_kb_capabilities()
        return code in set(caps["supportedLanguages"])

    def ocr_page_array(
        self,
        page_array: Any,
        language_code: str = "ENG",
        timeout_seconds: float = 90.0,
    ) -> Dict[str, Any]:
        """Runs local OCR on a rendered RGB/RGBA numpy page array with timeout protection."""
        code = (language_code or "ENG").strip().upper() or "ENG"
        tess_langs = set(self.ocr_service.get_available_languages()) if self.ocr_service.is_available else set()
        tess_lang = TESSERACT_LANG_MAP.get(code)

        # Prefer Tesseract when installed with the exact target language pack
        if self.ocr_service.is_available and tess_lang and tess_lang in tess_langs:
            def _run_tess():
                from PIL import Image
                import pytesseract
                img = Image.fromarray(page_array)
                txt = pytesseract.image_to_string(img, lang=tess_lang) or ""
                return txt.strip(), "tesseract_ocr"
            try:
                with ThreadPoolExecutor(max_workers=1) as ex:
                    text, engine = ex.submit(_run_tess).result(timeout=timeout_seconds)
                return {"success": True, "text": text, "engine": engine, "language": code}
            except FuturesTimeoutError:
                return {"success": False, "error": f"Tesseract OCR timed out after {timeout_seconds}s", "engine": "tesseract_ocr"}
            except Exception as exc:
                logger.warning("Tesseract page OCR failed (%s); checking RapidOCR fallback", exc)

        # RapidOCR handles English/Latin legal documents reliably; refuse unsupported regional scripts
        if code not in {"ENG", "EN", "EN_OR_UNSPECIFIED", "UNKNOWN"}:
            return {
                "success": False,
                "unsupportedLanguage": True,
                "error": f"No local OCR language pack available for '{code}'.",
                "engine": "none",
                "language": code,
            }

        rapid = self._get_rapidocr()
        if rapid is None:
            return {
                "success": False,
                "error": "Local OCR engine (RapidOCR / Tesseract) is unavailable.",
                "engine": "none",
                "language": code,
            }

        def _run_rapid():
            with self._inference_lock:
                res, _ = rapid(page_array)
            lines = [str(item[1]).strip() for item in (res or []) if len(item) >= 2 and str(item[1]).strip()]
            return "\n".join(lines), "rapidocr_onnxruntime"

        ex = ThreadPoolExecutor(max_workers=1)
        try:
            text, engine = ex.submit(_run_rapid).result(timeout=timeout_seconds)
            ex.shutdown(wait=True)
            return {"success": True, "text": text, "engine": engine, "language": code}
        except FuturesTimeoutError:
            ex.shutdown(wait=False, cancel_futures=True)
            return {"success": False, "error": f"RapidOCR timed out after {timeout_seconds}s", "engine": "rapidocr_onnxruntime"}
        except Exception as exc:
            ex.shutdown(wait=False, cancel_futures=True)
            return {"success": False, "error": f"RapidOCR execution failed: {exc}", "engine": "rapidocr_onnxruntime"}


default_local_pdf_ocr_service = LocalPDFOCRService()
