import pytest

from app.agent import tools
from app.agent.policy import Policy, PolicyError


@pytest.fixture
def policy(ha, settings):
    return Policy(ha, lambda: settings)


def plan(domain, service, ids, data=None):
    return tools.plan("call_service", {"domain": domain, "service": service, "entity_ids": ids, "data": data})


def test_normal_action_runs_directly(policy):
    assert policy.check(plan("light", "turn_on", ["light.luz_da_sala"])) is False


def test_lock_needs_confirmation(policy):
    assert policy.check(plan("lock", "unlock", ["lock.porta"])) is True


@pytest.mark.parametrize(
    "bad",
    [
        plan("light", "turn_on", ["light.garagem"]),
        plan("light", "turn_on", ["light.oculta"]),
        plan("homeassistant", "turn_off", ["light.luz_da_sala"]),
        plan("shell_command", "x", ["light.luz_da_sala"]),
        plan("light", "turn_on", ["lock.porta"]),
        plan("light", "turn_on", ["light.luz_da_sala"], {"entity_id": "lock.porta"}),
        plan("light", "turn_on", ["light.luz_da_sala"], {"brightness_pct": 101}),
    ],
)
def test_denied(policy, bad):
    with pytest.raises(PolicyError):
        policy.check(bad)


def automation(service, entity="light.luz_da_sala"):
    return tools.plan(
        "create_automation",
        {
            "alias": "x",
            "trigger": {"platform": "time", "at": "22:00"},
            "action": [{"choose": [{"sequence": [{"service": service, "target": {"entity_id": entity}}]}]}],
        },
    )


def test_automation_always_confirms_and_is_inspected(policy):
    assert policy.check(automation("light.turn_off")) is True
    for bad in (
        automation("shell_command.rm"),
        automation("{{ 'lock.unlock' }}"),
        automation("light.turn_off", "light.oculta"),
    ):
        with pytest.raises(PolicyError):
            policy.check(bad)


def test_rate_limit(ha, settings):
    now = [0.0]
    policy = Policy(ha, lambda: settings, clock=lambda: now[0])
    policy.consume_rate(20)
    with pytest.raises(PolicyError):
        policy.consume_rate()
    now[0] = 61
    policy.consume_rate()
