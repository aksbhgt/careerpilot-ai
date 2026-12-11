def test_health_ok(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_health_head_allowed(client):
    # Some free uptime pingers use HEAD instead of GET.
    response = client.head("/health")
    assert response.status_code == 200


def test_health_rejects_post(client):
    response = client.post("/health")
    assert response.status_code == 405
    assert response.json()["error"]["code"] == "method_not_allowed"
