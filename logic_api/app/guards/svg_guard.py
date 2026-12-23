

# --- 2. SVG Structural Guard (Sanitize XSS in frontend with DOMPurify) ---
import re
from typing import Optional

class SvgGuard:
    def __init__(self):
        pass
    def guard_svg(self, raw_svg: Optional[str]) -> Optional[str]:
        if not raw_svg:
            return None
        cleaned = raw_svg.strip()
        if not cleaned.startswith("<svg") or not cleaned.endswith("</svg>"):
            return None
        if re.search(r"<\s*script|on\w+\s*=|javascript:", cleaned, re.IGNORECASE):
            return None
        return cleaned
