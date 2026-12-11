"""The Analytical Dashboard is part of this backend: its data is under /analytics/api, answered with the app's own sign-in.
There is no second sign-in and no separate page: no one-time link, no module cookie, no static page."""


async def test_the_apps_own_sign_in_opens_the_dashboard_api(client, anon_client):
    """The screens call the API with the app's Bearer token."""
    headers = {"X-MD-Request": "1"}
    signed = await client.post("/analytics/api/transfer/state", headers=headers)
    assert signed.status_code == 200
    assert "Error_" in signed.json()
    assert (await anon_client.post("/analytics/api/transfer/state", headers=headers)).status_code == 401


async def test_a_call_without_the_request_header_is_refused(client):
    """A form or link on another site can't add X-MD-Request."""
    assert (await client.post("/analytics/api/transfer/state")).status_code == 403


async def test_the_old_one_time_link_and_pages_are_gone(client):
    """No /analytics/link, /analytics/auth, /analytics/health or module page any more."""
    for path in ("/analytics/link", "/analytics/auth", "/analytics/health", "/analytics/transfer", "/analytics/settings"):
        assert (await client.get(path)).status_code == 404, path
