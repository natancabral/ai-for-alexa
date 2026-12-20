import pytest

from app.agent import tools
from app.agent.providers.gemini import clean_schema


def calls(name, **args):
    return [(c.domain, c.service, c.data) for c in tools.plan(name, args).calls]


def test_set_light():
    assert calls("set_light", entity_ids=["light.a"], on=False) == [("light", "turn_off", None)]
    assert calls("set_light", entity_ids=["light.a"], on=True, brightness_pct=15, color_temp_kelvin=2700) == [
        ("light", "turn_on", {"brightness_pct": 15, "color_temp_kelvin": 2700})
    ]


def test_set_climate_splits_services():
    assert [
        c[1]
        for c in calls(
            "set_climate", entity_id="climate.a", hvac_mode="cool", temperature=23, fan_mode="auto"
        )
    ] == ["set_hvac_mode", "set_temperature", "set_fan_mode"]


def test_media_control():
    assert calls("media_control", entity_id="media_player.tv", action="volume_set", value="40") == [
        ("media_player", "volume_set", {"volume_level": 0.4})
    ]
    assert calls("media_control", entity_id="media_player.tv", action="select_source", value="HDMI 1") == [
        ("media_player", "select_source", {"source": "HDMI 1"})
    ]


@pytest.mark.parametrize(
    "name,args",
    [
        ("set_climate", {"entity_id": "climate.a", "temperature": 40}),
        ("set_light", {"entity_ids": ["light.a"], "on": True, "brightness_pct": 200}),
        ("media_control", {"entity_id": "media_player.tv", "action": "explode"}),
        ("call_service", {"domain": "light", "service": "turn_on"}),
        ("inexistente", {}),
    ],
)
def test_invalid_input(name, args):
    with pytest.raises(tools.ToolInputError):
        tools.plan(name, args)


def test_history_summary():
    points = [{"state": "20"}, {"state": "unavailable"}, {"state": "29.5"}, {"state": "25"}]
    assert tools.summarize_history(points) == {"samples": 3, "last": "25", "min": 20.0, "max": 29.5}


def test_gemini_schema_cleanup_keeps_property_names():
    schema = {
        "type": "object",
        "additionalProperties": False,
        "properties": {"title": {"type": "string", "default": "x"}},
    }
    assert clean_schema(schema) == {"type": "object", "properties": {"title": {"type": "string"}}}
