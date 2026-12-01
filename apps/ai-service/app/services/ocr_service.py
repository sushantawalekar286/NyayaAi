import shutil
import logging
from typing import Dict, Any, List

logger = logging.getLogger(__name__)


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
