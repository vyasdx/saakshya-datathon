"""Expand fir_seed.json from 12 to 36 cases. Keeps cases 1-12 byte-identical;
appends 13-36 with new linkage clusters and stations. Run once; idempotent."""
import json
import pathlib

F = pathlib.Path(__file__).with_name("fir_seed.json")
seed = json.loads(F.read_text(encoding="utf-8"))
if len(seed["cases"]) >= 36:
    print(f"already expanded: {len(seed['cases'])} cases")
    raise SystemExit(0)

seed["_meta"]["stations"].update({"0014": "Banashankari PS", "0021": "Koramangala PS"})
seed["_meta"]["demo_scenarios"]["cluster_B"] = "C13-C16 — chain-snatching duo on a black Pulsar (KA-01-HJ-40xx fragment) across 3 stations -> vehicle/MO linkage"
seed["_meta"]["demo_scenarios"]["cluster_C"] = "C17-C21 — UPI fraud series, same script 'KYC will expire today' -> script/MO linkage"

SER = {"0006": 65, "0011": 30, "0014": 1, "0021": 1}


def crime_no(st):
    SER[st] += 1
    return f"1{'0029'}{st}2026{SER[st]:05d}"


def case(cid, st, date, major, minor, status, act, sec, lat, lon, facts, comp, occ, gen, accused):
    no = crime_no(st)
    return {
        "_scenario": "expansion", "CaseMasterID": cid, "CrimeNo": no, "CaseNo": no[-9:],
        "CrimeRegisteredDate": date, "PoliceStationID": st, "CrimeMajorHead": major,
        "CrimeMinorHead": minor, "CaseStatus": status, "Act": act, "Section": sec,
        "lat": lat, "long": lon, "BriefFacts": facts,
        "complainant": {"ComplainantName": comp, "AgeYear": 30, "OccupationName": occ,
                        "GenderID": gen, "CasteID": None, "ReligionID": None},
        "accused": accused,
    }


A = lambda n, al=None, age=None: {"AccusedName": n, "alias": al, "AgeYear": age, "GenderID": "M", "PersonID": "A1"}
UNK = [A("Unknown")]

new = [
    # ---- Cluster B: chain-snatching duo, black Pulsar, plate fragment KA-01-HJ-40 ----
    case(13, "0021", "2026-03-12", "Crimes Against Property", "Chain Snatching", "Under Investigation", "BNS", "304", 12.9352, 77.6245,
         "Two men on a black Pulsar motorcycle, plate partially read as KA-01-HJ-40**, snatched a 40g gold chain from a woman near Sony World signal and sped towards inner ring road.",
         "Radha Krishnan", "Homemaker", "F", [A("Unknown rider 1"), {"AccusedName": "Unknown rider 2", "alias": None, "AgeYear": None, "GenderID": "M", "PersonID": "A2"}]),
    case(14, "0021", "2026-03-25", "Crimes Against Property", "Chain Snatching", "Under Investigation", "BNS", "304", 12.9340, 77.6212,
         "Black Pulsar bike, pillion rider snatched mangalsutra near BDA complex. Witness noted plate fragment KA-01-HJ-40. Same duo suspected as earlier Sony World case.",
         "Sarala Devi", "Teacher", "F", UNK),
    case(15, "0011", "2026-04-02", "Crimes Against Property", "Chain Snatching", "Under Investigation", "BNS", "304", 12.9198, 77.6180,
         "ಕಪ್ಪು ಪಲ್ಸರ್ ಬೈಕ್‌ನಲ್ಲಿ ಬಂದ ಇಬ್ಬರು ಯುವಕರು ಚಿನ್ನದ ಸರ ಕಿತ್ತು ಪರಾರಿ (two youths on a black Pulsar snatched a gold chain and fled). Plate fragment KA-01-HJ noted by tea-stall vendor.",
         "Bhagya Lakshmi", "Vendor", "F", UNK),
    case(16, "0014", "2026-04-15", "Crimes Against Property", "Chain Snatching", "Chargesheeted", "BNS", "304", 12.9251, 77.5470,
         "Duo on black Pulsar KA-01-HJ-4032 intercepted after chain-snatch attempt near Banashankari temple; one accused Salman Khan s/o Rahim caught by public, pillion escaped.",
         "Temple security", "Security", "M", [A("Salman Khan", "Salli", 24)]),

    # ---- Cluster C: UPI fraud series, same 'KYC will expire today' script ----
    case(17, "0006", "2026-04-20", "Cyber Crime", "UPI Fraud", "Under Investigation", "BNS", "318", 12.9265, 77.5940,
         "Victim got call: 'your bank KYC will expire today, update immediately'. Shared OTP, lost Rs 45,000 in two UPI transfers. Caller spoke Hindi and broken Kannada.",
         "Nagaraj Rao", "Retired", "M", UNK),
    case(18, "0011", "2026-04-27", "Cyber Crime", "UPI Fraud", "Under Investigation", "BNS", "318", 12.9205, 77.6165,
         "Same modus: 'KYC will expire today' call, victim installed screen-share app, Rs 1,20,000 siphoned via UPI in four transactions to VPA ending @okaxis.",
         "Sunitha M", "IT Professional", "F", UNK),
    case(19, "0021", "2026-05-03", "Cyber Crime", "UPI Fraud", "Under Investigation", "BNS", "318", 12.9349, 77.6230,
         "Caller claiming bank officer: 'KYC will expire today'. Victim shared OTP; Rs 78,500 lost. Number traced to Jharkhand circle. ಮೋಸದ ಕರೆ ಎಂದು ತಡವಾಗಿ ಗೊತ್ತಾಯಿತು.",
         "Peter D'Costa", "Sales Manager", "M", UNK),
    case(20, "0014", "2026-05-11", "Cyber Crime", "UPI Fraud", "Under Investigation", "BNS", "318", 12.9260, 77.5455,
         "'KYC expire aagutte today' — caller mixed Kannada-Hindi. Elderly victim transferred Rs 32,000 believing bank warning. Same script as Jayanagar and Madiwala cases.",
         "Kamalamma", "Retired", "F", UNK),
    case(21, "0006", "2026-05-18", "Cyber Crime", "UPI Fraud", "Under Investigation", "BNS", "318", 12.9270, 77.5952,
         "Fifth 'KYC will expire today' case this quarter. Victim's son interrupted the call; only Rs 5,000 lost. Recorded call submitted as evidence.",
         "Harish Gupta", "Shop Owner", "M", UNK),

    # ---- Cluster D: rowdy-sheeter Bhadra extortion/assault ----
    case(22, "0011", "2026-02-08", "Crimes Against Body", "Extortion", "Under Investigation", "BNS", "308", 12.9190, 77.6172,
         "Shopkeeper reports weekly 'protection money' demand of Rs 2,000 by rowdy known as Bhadra with two associates. Threatened with machete when refused.",
         "Ibrahim Sait", "Shopkeeper", "M", [A("Bhadrappa", "Bhadra", 34)]),
    case(23, "0011", "2026-03-19", "Crimes Against Body", "Voluntarily Causing Hurt", "Under Investigation", "BNS", "115", 12.9187, 77.6169,
         "Bar waiter assaulted by Bhadra gang for refusing free liquor; stitches on forehead. ಬಡ್ರ ಗ್ಯಾಂಗ್ ಎಂದು ಸ್ಥಳೀಯರು ಹೇಳುತ್ತಾರೆ.",
         "Manju D", "Waiter", "M", [A("Bhadrappa", "Bhadra", 34)]),
    case(24, "0006", "2026-05-30", "Crimes Against Body", "Extortion", "Under Investigation", "BNS", "308", 12.9250, 77.5930,
         "Real-estate agent reports Bhadra demanded Rs 50,000 to 'allow' a site registration in Jayanagar 5th block; abused and threatened in front of witnesses.",
         "Venkatesh N", "Real Estate Agent", "M", [A("Bhadrappa", "Bhadra", 35)]),

    # ---- Singles: variety across stations/types ----
    case(25, "0014", "2026-01-22", "Crimes Against Property", "Motor Vehicle Theft", "Under Investigation", "BNS", "303", 12.9245, 77.5462,
         "Red Honda Shine KA-05-MJ-7721 stolen from outside Banashankari metro station between 9am-6pm. No CCTV coverage of exact spot.",
         "Girish B", "Clerk", "M", UNK),
    case(26, "0021", "2026-02-14", "Crimes Against Property", "Theft", "Chargesheeted", "BNS", "303", 12.9360, 77.6250,
         "Laptop and headphones stolen from co-working space locker; insider access suspected. Accused housekeeping staff confessed during questioning.",
         "Ananya S", "Designer", "F", [A("Raju P", None, 28)]),
    case(27, "0006", "2026-03-08", "Crimes Against Women", "Stalking", "Under Investigation", "BNS", "78", 12.9268, 77.5947,
         "Complainant reports repeated following and unwanted messages from a former colleague over three weeks despite warnings.",
         "Protected", "Private", "F", [A("Suresh K", None, 31)]),
    case(28, "0011", "2026-03-30", "Crimes Against Property", "House Break-in", "Under Investigation", "BNS", "305", 12.9215, 77.6190,
         "Daytime break-in via duplicate key; cash and silver articles missing. No tool marks — differs from crowbar series. Maid's relative under verification.",
         "Shantha Kumari", "Homemaker", "F", UNK),
    case(29, "0014", "2026-04-09", "Cyber Crime", "Job Fraud", "Under Investigation", "BNS", "318", 12.9255, 77.5468,
         "Fake 'work from home' telegram group collected Rs 15,000 registration fee from victim promising data-entry job; group deleted next day.",
         "Pooja H", "Student", "F", UNK),
    case(30, "0021", "2026-04-25", "Crimes Against Property", "Robbery", "Under Investigation", "BNS", "309", 12.9345, 77.6218,
         "Late-night robbery of delivery executive; two men blocked scooter near HSR layout border, took phone and Rs 3,500 cash at knife-point.",
         "Ravi Teja", "Delivery Executive", "M", UNK),
    case(31, "0006", "2026-05-06", "Crimes Against Property", "Cheating", "Under Investigation", "BNS", "318", 12.9262, 77.5938,
         "Second-hand car sold with tampered odometer and pending hypothecation; buyer discovered loan dues of Rs 2.1 lakh after transfer.",
         "Mohammed Anwar", "Driver", "M", [A("Prasad V", None, 41)]),
    case(32, "0011", "2026-05-21", "Public Order", "Rioting", "Under Investigation", "BNS", "191", 12.9200, 77.6175,
         "Clash between two groups after cricket bet dispute; minor injuries, three two-wheelers damaged. Both groups booked.",
         "SHO Suo-Moto", "Police", "M", UNK),
    case(33, "0014", "2026-06-02", "Crimes Against Women", "Dowry Harassment", "Under Investigation", "BNS", "85", 12.9248, 77.5458,
         "Complainant alleges harassment by in-laws demanding additional dowry of Rs 5 lakh; verbal abuse and threats over six months.",
         "Protected", "Private", "F", [A("Family members", None, None)]),
    case(34, "0021", "2026-06-10", "Cyber Crime", "Social Media Impersonation", "Under Investigation", "BNS", "319", 12.9355, 77.6240,
         "Fake Instagram profile using complainant's photos solicited money from her contacts; two friends transferred Rs 8,000 total.",
         "Divya R", "Student", "F", UNK),
    case(35, "0006", "2026-06-18", "Crimes Against Property", "Pickpocketing", "Under Investigation", "BNS", "303", 12.9272, 77.5943,
         "Wallet lifted in crowded Jayanagar 4th block shopping street during evening rush; contained Rs 6,200 and cards. ಜನಜಂಗುಳಿಯಲ್ಲಿ ಪಿಕ್‌ಪಾಕೆಟ್.",
         "Srinivas Murthy", "Accountant", "M", UNK),
    case(36, "0011", "2026-06-25", "Crimes Against Property", "Theft", "Under Investigation", "BNS", "303", 12.9195, 77.6185,
         "Construction-site cement bags and copper cable spools stolen overnight; watchman ne bataya 'raat ko truck aaya tha' (watchman said a truck came at night). Site owner suspects insider.",
         "Chandran Nair", "Contractor", "M", UNK),
]

seed["cases"].extend(new)
F.write_text(json.dumps(seed, ensure_ascii=False, indent=1), encoding="utf-8")
print(f"expanded to {len(seed['cases'])} cases")
