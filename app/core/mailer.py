import html
import logging

import httpx

from core.config import Config

logger = logging.getLogger(__name__)


async def send_reset_email(to_email: str, name: str, reset_link: str) -> bool:
    if not Config.BREVO_API_KEY or not Config.BREVO_SENDER_EMAIL:
        logger.error("Brevo is not set up (BREVO_API_KEY / BREVO_SENDER_EMAIL), email not sent")
        return False

    body = f"""
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:20px">
      <h2 style="color:#6366f1">Reset your Memex password</h2>
      <p>Hi {html.escape(name)},</p>
      <p>We got a request to reset your password. The link below works for 1 hour:</p>
      <p><a href="{reset_link}" style="background:#6366f1;color:#fff;padding:12px 24px;
         border-radius:8px;text-decoration:none;display:inline-block">Reset password</a></p>
      <p style="color:#777;font-size:13px">If this wasn't you, just ignore this email.</p>
    </div>
    """
    payload = {
        "sender": {"name": Config.BREVO_SENDER_NAME, "email": Config.BREVO_SENDER_EMAIL},
        "to": [{"email": to_email, "name": name}],
        "subject": "Reset your Memex password",
        "htmlContent": body,
    }
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            res = await client.post(
                "https://api.brevo.com/v3/smtp/email",
                json=payload,
                headers={"api-key": Config.BREVO_API_KEY, "accept": "application/json"},
            )
    except httpx.HTTPError as err:
        logger.error("Brevo request failed: %s", err)
        return False

    if res.status_code != 201:
        logger.error("Brevo rejected the email (%s): %s", res.status_code, res.text)
        return False
    return True
