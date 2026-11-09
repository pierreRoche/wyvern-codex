from pipeline.crosscheck import crosscheck_drops, crosscheck_hitzones, crosscheck_weapons, in_sample
from pipeline.report import Report


def test_in_sample_is_deterministic_and_bounded():
    ids = [f"mh4u:weapon:{n}" for n in range(1000)]
    picked = [i for i in ids if in_sample(i, 10)]
    assert picked == [i for i in ids if in_sample(i, 10)]
    assert 50 < len(picked) < 150
    assert all(in_sample(i, 100) for i in ids)


def test_weapon_divergence_is_reported(loaded):
    conn, _ = loaded
    kiranico = {("charge_blade", "elite blade"): {"fr": "x", "attack": 260, "rarity": 1},
                ("charge_blade", "elite blade+"): {"fr": "x", "attack": 324, "rarity": 2}}
    report = Report()
    crosscheck_weapons(conn, kiranico, report, percent=100)
    assert report.errors == []
    assert any("attaque" in w and "252" in w and "260" in w for w in report.warnings)
    assert any("2 comparées, 1 divergence" in n for n in report.notes)


def test_hitzone_divergence_is_reported(loaded):
    conn, _ = loaded
    monster = {"monsterbodyparts": [
        {"local_name": "Head", "pivot": {"res_cut": 65, "res_impact": 65, "res_shot": 50, "res_fire": 0,
                                          "res_water": 10, "res_thunder": 15, "res_ice": 10, "res_dragon": 20}},
    ]}
    report = Report()
    crosscheck_hitzones(conn, {"rathalos": monster}, report)
    assert any("shot" in w and "55" in w and "50" in w for w in report.warnings)
    assert any("hitzones" in n and "1 divergence" in n for n in report.notes)


def test_missing_kiranico_monster_is_a_warning(loaded):
    conn, _ = loaded
    report = Report()
    crosscheck_hitzones(conn, {}, report)
    assert any("Rathalos" in w for w in report.warnings)


def test_hitzone_matching_any_kiranico_state_is_not_a_divergence(loaded):
    conn, _ = loaded
    head = {"res_cut": 65, "res_impact": 65, "res_shot": 55, "res_fire": 0, "res_water": 10,
            "res_thunder": 15, "res_ice": 10, "res_dragon": 20}
    other_state = dict(head, res_cut=99)
    monster = {"monsterbodyparts": [{"local_name": "Head", "pivot": other_state},
                                    {"local_name": "Head", "pivot": head}]}
    report = Report()
    crosscheck_hitzones(conn, {"rathalos": monster}, report)
    assert not any("Head" in w for w in report.warnings)


def test_drop_pool_divergence_is_reported(loaded):
    conn, _ = loaded
    ghs = {("mh4u:monster:72", "G", "tail_carve"): {"mh4u:item:2": 40, "mh4u:item:1": 60}}
    report = Report()
    crosscheck_drops(conn, ghs, report, percent=100)
    assert any("tail_carve" in w and "mh4u:item:2" in w and "40" in w and "48" in w for w in report.warnings)
    assert report.errors == []


def test_ghs_pool_summing_to_zero_is_always_checked(loaded):
    conn, _ = loaded
    ghs = {("mh4u:monster:72", "G", "body_carve"): {"mh4u:item:1": 0, "mh4u:item:2": 0}}
    report = Report()
    crosscheck_drops(conn, ghs, report, percent=0)
    assert any("body_carve" in w for w in report.warnings)
