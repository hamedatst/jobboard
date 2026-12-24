import os

import pytest


@pytest.fixture
def gateway_url():
    url = os.environ.get("JOBBOARD_EVAL_URL")
    if not url:
        pytest.skip("Set JOBBOARD_EVAL_URL to a disposable running gateway")
    return url
