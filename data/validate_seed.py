"""Sanity check for fir_seed.json — fails loudly if the demo invariants break."""
import json, re, pathlib

d = json.loads(pathlib.Path(__file__).with_name("fir_seed.json").read_text(encoding="utf-8"))
cases = d["cases"]

# CrimeNo: 18 digits, leading '1' (FIR), CaseNo == last 9 of CrimeNo
for c in cases:
    assert re.fullmatch(r"\d{18}", c["CrimeNo"]), f"bad CrimeNo {c['CrimeNo']}"
    assert c["CrimeNo"][0] == "1", f"non-FIR category {c['CrimeNo']}"
    assert c["CaseNo"] == c["CrimeNo"][-9:], f"CaseNo mismatch {c['CaseNo']}"

# Workflow-2 cluster: >=3 cases sharing accused alias 'Kencha'
cluster = [c for c in cases if any(a.get("alias") == "Kencha" for a in c["accused"])]
assert len(cluster) >= 3, "need >=3 linked 'Kencha' cases for linkage demo"

# code-mixed migrant case present
assert any(c["_scenario"] == "migrant_codemixed" for c in cases), "missing migrant case"

# refusal demo: these topics must be ABSENT so the system can say 'not found'
absent = {"Murder", "Acid Attack", "Terrorism"}
present = {c["CrimeMinorHead"] for c in cases}
assert not (absent & present), f"refusal topics leaked in: {absent & present}"

# Patternizr rule: no caste/religion used on complainants
assert all(c["complainant"]["CasteID"] is None and c["complainant"]["ReligionID"] is None
           for c in cases), "caste/religion must stay null"

print(f"OK — {len(cases)} cases, {len(cluster)} in linkage cluster, invariants hold")
