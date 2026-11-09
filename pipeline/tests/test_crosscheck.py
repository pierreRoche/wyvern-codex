from pipeline.crosscheck import crosscheck_hitzones, crosscheck_weapons, in_sample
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
