from app.core.rate_limit import LoginRateLimiter


def test_login_rate_limit_is_scoped_to_ip_and_email_and_expires() -> None:
    current_time = [0.0]
    limiter = LoginRateLimiter(
        max_attempts=2,
        window_seconds=300,
        clock=lambda: current_time[0],
    )

    assert limiter.allow_attempt("192.0.2.1", "admin@example.test")
    assert limiter.allow_attempt("192.0.2.1", "admin@example.test")
    assert not limiter.allow_attempt("192.0.2.1", "ADMIN@example.test")
    assert limiter.allow_attempt("192.0.2.2", "admin@example.test")
    assert limiter.allow_attempt("192.0.2.1", "other@example.test")

    current_time[0] = 301.0
    assert limiter.allow_attempt("192.0.2.1", "admin@example.test")
