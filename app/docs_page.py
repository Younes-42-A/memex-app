from fastapi.openapi.docs import get_swagger_ui_html

from core.config import Config

# little bar shown above swagger with the google button
BAR = """
<div style="padding:12px 24px;background:#fafafa;border-bottom:1px solid #ddd;
            display:flex;gap:16px;align-items:center;font-family:sans-serif">
  <div id="g-btn"></div>
  <span id="g-msg">Sign in with Google to try the protected endpoints</span>
</div>
"""

SCRIPT = """
<script src="https://accounts.google.com/gsi/client"></script>
<script>
  window.addEventListener("load", () => {
    const msg = document.getElementById("g-msg");

    google.accounts.id.initialize({
      client_id: "__CLIENT_ID__",
      callback: async (response) => {
        const res = await fetch("__API__/auth/google", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: response.credential }),
        });
        const data = await res.json();
        if (!res.ok) {
          msg.textContent = "Login failed: " + (data.detail || res.status);
          return;
        }
        // same thing as pressing Authorize and pasting the token by hand
        ui.authActions.authorize({
          HTTPBearer: { name: "HTTPBearer", schema: { type: "http", scheme: "bearer" }, value: data.accessToken },
        });
        msg.textContent = "Logged in as " + data.user.email + ". Swagger is authorized (token lasts a few minutes).";
      },
    });
    google.accounts.id.renderButton(document.getElementById("g-btn"), { theme: "outline", size: "large" });
  });
</script>
"""


def build_docs_page() -> str:
    page = get_swagger_ui_html(
        openapi_url="/openapi.json",
        title="Memex API",
        swagger_ui_parameters={"persistAuthorization": True},
    ).body.decode()
    page = page.replace('<div id="swagger-ui">', BAR + '<div id="swagger-ui">')
    return page.replace("</body>", SCRIPT.replace("__CLIENT_ID__", Config.GOOGLE_CLIENT_ID or "").replace("__API__", Config.API_PREFIX) + "</body>")
